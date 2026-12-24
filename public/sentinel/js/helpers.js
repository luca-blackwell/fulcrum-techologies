// The working parts behind the AI helpers. Each is ordinary code that runs in
// the visitor's browser on what the demo already knows: camera pixels, sound,
// positions and the event log. No outside service, nothing sent anywhere.

import { SIM, frameAt } from './engine.js';
import { DEVICES, FENCE, TEAMS, DRONES } from './world.js';
import { SATS, passes } from './sat.js';
import { TWR3_DOWN } from './engine.js';
import { DOOR } from './intruder.js';
import { los } from './terrain.js';
import { clock, dist, distToPoly, distToSeg, hash, bearing, Heap, minutes } from './util.js';

// ================= drones by sound =================
export const RATE = 8000, LEN = 8192;
export const SOUNDS = [
  { id: 'drone', name: 'A small drone' }, { id: 'waves', name: 'Waves and wind' },
  { id: 'gulls', name: 'Seagulls' }, { id: 'truck', name: 'A passing truck' },
];
const rnd = seed => { let x = seed * 2654435761 >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296 * 2 - 1; }; };
// One second of sound, with `noise` (0 to 1) of wind mixed in.
export function makeSound(id, noise = 0.3, seconds = LEN / RATE) {
  const n = Math.round(seconds * RATE), out = new Float32Array(n), r = rnd(7), T = 2 * Math.PI / RATE;
  let low = 0, wave = 0;
  const rotors = [182, 187, 191, 185], ph = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const w = r(), t = i / RATE; low += (w - low) * 0.12; let v = 0;
    if (id === 'drone') rotors.forEach((f, k) => { ph[k] += f * (1 + 0.004 * Math.sin(t * 5 + k)) * T; for (let h = 1; h <= 9; h++) v += Math.sin(ph[k] * h) * 0.09 / h ** 0.6; });
    if (id === 'waves') v = low * (0.8 + 0.5 * Math.sin(t * 1.7));
    if (id === 'gulls') { const c = (t * 2.2) % 1; if (c < 0.45) { wave += (1700 - 1500 * c + 260 * Math.sin(t * 38)) * T; v = (Math.sin(wave) + 0.4 * Math.sin(2 * wave)) * Math.sin(c / 0.45 * Math.PI) * 0.5; } }
    if (id === 'truck') { wave += 47 * (1 + 0.05 * Math.sin(t * 2)) * T; v = Math.sin(wave) * 0.42 + Math.sin(wave * 2) * 0.16 + low * 0.7; }
    out[i] = v * 0.7 + low * noise * 0.75;
  }
  return out;
}
export function spectrum(x) {
  const n = LEN, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
    const a = -2 * Math.PI * k / len, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + len / 2;
    const xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c;
    re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
  }
  return Float64Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i], im[i]));
}
// Rotors hum at one note and at exact multiples of it. For every possible note,
// add up how far its multiples stand out from the sound around them.
export function listen(x) {
  const S = spectrum(x), hz = RATE / LEN;
  const peak = f => { let m = 0; const w = Math.max(2, Math.round(f * 0.03 / hz)), c = Math.round(f / hz); for (let i = c - w; i <= c + w; i++) m = Math.max(m, S[i] || 0); return m; };
  const floor = f => { const c = Math.round(f / hz), w = Math.round(60 / hz), a = []; for (let i = Math.max(1, c - w); i <= c + w; i++) a.push(S[i] || 0); a.sort((p, q) => p - q); return a[a.length >> 1] + 1e-6; };
  let best = { note: 0, lines: 0, value: 0 };
  for (let f = 120; f <= 320; f += 1) {
    let lines = 0, value = 0;
    for (let h = 1; h <= 8; h++) { const db = 20 * Math.log10(peak(f * h) / floor(f * h)); if (db > 16) { lines++; value += Math.min(db, 40); } }
    if (lines > best.lines || (lines === best.lines && value > best.value)) best = { note: f, lines, value };
  }
  // The exact note: where the multiples really peak.
  if (best.lines) {
    let sum = 0, n = 0;
    for (let h = 1; h <= 8; h++) { const f = best.note * h, w = Math.max(2, Math.round(f * 0.03 / hz)), c = Math.round(f / hz); let at = c; for (let i = c - w; i <= c + w; i++) if (S[i] > S[at]) at = i; sum += S[at] * at * hz / h; n += S[at]; }
    best.note = Math.round(sum / n);
  }
  return { S, ...best, sure: Math.round(Math.min(98, best.lines / 8 * 98)), drone: best.lines >= 5 };
}

// ================= smoke in the picture =================
// Compares two pictures from the same camera (gray, w x h). Smoke is a soft
// patch that got brighter and joins up. Fog lifts the whole picture at once.
export const GX = 40, GY = 22;
export function blocks(img, w, h) {
  const out = new Float32Array(GX * GY), n = new Uint16Array(GX * GY);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const k = Math.min(GY - 1, y * GY / h | 0) * GX + Math.min(GX - 1, x * GX / w | 0); out[k] += img[y * w + x]; n[k]++; }
  return out.map((v, k) => v / n[k]);
}
export function findSmoke(now, before) {
  // Haze and exposure change a picture as gain x before + lift. Fit that line to
  // the blocks that agree with it, and look only at what it can't explain.
  let gain = 1, lift = 0, use = [...now.keys()];
  for (let pass = 0; pass < 6; pass++) {
    const n = use.length, mx = use.reduce((s, k) => s + before[k], 0) / n, my = use.reduce((s, k) => s + now[k], 0) / n;
    let xy = 0, xx = 1e-6; for (const k of use) { xy += (before[k] - mx) * (now[k] - my); xx += (before[k] - mx) ** 2; }
    gain = Math.max(0.3, Math.min(1.5, xy / xx)); lift = my - gain * mx;
    const off = [...now.keys()].map(k => [Math.abs(now[k] - gain * before[k] - lift), k]).sort((a, b) => a[0] - b[0]);
    use = off.slice(0, Math.round(off.length * 0.6)).map(o => o[1]);
  }
  const all = lift + (gain - 1) * 60;
  const on = now.map((v, k) => v - gain * before[k] - lift > 5 * gain ? 1 : 0), seen = new Uint8Array(on.length);
  let best = [];
  for (let k = 0; k < on.length; k++) {
    if (!on[k] || seen[k]) continue;
    const group = [k]; seen[k] = 1;
    for (let q = 0; q < group.length; q++) { const x = group[q] % GX, y = group[q] / GX | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, m = Y * GX + X; if (X >= 0 && Y >= 0 && X < GX && Y < GY && on[m] && !seen[m]) { seen[m] = 1; group.push(m); } } }
    if (group.length > best.length) best = group;
  }
  const xs = best.map(k => k % GX), ys = best.map(k => k / GX | 0);
  const smoke = best.length >= 5;
  return { smoke, fog: !smoke && all > 5, all, cells: best, box: best.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1] : null };
}

// ================= frozen or faked camera =================
// Every real picture has fresh grain, like static. A frozen camera repeats the
// last picture, and a faked one replays old pictures, so the grain comes back.
export function grainOf(img, w, h) {
  const out = new Float32Array(1200);
  for (let i = 0; i < out.length; i++) { const x = 2 + (hash(i, 1) * (w - 5) | 0), y = 40 + (hash(i, 2) * (h - 80) | 0), k = y * w + x; out[i] = img[k] - (img[k - 1] + img[k + 1] + img[k - w] + img[k + w]) / 4; }
  return out;
}
export function sameGrain(a, b) { let ab = 0, aa = 1e-9, bb = 1e-9; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb); }

// ================= the weakest way in =================
// Tries every way to walk from outside to the control building on a 20 m grid
// and keeps the one the cameras are least likely to see.
const W = 0.02, X0 = -5.3, Y0 = -2.35, NX = 86, NY = 74;
const RING = [...FENCE, FENCE[0]];
const cellP = k => [X0 + (k % NX) * W, Y0 + (k / NX | 0) * W];
export const YARD_CAMS = DEVICES.filter(d => d.kind === 'cam' && d.site === 'plant' && d.range > 0.1).map(d => ({ id: d.id, p: d.p, agl: d.agl, range: Math.min(d.range, 0.5), look: d.look, fov: d.ptz ? 180 : d.alpr ? 40 : 100 }));
const angle = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
function sees(c, p) {
  const d = dist(c.p, p); if (d > c.range) return 0;
  if (d > 0.02 && angle(bearing(c.p, p), c.look) > c.fov / 2) return 0;
  if (!los(c.p[0], c.p[1], c.agl, p[0], p[1], 1.7)) return 0;
  return 0.6 * (1 - (d / c.range) ** 2) + 0.02;   // chance to be noticed while crossing one 20 m square
}
const mapOf = c => Float32Array.from({ length: NX * NY }, (_, k) => sees(c, cellP(k)));
let base = null;
function walkIn(maps) {
  const cost = new Float32Array(NX * NY);
  for (let k = 0; k < cost.length; k++) { let miss = 0.997; for (const m of maps) miss *= 1 - m[k]; cost[k] = -Math.log(miss); }
  const [tx, ty] = [Math.round((DOOR[0] - X0) / W), Math.round((DOOR[1] - Y0) / W)], goal = ty * NX + tx;
  const D = new Float64Array(NX * NY).fill(Infinity), prev = new Int32Array(NX * NY).fill(-1), heap = new Heap();
  for (let x = 0; x < NX; x++) for (const y of [0, NY - 1]) { D[y * NX + x] = 0; heap.push(0, y * NX + x); }
  for (let y = 0; y < NY; y++) for (const x of [0, NX - 1]) { D[y * NX + x] = 0; heap.push(0, y * NX + x); }
  while (heap.size) {
    const k = heap.pop(); if (heap.lastKey > D[k]) continue; if (k === goal) break;
    const x = k % NX, y = k / NX | 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const X = x + a, Y = y + b; if ((!a && !b) || X < 0 || Y < 0 || X >= NX || Y >= NY) continue;
      const m = Y * NX + X, d = D[k] + (cost[k] + cost[m]) / 2 * Math.hypot(a, b);
      if (d < D[m]) { D[m] = d; prev[m] = k; heap.push(d, m); }
    }
  }
  const path = []; for (let k = goal; k >= 0; k = prev[k]) path.unshift(cellP(k));
  return { path, seen: 1 - Math.exp(-D[goal]), cost };
}
export function weakest(extra = []) {
  if (!base) base = YARD_CAMS.map(mapOf);
  const r = walkIn([...base, ...extra.map(mapOf)]);
  const cross = r.path.find((p, i) => i && distToPoly(p, RING) < 0.02) || r.path[0];
  const side = [['west', 3, 0], ['north', 0, 1], ['east', 1, 2], ['south', 2, 3]].map(([n, a, b]) => [n, distToSeg(cross, FENCE[a], FENCE[b])]).sort((a, b) => a[1] - b[1])[0][0];
  return { ...r, cross, side };
}
// Tries one new camera at many spots along the fence and keeps the best one.
export function bestNewCamera(extra = []) {
  let best = null, tried = 0;
  for (let i = 1; i < RING.length; i++) for (const u of [0.15, 0.5, 0.85]) {
    const [a, b] = [RING[i - 1], RING[i]], p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    for (const turn of [0, 180]) {
      const c = { id: 'C-' + (15 + extra.length), p, agl: 9, range: 0.5, look: ([0, 90, 180, 270][i - 1] + turn) % 360, fov: 100 };
      const r = weakest([...extra, c]); tried++;
      if (!best || r.seen > best.seen) best = { cam: c, seen: r.seen, side: ['north', 'east', 'south', 'west'][i - 1] };
    }
  }
  return { ...best, tried };
}
export const GRID_INFO = { NX, NY, W, X0, Y0 };

// ================= the best camera for anything =================
export function subjects(t) {
  const f = frameAt(t), out = [];
  if (f.person) out.push({ id: 'person', name: 'The person at the plant', p: f.person.p, agl: 1.7 });
  if (f.vehicle) out.push({ id: 'vehicle', name: 'The gray SUV', p: f.vehicle.p, agl: 1.5 });
  const a = f.tracks.find(x => x.id === f.lead) || f.tracks.find(x => x.domain === 'air'); if (a) out.push({ id: 'air', name: 'The unknown drone', p: a.p, agl: a.alt });
  for (const id of ['E41', 'S12', 'BRAVO']) { const tm = f.teams.find(x => x.id === id); out.push({ id, name: TEAMS.find(x => x.id === id).name, p: tm.p, agl: 2 }); }
  return out;
}
export function rankCameras(t, s) {
  const f = frameAt(t);
  const cams = DEVICES.filter(d => d.kind === 'cam').map(d => ({ id: d.id, name: d.name, p: d.p, agl: d.agl, range: d.range, look: d.look, fov: d.ptz ? 360 : 75 }));
  for (const d of f.drones) if (d.alt > 20) cams.push({ id: d.id, name: `Drone ${d.id}, looking down`, p: d.p, agl: d.alt, range: d.id === 'D-3' ? 1.3 : 0.35, look: 0, fov: 360 });
  return cams.map(c => {
    const d = dist(c.p, s.p);
    let why = '';
    if (d > c.range) why = 'too far away';
    else if (c.fov < 360 && d > 0.01 && angle(bearing(c.p, s.p), c.look) > c.fov / 2) why = 'facing the other way';
    else if (d > 0.02 && !los(c.p[0], c.p[1], c.agl, s.p[0], s.p[1], s.agl)) why = 'a hill is in the way';
    return { id: c.id, name: c.name, d, why, score: why ? 0 : Math.round(100 * (1 - 0.8 * d / c.range)) };
  }).sort((a, b) => b.score - a.score || a.d - b.d);
}

// ================= note for the next shift =================
export function handover(t) {
  const f = frameAt(t), done = [], open = [], watch = [];
  const names = { 'SEN-1042': 'Drone over the power plant', 'SEN-1043': 'Wildfire on the ridge', 'SEN-1044': 'Person at the power plant' };
  for (const id in names) {
    const st = SIM.caseState(id, t); if (!st) continue;
    const last = SIM.events.filter(e => e.t <= t && e.case === id && e.sev !== 'ai').pop();
    (['Closed', 'Handed off', 'Contained'].includes(st) ? done : open).push({ text: `${names[id]}: ${st.toLowerCase()}. ${last ? last.text : ''}`, at: last ? last.t : t });
  }
  for (const p of Object.values(SIM.props)) if (p.at <= t && (p.status === 'pending' || p.dt > t)) open.push({ text: `Waiting for your decision: ${p.title}.`, at: p.at });
  for (const tm of f.teams) if (tm.mode !== 'idle') watch.push({ text: `${TEAMS.find(x => x.id === tm.id).name}: ${tm.task}.`, at: t });
  for (const d of f.drones) if (d.alt > 5) watch.push({ text: `Drone ${d.id} (${DRONES.find(x => x.id === d.id).name.toLowerCase()}) is flying with ${Math.round(d.bat)}% battery.`, at: t });
  if (t >= TWR3_DOWN) watch.push({ text: 'The ridge cell tower (TWR-3) is still down. Crews there are on radio relays.', at: TWR3_DOWN });
  const next = SATS.filter(s => s.heat).flatMap(s => passes(s, t, t + 24 * 240, 10).slice(0, 1).map(p => ({ s, p }))).sort((a, b) => a.p.max - b.p.max)[0];
  if (next) watch.push({ text: `Next satellite that sees heat: ${next.s.name} at ${clock(next.p.max, false)}.`, at: t });
  return { done, open, watch };
}

// ================= the police report =================
// Every sentence comes from one line of the log. If the log doesn't have it,
// the report doesn't say it.
export function policeReport(t) {
  const E = kind => SIM.events.find(e => e.case === 'SEN-1044' && e.kind === kind && e.t <= t), L = [];
  const add = (e, text, proof) => { if (e) L.push({ t: e.t, text, proof, cam: e.cam }); };
  const at = e => `At ${clock(e.t, false)}`;
  let e;
  if ((e = E('behavior'))) add(e, `${at(e)}, a person was walking back and forth by the south fence of Coastline Energy Center.`, 'Walking pattern, camera C-4');
  if ((e = E('climb'))) add(e, `${at(e)}, they climbed the south fence.`, 'Thermal clip, camera C-4');
  if ((e = E('face'))) add(e, `${at(e)}, their face was compared with the staff who agreed to face checks. It matched nobody. We do not know who the person is.`, 'Face check, camera C-4');
  if ((e = E('photo'))) add(e, `${at(e)}, they held up a photo of a staff member to the control building door. The door stayed locked.`, 'Door camera C-5');
  if ((e = E('held'))) add(e, `${at(e)}, two guards, K. Alvarez and T. Nguyen, stopped the person. Nobody was hurt, and nothing was opened. ${minutes(e.t - (E('climb')?.t ?? e.t)).toFixed(0)} minutes had passed since the fence.`, 'Guard report, team Bravo');
  if ((e = E('left'))) add(e, `${at(e)}, the person climbed back over the fence and left. Nobody stopped them.`, 'Thermal clip, camera C-4');
  if ((e = E('handover'))) add(e, `${at(e)}, Sheriff unit 12 took over.`, 'Unit 12, radio message');
  return L;
}
