// The small map a customer sees while someone is on the way: the real streets,
// the real route, drawn once on a canvas. Loaded only when a van is coming.

import { unzip, parse, snap, reach, steps, line, xy } from './net.js';

let net = null; const routes = new Map();
const roads = () => (net ||= fetch(new URL('../../map/roads.gz', import.meta.url)).then((r) => { if (!r.ok) throw new Error('roads'); return r.arrayBuffer(); }).then(unzip).then(parse).catch((e) => { net = null; throw e; }));

/** Draws the streets around the drive from a to b and returns where the van is after a share `f` of it. */
export async function miniMap(cv, a, b) {
  const g = await roads(), key = `${a.lon},${b.lon}`; let l = routes.get(key);
  if (!l) { const from = snap(g, ...xy(a.lon, a.lat)), to = snap(g, ...xy(b.lon, b.lat)); l = line(g, steps(g, reach(g, from, null, [to]), to)); routes.set(key, l); }
  const w = (cv.width = 1000), h = (cv.height = 600), c = cv.getContext('2d'), xs = l.p.map((p) => p[0]), ys = l.p.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min(w * 0.8 / Math.max(600, x1 - x0), h * 0.58 / Math.max(400, y1 - y0)), P = (x, y) => [w / 2 + (x - (x0 + x1) / 2) * s, h * 0.4 - (y - (y0 + y1) / 2) * s];
  c.fillStyle = '#e9ecf0'; c.fillRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round';
  for (const [lo, hi, color, wide] of [[5, 7, '#f7f8fa', 2], [2, 4, '#fff', 5], [0, 1, '#f3cf82', 7]]) {
    c.beginPath(); for (let e = 0; e < g.M; e++) { const k = g.cls(e); if (k < lo || k > hi) continue; const [px, py] = P(g.X[g.a[e]], g.Y[g.a[e]]), [qx, qy] = P(g.X[g.b[e]], g.Y[g.b[e]]); if (Math.max(px, qx) < -40 || Math.min(px, qx) > w + 40 || Math.max(py, qy) < -40 || Math.min(py, qy) > h + 40) continue; g.shape(e).forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(...p))); }
    c.strokeStyle = color; c.lineWidth = wide; c.stroke();
  }
  c.beginPath(); l.p.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(...p))); c.strokeStyle = '#3b5bfd'; c.lineWidth = 12; c.stroke();
  const [ex, ey] = P(...l.p.at(-1)); c.fillStyle = '#0b0b0c'; c.beginPath(); c.arc(ex, ey, 22, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, ey, 8, 0, 7); c.fill();
  return (f) => { const t = l.sec * f; let i = l.t.findIndex((x) => x >= t); if (i < 1) i = f >= 1 ? l.p.length - 1 : 1; const k = Math.min(1, (t - l.t[i - 1]) / (l.t[i] - l.t[i - 1] || 1)); return P(l.p[i - 1][0] + (l.p[i][0] - l.p[i - 1][0]) * k, l.p[i - 1][1] + (l.p[i][1] - l.p[i - 1][1]) * k); };
}
