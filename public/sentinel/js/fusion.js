// Sensor fusion. Each sensor reports on its own: radar gives position, an RF
// scanner hears a control link and a bearing, a camera classifies what it
// sees. The tracker associates reports to tracks (nearest neighbour inside a
// gate), smooths them with an alpha-beta filter, and scores each track by how
// many independent kinds of sensor agree.

// Probability that a single kind of sensor alone is right about "this is a real drone".
export const WEIGHT = { radar: 0.45, rf: 0.6, cam: 0.86, drone: 0.9, alpr: 0.9, ais: 0.95 };
export const KIND_NAME = { radar: 'Radar', rf: 'RF', cam: 'Camera AI', drone: 'Drone camera', alpr: 'Plate reader', ais: 'AIS transponder' };

const GATE = { air: 0.35, surface: 0.3, ground: 0.25 };

export class Fusion {
  constructor() {
    this.tracks = [];
    this.next = { air: 107, surface: 201, ground: 301 };
    this.rejected = 0;
    this.raw = 0;
    this.assoc = 0;
  }

  step(t, reports, dt) {
    // 1. Predict every track forward.
    for (const tr of this.tracks) {
      tr.p = [tr.p[0] + tr.v[0] * dt, tr.p[1] + tr.v[1] * dt];
    }
    // 2. Associate positional reports.
    for (const r of reports) {
      this.raw++;
      if (!r.p) continue;
      let best = null, bd = GATE[r.domain] + (r.err || 0);
      for (const tr of this.tracks) {
        if (tr.domain !== r.domain || tr.dead) continue;
        const d = Math.hypot(tr.p[0] - r.p[0], tr.p[1] - r.p[1]);
        if (d < bd) { bd = d; best = tr; }
      }
      if (!best) {
        best = { id: null, domain: r.domain, p: r.p.slice(), v: [0, 0], born: t, hits: 0, last: {}, hist: [], status: 'tentative', cls: null, alt: r.alt || 0, conf: 0, sensors: new Set() };
        this.tracks.push(best);
      } else {
        this.assoc++;
        // Alpha-beta filter: blend the prediction with the measurement.
        const a = r.kind === 'radar' ? 0.45 : 0.7, b = r.kind === 'radar' ? 0.12 : 0.25;
        const ex = r.p[0] - best.p[0], ey = r.p[1] - best.p[1];
        best.p = [best.p[0] + a * ex, best.p[1] + a * ey];
        best.v = [best.v[0] + (b * ex) / Math.max(dt, 0.05), best.v[1] + (b * ey) / Math.max(dt, 0.05)];
        const sp = Math.hypot(best.v[0], best.v[1]), max = r.domain === 'air' ? 0.5 : 0.35;
        if (sp > max) best.v = [best.v[0] * max / sp, best.v[1] * max / sp];
      }
      best.hits++;
      best.last[r.kind] = t;
      best.sensors.add(r.sensor);
      if (r.alt != null) best.alt = best.alt * 0.7 + r.alt * 0.3;
      if (r.cls && (!best.clsW || WEIGHT[r.kind] >= best.clsW)) { best.cls = r.cls; best.clsW = WEIGHT[r.kind]; }
      if (r.tag) best.tag = r.tag;
    }
    // 3. Non-positional evidence: an RF control link belongs to the airborne track.
    for (const r of reports) {
      if (r.kind !== 'rf' || r.p) continue;
      const air = this.tracks.filter(tr => tr.domain === 'air' && !tr.dead && tr.hits > 1);
      if (air.length) {
        const tr = air.sort((x, y) => y.hits - x.hits)[0];
        tr.last.rf = t; tr.sensors.add(r.sensor); tr.sig = r.sig;
        if (!tr.cls) tr.cls = 'UAS · control link';
      }
    }
    // 4. Track management and scoring.
    for (const tr of this.tracks) {
      if (tr.dead) continue;
      const lastHit = Math.max(...Object.values(tr.last));
      const age = t - tr.born;
      if (tr.status === 'tentative') {
        if (tr.hits >= 3 && age >= 0.75) {
          tr.status = 'confirmed';
          tr.id = (tr.domain === 'air' ? 'TRK-0' : tr.domain === 'surface' ? 'SRF-0' : 'GND-0') + this.next[tr.domain]++;
        } else if (t - lastHit > 1.5) { tr.dead = true; this.rejected++; continue; }
      } else if (t - lastHit > (tr.domain === 'air' ? 5 : 8)) {
        tr.dead = true; tr.lostAt = t; continue;
      } else if (t - lastHit > 1) tr.status = 'coasting';
      else tr.status = 'confirmed';
      let miss = 1;
      for (const [k, at] of Object.entries(tr.last)) if (t - at < 3) miss *= 1 - WEIGHT[k];
      const c = 1 - miss;
      tr.conf = tr.conf ? tr.conf * 0.8 + c * 0.2 : c;
      tr.hist.push([tr.p[0], tr.p[1]]);
      if (tr.hist.length > 120) tr.hist.shift();
    }
    // Forget dead tracks after a while (they stay in the event log).
    this.lost = this.tracks.filter(tr => tr.dead && tr.lostAt === t && tr.id);
    this.tracks = this.tracks.filter(tr => !tr.dead);
  }

  snapshot(t) {
    return this.tracks.filter(tr => tr.status !== 'tentative' && !tr.dead).map(tr => ({
      id: tr.id, domain: tr.domain, p: tr.p.slice(), v: tr.v.slice(), conf: tr.conf, cls: tr.cls, tag: tr.tag, alt: Math.round(tr.alt),
      status: tr.status, sig: tr.sig, kinds: Object.fromEntries(Object.entries(tr.last).map(([k, at]) => [k, +(t - at).toFixed(2)])),
      sensors: [...tr.sensors], hist: tr.hist.slice(-80), born: tr.born,
    }));
  }
  tentatives() { return this.tracks.filter(tr => tr.status === 'tentative' && !tr.dead).map(tr => tr.p.slice()); }
}

// Two bearings (degrees from north) from two sensors -> intersection point.
export function triangulate(a, ba, b, bb) {
  const ra = ba * Math.PI / 180, rb = bb * Math.PI / 180;
  const da = [Math.sin(ra), Math.cos(ra)], db = [Math.sin(rb), Math.cos(rb)];
  const den = da[0] * db[1] - da[1] * db[0];
  if (Math.abs(den) < 1e-3) return null;
  const k = ((b[0] - a[0]) * db[1] - (b[1] - a[1]) * db[0]) / den;
  if (k < 0) return null;
  const p = [a[0] + da[0] * k, a[1] + da[1] * k];
  // Error grows as the two bearings get closer to parallel.
  const err = 0.06 / Math.max(0.15, Math.abs(den)) * (1 + k / 3);
  return { p, err };
}
