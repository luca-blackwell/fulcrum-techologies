// Sensor fusion, done the way real trackers do it.
//
// Every track is a Kalman filter with a constant-velocity model: the state is
// position and velocity, with a 4x4 covariance that says how unsure we are.
// Each scan, every sensor's reports are matched to tracks in one go with the
// Hungarian algorithm (the cheapest assignment overall, not first-come
// nearest neighbour), scored by Mahalanobis distance: "how surprising is this
// report, given how unsure the track is". Reports too surprising for every
// track start a tentative track; tentative tracks that get no more hits are
// dropped as clutter (gulls, surf, noise).
//
// In plain words: three drones can fly past each other and the system keeps
// their names straight, and the ellipse around each one shows how sure it is.

export const WEIGHT = { radar: 0.45, rf: 0.6, cam: 0.86, drone: 0.9, alpr: 0.9, ais: 0.95 };
export const KIND_NAME = { radar: 'Radar', rf: 'Radio', cam: 'Camera AI', drone: 'Drone camera', alpr: 'Plate reader', ais: 'Ship transponder' };

const SIGMA = { radar: 0.04, cam: 0.03, drone: 0.012, alpr: 0.02, ais: 0.012 }; // km, 1 sigma
const ACCEL = { air: 0.5, surface: 0.01, ground: 0.12 };                         // km/s², process noise
export const GATE = 13.8;                                                         // chi² 2 dof, 99.9 %
const BIG = 1e9;

// Hungarian algorithm (Kuhn-Munkres with potentials), n rows <= m columns.
// Returns for every row the column it is assigned to.
export function hungarian(cost) {
  const n = cost.length, m = n ? cost[0].length : 0;
  if (!n) return [];
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1), p = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0;
    const minv = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) {
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

// 95 % ellipse of a 2x2 covariance: [semi-major km, semi-minor km, angle rad].
export function ellipse(pxx, pxy, pyy) {
  const tr = (pxx + pyy) / 2, d = Math.sqrt(Math.max(0, ((pxx - pyy) / 2) ** 2 + pxy * pxy));
  const k = Math.sqrt(5.991);
  return [k * Math.sqrt(tr + d), k * Math.sqrt(Math.max(0, tr - d)), 0.5 * Math.atan2(2 * pxy, pxx - pyy)];
}

const mul4 = (A, B) => {
  const C = new Float64Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += A[i * 4 + k] * B[k * 4 + j];
    C[i * 4 + j] = s;
  }
  return C;
};
const tr4 = A => { const T = new Float64Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) T[j * 4 + i] = A[i * 4 + j]; return T; };

export class Fusion {
  constructor() {
    this.tracks = [];
    this.next = { air: 107, surface: 201, ground: 301 };
    this.rejected = 0; this.raw = 0; this.assoc = 0; this.solves = 0; this.ambiguous = 0;
    this.lost = [];
  }

  // x = F x,  P = F P F' + Q  (white-noise acceleration model)
  predict(tr, dt) {
    const F = Float64Array.from([1, 0, dt, 0, 0, 1, 0, dt, 0, 0, 1, 0, 0, 0, 0, 1]);
    const x = tr.x;
    x[0] += x[2] * dt; x[1] += x[3] * dt;
    const P = mul4(mul4(F, tr.P), tr4(F));
    const q = ACCEL[tr.domain] ** 2, a = q * dt ** 4 / 4, b = q * dt ** 3 / 2, c = q * dt * dt;
    P[0] += a; P[5] += a; P[2] += b; P[8] += b; P[7] += b; P[13] += b; P[10] += c; P[15] += c;
    tr.P = P;
  }

  // Innovation (report minus prediction) and its covariance S = H P H' + R.
  innov(tr, r) {
    const s2 = (SIGMA[r.kind] || 0.03) ** 2 + (r.err || 0) ** 2;
    const P = tr.P, dx = r.p[0] - tr.x[0], dy = r.p[1] - tr.x[1];
    const a = P[0] + s2, b = P[1], d = P[5] + s2, det = a * d - b * b;
    return { dx, dy, a, b, d, det, m2: (d * dx * dx - 2 * b * dx * dy + a * dy * dy) / det };
  }

  // Kalman update: K = P H' S^-1, x += K y, P = (I - K H) P.
  update(tr, I) {
    const P = tr.P, { a, b, d, det } = I;
    const s00 = d / det, s01 = -b / det, s11 = a / det;
    const K = [];
    for (let i = 0; i < 4; i++) { const p0 = P[i * 4], p1 = P[i * 4 + 1]; K.push([p0 * s00 + p1 * s01, p0 * s01 + p1 * s11]); }
    for (let i = 0; i < 4; i++) tr.x[i] += K[i][0] * I.dx + K[i][1] * I.dy;
    const N = new Float64Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) N[i * 4 + j] = P[i * 4 + j] - K[i][0] * P[j] - K[i][1] * P[4 + j];
    for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) { const s = (N[i * 4 + j] + N[j * 4 + i]) / 2; N[i * 4 + j] = N[j * 4 + i] = s; }
    tr.P = N;
    const max = tr.domain === 'air' ? 0.5 : 0.35, sp = Math.hypot(tr.x[2], tr.x[3]);
    if (sp > max) { tr.x[2] *= max / sp; tr.x[3] *= max / sp; }
  }

  born(r, t) {
    const s2 = (SIGMA[r.kind] || 0.03) ** 2, v2 = r.domain === 'air' ? 0.09 : 0.04;
    const P = new Float64Array(16); P[0] = P[5] = s2; P[10] = P[15] = v2;
    const tr = { id: null, domain: r.domain, x: Float64Array.from([r.p[0], r.p[1], 0, 0]), P, born: t, hits: 0, last: {}, hist: [], status: 'tentative', cls: null, alt: r.alt || 0, conf: 0, sensors: new Set(), m2: 0 };
    this.tracks.push(tr);
    return tr;
  }

  hit(tr, r, t) {
    tr.hits++; tr.last[r.kind] = t; tr.sensors.add(r.sensor);
    if (r.alt != null) tr.alt = tr.alt * 0.7 + r.alt * 0.3;
    if (r.cls && (!tr.clsW || WEIGHT[r.kind] >= tr.clsW)) { tr.cls = r.cls; tr.clsW = WEIGHT[r.kind]; }
    if (r.tag) tr.tag = r.tag;
    if (r.truth) tr.truth = r.truth;
  }

  step(t, reports, dt) {
    for (const tr of this.tracks) this.predict(tr, dt);
    this.raw += reports.length;
    // One global assignment per sensor and domain.
    const groups = new Map();
    for (const r of reports) if (r.p) { const k = r.sensor + '|' + r.domain; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const rs of groups.values()) {
      const cand = this.tracks.filter(tr => tr.domain === rs[0].domain);
      if (!cand.length) { for (const r of rs) this.hit(this.born(r, t), r, t); continue; }
      const I = rs.map(r => cand.map(tr => this.innov(tr, r)));
      // cost = Mahalanobis² + log det S; extra "start a new track" columns let any report stay unmatched.
      const cost = rs.map((r, i) => [
        ...cand.map((tr, j) => (I[i][j].m2 < GATE ? I[i][j].m2 + Math.log(I[i][j].det * 1e6) : BIG)),
        ...rs.map((_, k) => (k === i ? GATE + 8 : BIG)),
      ]);
      const asg = hungarian(cost);
      this.solves++;
      rs.forEach((r, i) => {
        const j = asg[i];
        // Ambiguous: more than one track could have produced this report. These are the moments that need the global solve.
        if (I[i].filter(q => q.m2 < GATE).length > 1) this.ambiguous++;
        if (j >= 0 && j < cand.length && cost[i][j] < BIG) {
          const tr = cand[j]; tr.m2 = I[i][j].m2;
          this.update(tr, I[i][j]); this.hit(tr, r, t); this.assoc++;
        } else this.hit(this.born(r, t), r, t);
      });
    }
    // A radio control link has no position: it marks the airborne tracks it belongs to.
    for (const r of reports) {
      if (r.kind !== 'rf' || r.p) continue;
      for (const tr of this.tracks) if (tr.domain === 'air' && tr.hits > 1) {
        tr.last.rf = t; tr.sensors.add(r.sensor); tr.sig = r.sig;
        if (!tr.cls) tr.cls = 'Drone · control link';
      }
    }
    // Track management and scoring.
    this.lost = [];
    for (const tr of this.tracks) {
      // Radio has no position, so it can confirm a track but never keep a lost one alive.
      const lastHit = Math.max(-1, ...Object.entries(tr.last).filter(([k]) => k !== 'rf').map(([, v]) => v));
      if (tr.status === 'tentative') {
        if (tr.hits >= 3 && t - tr.born >= 0.75) {
          tr.status = 'confirmed';
          tr.id = (tr.domain === 'air' ? 'TRK-0' : tr.domain === 'surface' ? 'SRF-0' : 'GND-0') + this.next[tr.domain]++;
        } else if (t - lastHit > 1.5) { tr.dead = true; this.rejected++; continue; }
      } else if (t - lastHit > (tr.domain === 'air' ? 5 : 8)) {
        tr.dead = true; tr.lostAt = t; this.lost.push(tr); continue;
      } else tr.status = t - lastHit > 1 ? 'coasting' : 'confirmed';
      let miss = 1;
      for (const [k, at] of Object.entries(tr.last)) if (t - at < 3) miss *= 1 - WEIGHT[k];
      tr.conf = tr.conf ? tr.conf * 0.8 + (1 - miss) * 0.2 : 1 - miss;
      tr.hist.push([tr.x[0], tr.x[1]]);
      if (tr.hist.length > 120) tr.hist.shift();
    }
    this.lost = this.lost.filter(tr => tr.id);
    this.tracks = this.tracks.filter(tr => !tr.dead);
  }

  snapshot(t) {
    return this.tracks.filter(tr => tr.status !== 'tentative').map(tr => ({
      id: tr.id, domain: tr.domain, p: [tr.x[0], tr.x[1]], v: [tr.x[2], tr.x[3]], conf: tr.conf, cls: tr.cls, tag: tr.tag, alt: Math.round(tr.alt),
      status: tr.status, sig: tr.sig, truth: tr.truth, kinds: Object.fromEntries(Object.entries(tr.last).map(([k, at]) => [k, +(t - at).toFixed(2)])),
      sensors: [...tr.sensors], hist: tr.hist.slice(-80), born: tr.born,
      ell: ellipse(tr.P[0], tr.P[1], tr.P[5]), m2: +tr.m2.toFixed(2),
    }));
  }
  tentatives() { return this.tracks.filter(tr => tr.status === 'tentative').map(tr => [tr.x[0], tr.x[1]]); }
}
