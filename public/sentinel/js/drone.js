// The site's own drone, simulated: it takes off, finds the person who climbed
// the fence, and films them from thirty feet away until the guard is there.
// It only films. Nothing here flies a real drone.
//
// Metres, x east, y north, z up. One run of `fly()` gives everything the
// screen shows: the camera's place, the points of the laser and the charts.

// Random numbers that are the same every time, so everyone sees the same flight.
export const rng = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- the yard ----------
export const FENCE = { x: 45, y: 30, h: 2.4 };
// [x, y, half width, half depth, height, what it is]
export const BOXES = [
  [24, 15, 12, 6.5, 6.2, 'building'], [24, 15, 4, 2.4, 7.6, 'roof unit'],
  [-26, -8, 3, 2, 4.2, 'transformer'], [-11, -8, 3, 2, 4.2, 'transformer'], [4, -8, 3, 2, 4.2, 'transformer'],
  [-33.5, -8, 0.25, 4, 6, 'wall'], [-3.5, -8, 0.25, 4, 6, 'wall'], [11.5, -8, 0.25, 4, 6, 'wall'],
  [-9, 13, 3.1, 1.3, 2.7, 'container'], [-30, 17, 3.4, 2.6, 3.4, 'shed'],
  [33, -19, 2.4, 1.05, 2.1, 'truck'],
];
// [x, y, radius, height]
export const TANKS = [[27, -13, 3.4, 6.4], [35.6, -9.5, 3.4, 6.4]];
export const POLES = [[-38, 3, 0.35, 13], [-7, 3, 0.35, 13], [38, 3, 0.35, 13]];
// [x, y, height, radius of the crown]
export const TREES = [[-38, -23, 8.5, 2.9], [-27, -35, 10, 3.4], [-14, -36, 8, 2.8], [-3, -34.5, 9.5, 3.2], [9, -36, 10.5, 3.5], [21, -35, 8.6, 3], [34, -36, 9.8, 3.3],
  [-50, -14, 9.4, 3.2], [-51, 2, 10.4, 3.5], [-50, 17, 8.8, 3], [-34, 36, 9.6, 3.3], [-18, 37, 8.4, 2.9], [0, 36, 10, 3.4], [50, 20, 9, 3.1], [51, -4, 10, 3.4], [-20.5, 24.5, 6.5, 2.2]];
// Three wires from pole to pole, hanging lower in the middle.
export const WIRES = [-1.6, 0, 1.6].flatMap(side => POLES.slice(1).flatMap((b, i) => {
  const a = POLES[i], at = k => [a[0] + (b[0] - a[0]) * k, 3 + side, 12.4 - 6 * k * (1 - k)];
  return Array.from({ length: 6 }, (_, k) => [at(k / 6), at((k + 1) / 6)]);
}));
export const DOCK = [-30, 17, 3.6];
export const GUARD = [[26, 27, -11], [30, 14, -16], [34.5, 1, -21.6]]; // time, place

// ---------- the person ----------
// They leave the locked door, see the drone, run, hide and give up at the fence.
const WALK = [[0, 18, 7.4], [4, 18, 7.2], [8, 11.5, 2.6], [11.5, 1.5, 6], [14, -4, 9.6], [16.5, -8, 10.4], [18.6, -13.6, 9.6], [21.5, -18.6, 0.5], [24.5, -18.5, -9], [28, -17, -18.5], [31, -8.5, -23.2], [40, -8, -23.4]];
export function along(path, t) {
  let i = 0; while (i < path.length - 2 && path[i + 1][0] < t) i++;
  const P = k => path[Math.max(0, Math.min(path.length - 1, k))], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
  const L = c[0] - b[0], k = Math.max(0, Math.min(1, (t - b[0]) / L)), out = [];
  for (const q of [1, 2]) { // a smooth curve through every place, at the right moment
    const m0 = (c[q] - a[q]) / Math.max(0.1, c[0] - a[0]) * L, m1 = (d[q] - b[q]) / Math.max(0.1, d[0] - b[0]) * L;
    out.push((2 * k ** 3 - 3 * k ** 2 + 1) * b[q] + (k ** 3 - 2 * k ** 2 + k) * m0 + (3 * k ** 2 - 2 * k ** 3) * c[q] + (k ** 3 - k ** 2) * m1);
  }
  return out;
}
export const personAt = t => along(WALK, t);
export const guardAt = t => along(GUARD, Math.max(GUARD[0][0], t));

// ---------- the laser ----------
const boxHit = (o, d, [x, y, w, e, h]) => {
  let near = 0.01, far = 99;
  for (const [p, v, lo, hi] of [[o[0], d[0], x - w, x + w], [o[1], d[1], y - e, y + e], [o[2], d[2], 0, h]]) {
    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return 99; continue; }
    const a = (lo - p) / v, b = (hi - p) / v; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : 99;
};
const postHit = (o, d, [x, y, r, h]) => {
  const px = o[0] - x, py = o[1] - y, a = d[0] ** 2 + d[1] ** 2, b = px * d[0] + py * d[1], q = b * b - a * (px * px + py * py - r * r);
  if (q < 0) return 99;
  const s = (-b - Math.sqrt(q)) / a, z = o[2] + d[2] * s; if (s > 0.01 && z > 0 && z < h) return s;
  const top = (h - o[2]) / d[2]; return top > 0.01 && Math.hypot(px + d[0] * top, py + d[1] * top) < r ? top : 99;
};
const crownHit = (o, d, [x, y, h, r], rand) => { // a beam slips a little way into the leaves
  const c = [x - o[0], y - o[1], h - r * 1.15 - o[2]], b = c[0] * d[0] + c[1] * d[1] + c[2] * d[2], q = r * r - (c[0] ** 2 + c[1] ** 2 + c[2] ** 2 - b * b);
  return q > 0 && b > 0 ? b - Math.sqrt(q) * (1 - rand() ** 2 * 0.9) : 99;
};
const wireHit = (o, d, [a, b]) => {
  const m = [(a[0] + b[0]) / 2 - o[0], a[1] - o[1], (a[2] + b[2]) / 2 - o[2]], s = m[1] / d[1]; if (!(s > 0 && s < 45)) return 99;
  const x = o[0] + d[0] * s; if (x < a[0] || x > b[0]) return 99;
  const z = a[2] + (b[2] - a[2]) * (x - a[0]) / (b[0] - a[0]); return Math.abs(o[2] + d[2] * s - z) < 0.16 ? s : 99;
};

/** One pulse of light: how far until it hits something, and what that is. */
export function pulse(from, dir, rand, person) {
  let far = 45, what = null;
  const see = (d, name) => { if (d < far) { far = d; what = name; } };
  if (dir[2] < 0) see(-from[2] / dir[2], 'ground');
  for (const b of BOXES) see(boxHit(from, dir, b), b[5]);
  for (const p of [...TANKS, ...POLES]) see(postHit(from, dir, p), 'post');
  for (const t of TREES) { see(crownHit(from, dir, t, rand), 'tree'); see(postHit(from, dir, [t[0], t[1], 0.22, t[2] * 0.6]), 'tree'); }
  for (const w of WIRES) see(wireHit(from, dir, w), 'wire');
  if (person) see(postHit(from, dir, [person[0], person[1], 0.32, 1.8]), 'person');
  return { far, what };
}
const clearView = (a, b) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...d), u = d.map(v => v / n);
  return BOXES.every(q => boxHit(a, u, q) > n) && TANKS.every(q => postHit(a, u, q) > n);
};

// ---------- the flight ----------
/** Room around a place: metres to the nearest thing the laser has seen. */
export function room([x, y, z]) {
  let m = z;
  for (const [bx, by, w, d, h] of BOXES) m = Math.min(m, Math.hypot(Math.max(0, Math.abs(x - bx) - w), Math.max(0, Math.abs(y - by) - d), Math.max(0, z - h)));
  for (const [px, py, r, h] of [...TANKS, ...POLES]) m = Math.min(m, Math.hypot(Math.max(0, Math.hypot(x - px, y - py) - r), Math.max(0, z - h)));
  for (const [tx, ty, h, r] of TREES) m = Math.min(m, Math.hypot(x - tx, y - ty, z - (h - r * 1.15)) - r);
  for (const [a, b] of WIRES) if (x > a[0] - 3 && x < b[0] + 3) m = Math.min(m, Math.hypot(y - a[1], z - (a[2] + b[2]) / 2));
  return m;
}

export const KEEP = 9.1, NEVER = 7.5; // metres: thirty feet away, and never closer than this

const ours = ([x, y]) => Math.abs(x) < FENCE.x - 1 && Math.abs(y) < FENCE.y - 1;

/** Tries many small turns, throws out the unsafe ones and takes the best. */
export function steer(p, v, person, moves) {
  let best = [0, 0, 0], score = Infinity;
  for (const m of moves) {
    const next = v.map((s, i) => s + (m[i] - s) * 0.35), at = p.map((s, i) => s + next[i] * 1.1);
    const away = Math.hypot(at[0] - person[0], at[1] - person[1]), free = Math.min(room(at), room(p.map((s, i) => s + next[i] * 0.55)));
    if (free < 1.5 || away < NEVER || !ours(at)) continue;      // too close to a thing or a person, or off our land
    const cost = Math.abs(away - KEEP) * 1.5 + Math.abs(at[2] - 5) * 0.8 // stay thirty feet away, at a steady height
      + (clearView(at, [...person, 1.2]) ? 0 : 7)               // never lose sight of them
      + 3 / free + Math.hypot(...m.map((s, i) => s - v[i])) * 0.22; // keep clear, and fly calmly
    if (cost < score) { score = cost; best = m; }
  }
  return best;
}

export const DT = 0.05, LENGTH = 38;
const MOVES = [[0, 0, 0]];
for (let a = 0; a < 16; a++) for (const s of [1.5, 3.5, 6]) for (const up of [-1.4, 0, 1.4]) MOVES.push([Math.cos(a / 8 * Math.PI) * s, Math.sin(a / 8 * Math.PI) * s, up]);

/** The whole flight, worked out once. */
export function fly() {
  const track = [], n = Math.round(LENGTH / DT);
  let p = [...DOCK], v = [0, 0, 0], want = [0, 0, 0], found = 0;
  for (let i = 0; i <= n; i++) {
    const t = i * DT, person = personAt(t), dist = Math.hypot(person[0] - p[0], person[1] - p[1], 1 - p[2]);
    let mode = t < 1 ? 'ready' : t < 4.2 ? 'takeoff' : 'search';
    if (mode === 'search') { if (!found && dist < 14 && clearView(p, [...person, 1.2])) found = t; if (found) mode = 'follow'; }
    if (mode === 'ready') want = [0, 0, 0];
    else if (mode === 'takeoff') want = [0, 0, Math.min(3.4, (9.5 - p[2]) * 1.6)];
    else if (i % 4 === 0) want = steer(p, v, personAt(t + 0.9), MOVES); // aims at where they will be
    v = v.map((s, k) => s + Math.max(-0.28, Math.min(0.28, (want[k] - s) * 0.13))); p = p.map((s, k) => s + v[k] * DT);
    const was = track.at(-1)?.person || person;
    track.push({ t, p, v, mode, person, dist, speed: Math.hypot(v[0], v[1]), walk: Math.hypot(person[0] - was[0], person[1] - was[1]) / DT, free: room(p) });
  }
  return { track, found };
}
export function at(F, t) { // between two steps, so the picture moves smoothly
  const k = Math.max(0, Math.min(F.track.length - 1, t / DT)), i = Math.min(F.track.length - 2, Math.floor(k)), u = k - i, a = F.track[i], b = F.track[i + 1], mix = (p, q) => (Array.isArray(p) ? p.map((v, c) => v + (q[c] - v) * u) : p + (q - p) * u);
  return { ...(u < 0.5 ? a : b), t: mix(a.t, b.t), p: mix(a.p, b.p), v: mix(a.v, b.v), person: mix(a.person, b.person), dist: mix(a.dist, b.dist), speed: mix(a.speed, b.speed), walk: mix(a.walk, b.walk), free: mix(a.free, b.free) };
}

export const BEAMS = 340;
/** What the laser sees in one step of the flight: x, y, z, the moment, and 1 for the person. */
export function scan(F, i, out, beams = BEAMS) {
  const { t, p, person } = F.track[i], rand = rng(41 + i);
  for (let k = 0; k < beams; k++) {
    const turn = i * 0.61 + k * 2.39996, up = -1.12 + 1.75 * rand(), dir = [Math.cos(turn) * Math.cos(up), Math.sin(turn) * Math.cos(up), Math.sin(up)];
    const { far, what } = pulse(p, dir, rand, person);
    if (!what || (what === 'ground' && rand() < 0.6)) continue;
    const s = far + (rand() - 0.5) * 0.05; // a real one is about an inch off
    out.push(p[0] + dir[0] * s, p[1] + dir[1] * s, p[2] + dir[2] * s, t, what === 'person' ? 1 : 0);
  }
}

const FEET = 3.28084, SIDES = ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast'];
/** What the guard's phone says: how far the person is, which way, and since when. */
export function brief(F, t) {
  const { person, mode } = at(F, t), guard = guardAt(t), x = person[0] - guard[0], y = person[1] - guard[1];
  return {
    feet: Math.round(Math.hypot(x, y) * FEET / 5) * 5,
    way: SIDES[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8],
    place: person[1] < -14 ? 'by the south fence' : BOXES.some(b => b[5] === 'transformer' && Math.hypot(person[0] - b[0], person[1] - b[1]) < 9) ? 'between the transformers' : 'in the yard',
    seen: mode === 'follow', since: Math.max(0, Math.round(t - F.found)),
  };
}
