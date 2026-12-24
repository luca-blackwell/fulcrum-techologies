// Face check. The faces here are drawn, not real people: each one is 24 shape
// numbers that place 34 points in 3D. The check does what a real one does:
// find the points, turn them into a list of 128 numbers (an embedding), and
// compare that list with the lists of staff who agreed to it. A real system
// gets its numbers from a trained network; owncam.js runs one on a visitor's
// own camera.

import { STAFF } from './world.js';
import { hash } from './util.js';

const gauss = (...k) => Math.sqrt(-2 * Math.log(1 - hash(...k) * 0.9999)) * Math.cos(2 * Math.PI * hash(...k, 77));
export const SHAPES = 24, NUMBERS = 128;
// Default match line: how alike two lists must be to count as the same person.
export const NEED = 0.7;

export const shapeOf = seed => Array.from({ length: SHAPES }, (_, i) => gauss(seed, i, 5));

// 24 shape numbers -> named 3D points. Units: half a face width.
export function points(s) {
  const k = i => s[i], P = [];
  const both = (x, y, z) => { P.push([-x, y, z], [x, y, z]); };
  const ex = 0.42 + 0.045 * k(0), ey = -0.12 + 0.04 * k(1), ew = 0.15 + 0.022 * k(2), eh = 0.055 + 0.013 * k(3);
  both(ex - ew, ey + 0.012 * k(4), 0.2); both(ex + ew, ey - 0.018 * k(4), 0.08); both(ex, ey - eh, 0.2); both(ex, ey + eh, 0.2);  // eyes 0-7
  const by = ey - 0.2 - 0.035 * k(5);
  both(ex - ew - 0.03 * k(6), by + 0.022 * k(7), 0.26); both(ex, by - 0.05 - 0.018 * k(8), 0.25); both(ex + ew + 0.05, by + 0.03 * k(9), 0.1); // brows 8-13
  const nl = 0.4 + 0.055 * k(10), nw = 0.15 + 0.028 * k(11), nz = 0.55 + 0.07 * k(12);
  P.push([0, ey, 0.28], [0, ey + nl * 0.6, 0.28 + (nz - 0.28) * 0.65], [0, ey + nl, nz]); both(nw, ey + nl + 0.05, 0.3);          // nose 14-18
  const my = ey + nl + 0.27 + 0.04 * k(13), mw = 0.27 + 0.04 * k(14), ml = 0.06 + 0.018 * k(15);
  both(mw, my + 0.016 * k(16), 0.2); P.push([0, my - ml, 0.36], [0, my + ml + 0.012 * k(17), 0.34]);                              // mouth 19-22
  const cy = my + 0.4 + 0.055 * k(18), cw = 0.22 + 0.045 * k(19), jw = 0.7 + 0.055 * k(20), ck = 0.86 + 0.045 * k(21);
  P.push([0, cy, 0.25]); both(cw, cy - 0.05, 0.18); both(jw, my - 0.02, -0.15); both(ck, ey + 0.2, -0.25);                      // chin and jaw 23-29
  both(0.84 + 0.04 * k(22), ey - 0.3, -0.25); both(0.5, ey - 0.78 - 0.05 * k(23), 0);                                           // forehead 30-33
  return P;
}

// Straighten the face: middle of the eyes at zero, eyes one unit apart.
const flat = P => {
  const L = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2], R = [(P[1][0] + P[3][0]) / 2, (P[1][1] + P[3][1]) / 2];
  const dx = R[0] - L[0], dy = R[1] - L[1], d = Math.hypot(dx, dy), c = dx / d, n = dy / d, mx = (L[0] + R[0]) / 2, my = (L[1] + R[1]) / 2;
  return P.map(([x, y]) => { const u = (x - mx) / d, v = (y - my) / d; return [u * c + v * n, v * c - u * n]; });
};
// How each measure varies between people, so that all of them count the same.
const POP = (() => {
  const all = Array.from({ length: 300 }, (_, i) => flat(points(shapeOf(5000 + i))).flat());
  const n = all[0].length, mean = Array(n).fill(0), sd = Array(n).fill(0);
  for (const a of all) a.forEach((v, i) => { mean[i] += v / all.length; });
  for (const a of all) a.forEach((v, i) => { sd[i] += (v - mean[i]) ** 2 / all.length; });
  return { mean, sd: sd.map(v => Math.sqrt(v) + 0.012) };
})();
const MIX = Array.from({ length: NUMBERS }, (_, r) => POP.mean.map((_, c) => gauss(r, c, 9)));
export function embed(P) {
  const z = flat(P).flat().map((v, i) => (v - POP.mean[i]) / POP.sd[i]);
  const e = MIX.map(row => row.reduce((s, w, i) => s + w * z[i], 0)), L = Math.hypot(...e);
  return e.map(v => v / L);
}
export const alike = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
// What a camera measures: the points, each a little off. `blur` 1 is a clear picture.
export const seen = (s, blur, shot) => points(s).map(([x, y, z], i) => [x + gauss(shot, i, 1) * 0.0028 * blur, y + gauss(shot, i, 2) * 0.0028 * blur, z]);

const SEED = { 'emp-0412': 11, 'emp-0587': 23, 'emp-0218': 37 };
export const PEOPLE = STAFF.map(p => ({ ...p, shape: shapeOf(SEED[p.id]), list: embed(seen(shapeOf(SEED[p.id]), 0.6, SEED[p.id])) }));
export const STRANGER = shapeOf(406);

// Compare one picture with everyone who agreed.
export function check(P, need = NEED) {
  const list = embed(P);
  const scores = PEOPLE.map(p => ({ id: p.id, name: p.name, score: alike(list, p.list) })).sort((a, b) => b.score - a.score);
  return { list, scores, best: scores[0], need, match: scores[0].score >= need };
}
// Is it a live face? A turning head moves the nose against the eyes, because
// the nose sticks out. A photo is flat, so everything moves together. And
// people blink. `turn` in radians; returns how far the nose moved, in eye widths.
export function turnShift(s, turn, isFlat) {
  const at = a => { const p = points(s).map(([x, y, z]) => [x * Math.cos(a) + (isFlat ? 0 : z) * Math.sin(a), y]), q = flat(p); return q[16][0]; };
  return Math.abs(at(turn) - at(-turn));
}
export const LIVE = 0.12;
export const CHECKS = {
  yard: check(seen(STRANGER, 1.6, 1)),
  photo: { ...check(seen(PEOPLE[2].shape, 1.2, 2)), shift: turnShift(PEOPLE[2].shape, 0.25, true) },
};

// Everything that could be measured about the match line: how often it lets a
// stranger through, and how often it turns staff away.
let trials = null;
export function errors(need) {
  if (!trials) {
    trials = { same: [], other: [] };
    for (let i = 0; i < 600; i++) {
      const s = shapeOf(9000 + i), a = embed(seen(s, 0.6, i));
      trials.same.push(alike(a, embed(seen(s, 1 + 2 * hash(i, 3), 3000 + i))));
      trials.other.push(alike(a, embed(seen(shapeOf(20000 + i), 1.5, 6000 + i))));
    }
  }
  return { n: 600, wrongIn: trials.other.filter(v => v >= need).length, wrongOut: trials.same.filter(v => v < need).length };
}

// ---------- drawing ----------
// opts: { turn, blink, hide (blurred), dots, flat (a photo), color }
export function drawFace(g, s, x, y, r, o = {}) {
  const a = o.turn || 0, P = points(s).map(([px, py, pz]) => [x + (px * Math.cos(a) + (o.flat ? 0 : pz) * Math.sin(a)) * r, y + (py + 0.05) * r]);
  const v = o.tone ?? 178, fill = (t) => `rgb(${t},${t},${t})`;
  const smooth = ids => { const q = ids.map(i => P[i]); g.beginPath(); q.forEach((p, i) => { const n = q[(i + 1) % q.length], mx = (p[0] + n[0]) / 2, my = (p[1] + n[1]) / 2; i ? g.quadraticCurveTo(p[0], p[1], mx, my) : g.moveTo(mx, my); }); const p = q[0], n = q[1]; g.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); g.closePath(); };
  g.save();
  g.fillStyle = fill(v * 0.32); g.beginPath(); g.ellipse(x, y - 0.42 * r, r * 1.02, r * 0.86, 0, Math.PI, 0); g.fill();       // hair behind
  g.fillStyle = fill(v * 0.72); g.fillRect(x - r * 0.36, y + r * 0.6, r * 0.72, r * 0.7);                                     // neck
  smooth([32, 33, 31, 29, 27, 25, 23, 24, 26, 28, 30]);
  const gr = g.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r * 1.2); gr.addColorStop(0, fill(v)); gr.addColorStop(1, fill(v * 0.66)); g.fillStyle = gr; g.fill();
  if (!o.hide) {
    for (const [i, o2, u, d, side] of [[0, 2, 4, 6, -1], [1, 3, 5, 7, 1]]) {
      const w = Math.abs(P[o2][0] - P[i][0]) / 2, cx = (P[o2][0] + P[i][0]) / 2, cy = (P[u][1] + P[d][1]) / 2, h = Math.max(0.6, Math.abs(P[d][1] - P[u][1]) / 2) * (o.blink ? 0.08 : 1);
      g.fillStyle = '#ececec'; g.beginPath(); g.ellipse(cx, cy, w, h, 0, 0, 7); g.fill();
      if (!o.blink) { g.fillStyle = '#26282b'; g.beginPath(); g.arc(cx, cy, Math.min(h, w) * 0.95, 0, 7); g.fill(); }
      g.strokeStyle = fill(v * 0.3); g.lineWidth = Math.max(1, r * 0.05); g.lineCap = 'round';
      const b = side < 0 ? [8, 10, 12] : [9, 11, 13]; g.beginPath(); g.moveTo(...P[b[0]]); g.quadraticCurveTo(...P[b[1]], ...P[b[2]]); g.stroke();
    }
    g.strokeStyle = fill(v * 0.55); g.lineWidth = Math.max(1, r * 0.03); g.beginPath(); g.moveTo(...P[17]); g.quadraticCurveTo(P[16][0], P[16][1] + r * 0.09, ...P[18]); g.stroke();
    g.fillStyle = fill(v * 0.52); g.beginPath(); g.moveTo(...P[19]); g.quadraticCurveTo(P[21][0], P[21][1] - r * 0.03, ...P[20]); g.quadraticCurveTo(P[22][0], P[22][1] + r * 0.03, ...P[19]); g.fill();
  } else {
    const n = 7, w = r * 1.7 / n;
    g.beginPath(); g.ellipse(x, y + r * 0.05, r * 0.82, r * 0.95, 0, 0, 7); g.clip();
    for (let i = 0; i < n; i++) for (let j = 0; j < n + 1; j++) { g.fillStyle = fill(v * (0.5 + 0.45 * hash(i, j, 3))); g.fillRect(x - r * 0.85 + i * w, y - r * 0.95 + j * w, w + 0.6, w + 0.6); }
  }
  g.restore();
  if (o.dots) { g.fillStyle = o.color || '#7cc4ff'; for (const p of P) { g.beginPath(); g.arc(p[0], p[1], Math.max(1.3, r * 0.028), 0, 7); g.fill(); } }
  return P;
}
