// Road routing and radio networking.
//  - Roads: a graph built from the road polylines. Routes are found with
//    Dijkstra, and a road segment counts as closed when the fire model says
//    fire gets there less than SAFE_MIN minutes after the crew would.
//  - Radio: each team talks over cell when a working tower is in range,
//    otherwise hops across the mesh relays (the signal left after distance and
//    hills decides which links work), and only falls back to satellite when no path exists.

import { ROADS, DEVICES } from './world.js';
import { hAt } from './terrain.js';
import { dist, Heap, distToSeg } from './util.js';
import { arrivalAlong, NONE } from './fire.js';

// A crew must be this many minutes ahead of the fire on every road it uses.
export const SAFE_MIN = 10;

// ---------- roads ----------
const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3);
let RG = null;
export function roadGraph() {
  if (RG) return RG;
  const nodes = new Map(), edges = [];
  const node = p => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { k, p, out: [] }); return nodes.get(k); };
  for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) {
    const a = node(r.pts[i - 1]), b = node(r.pts[i]);
    const e = { a, b, road: r, len: dist(a.p, b.p) };
    edges.push(e); a.out.push({ to: b, e }); b.out.push({ to: a, e });
  }
  RG = { nodes, edges };
  return RG;
}

// Nearest point on any road.
export function snap(p) {
  const { edges } = roadGraph();
  let best = null, bd = Infinity;
  for (const e of edges) {
    const d = distToSeg(p, e.a.p, e.b.p);
    if (d < bd) { bd = d; best = e; }
  }
  const [ax, ay] = best.a.p, [bx, by] = best.b.p;
  const L = (bx - ax) ** 2 + (by - ay) ** 2;
  const k = Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / L));
  return { e: best, p: [ax + (bx - ax) * k, ay + (by - ay) * k], k };
}

// opts.fire = { arr, nowMin, speed (km per playback s), minPerSec } to avoid roads the fire will cut.
export function route(from, to, opts = {}) {
  const { nodes } = roadGraph();
  const s = snap(from), g = snap(to);
  const S = { k: 'S', p: s.p, out: [] }, T = { k: 'T', p: g.p, out: [] };
  const link = (n, sn) => {
    for (const end of [sn.e.a, sn.e.b]) {
      const e = { a: n, b: end, road: sn.e.road, len: dist(n.p, end.p) };
      n.out.push({ to: end, e });
      end.out.push({ to: n, e, temp: true });
    }
  };
  link(S, s); link(T, g);
  if (s.e === g.e) S.out.push({ to: T, e: { a: S, b: T, road: s.e.road, len: dist(S.p, T.p) } });
  const D = new Map([[S, 0]]), prev = new Map(), heap = new Heap();
  heap.push(0, S);
  const closed = [];
  while (heap.size) {
    const n = heap.pop(), d = heap.lastKey;
    if (d > (D.get(n) ?? Infinity)) continue;
    if (n === T) break;
    for (const { to: m, e } of n.out) {
      let nd = d + e.len;
      if (opts.fire) {
        const f = opts.fire;
        const etaMin = f.nowMin + (d / f.speed) * f.minPerSec;
        const a = arrivalAlong(f.arr, [n.p, m.p], 0.2).min;
        if (a !== NONE && a - etaMin < SAFE_MIN) { closed.push([n.p, m.p]); continue; }
      }
      if (nd < (D.get(m) ?? Infinity)) { D.set(m, nd); prev.set(m, n); heap.push(nd, m); }
    }
  }
  // clean temporary links
  for (const n of nodes.values()) n.out = n.out.filter(o => !o.temp);
  if (!prev.has(T) && S !== T) return { pts: null, closed, len: Infinity };
  const pts = [];
  for (let n = T; n; n = prev.get(n)) pts.unshift(n.p);
  const out = [from, ...pts, to].filter((p, i, a) => i === 0 || dist(p, a[i - 1]) > 0.005);
  let len = 0;
  for (let i = 1; i < out.length; i++) len += dist(out[i - 1], out[i]);
  return { pts: out, closed, len, via: roadsOn(out) };
}
function roadsOn(pts) {
  const names = [];
  for (let i = 1; i < pts.length; i++) {
    const mid = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    const n = snap(mid).e.road.name;
    if (names[names.length - 1] !== n) names.push(n);
  }
  return names;
}

// ---------- radio ----------
const RELAYS = DEVICES.filter(d => d.kind === 'relay');
// The oval of air a radio wave needs around its line (the first Fresnel zone),
// and how much of it the hills leave free. The ground is sampled 40 times.
export const MHZ = 915;
export function clearance(a, aUp, b, bUp, steps = 40) {
  const km = dist(a, b), h0 = hAt(...a) + aUp, h1 = hAt(...b) + bUp, line = [];
  let worst = Infinity;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, d1 = km * u, d2 = km - d1;
    const ground = hAt(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u) + d1 * d2 / 17;  // 17: the curve of the Earth
    const ray = h0 + (h1 - h0) * u, oval = 17.3 * Math.sqrt(d1 * d2 / (MHZ / 1000 * km));   // meters
    if (oval > 1) worst = Math.min(worst, (ray - ground) / oval);
    line.push({ u, ground, ray, oval });
  }
  return { km, line, worst };
}
// What is left of the signal, in dB above the weakest the radio can still hear.
export function signalLeft(km, worst) {
  const sent = 30 + 6 + 6, weakest = -105;            // 1 watt, two small antennas
  const air = 32.4 + 20 * Math.log10(MHZ) + 20 * Math.log10(Math.max(km, 0.05));
  const v = -worst * Math.SQRT2;                      // how far the hill reaches into the oval
  const hill = v > -0.78 ? 6.9 + 20 * Math.log10(Math.sqrt((v - 0.1) ** 2 + 1) + v - 0.1) : 0;
  return sent - air - hill - weakest;
}
const linkCache = new Map();
// Quality 0..1. A link needs 10 dB to spare, because signals fade.
function linkQ(a, aAgl, b, bAgl, range) {
  if (dist(a, b) > range) return 0;
  const k = key(a) + '|' + key(b);
  if (!linkCache.has(k)) { const c = clearance(a, aAgl, b, bAgl); linkCache.set(k, signalLeft(c.km, c.worst)); }
  const spare = linkCache.get(k) - 10;
  return spare > 0 ? Math.min(1, 0.15 + spare / 40) : 0;
}
export function towersUp(t, down) { return DEVICES.filter(d => d.kind === 'tower' && !(down[d.id] != null && t >= down[d.id])); }

// Path for a message from a team at p to the ops center.
export function commsPath(p, t, down, extraNodes = []) {
  // 1. Cell
  for (const tw of towersUp(t, down)) {
    if (dist(p, tw.p) <= tw.range) return { via: 'cell', hops: [p, tw.p], label: `Cell · ${tw.id}`, ms: 120 + Math.round(dist(p, tw.p) * 9) };
  }
  // 2. Mesh: Dijkstra over relays (+ other teams acting as repeaters).
  const nodes = [{ id: 'ME', p, agl: 5 }, ...RELAYS.map(r => ({ id: r.id, p: r.p, agl: r.agl })), ...extraNodes.filter(n => dist(n.p, p) > 0.05)];
  const base = nodes.findIndex(n => n.id === 'BASE');
  const D = new Array(nodes.length).fill(Infinity), prev = new Array(nodes.length).fill(-1);
  D[0] = 0;
  const done = new Array(nodes.length).fill(false);
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i;
    if (u < 0 || u === base) break;
    done[u] = true;
    for (let v = 0; v < nodes.length; v++) {
      if (done[v] || v === u) continue;
      const range = Math.min(nodes[u].id === 'ME' || nodes[u].team ? 6 : 9, nodes[v].team ? 6 : 9);
      const q = linkQ(nodes[u].p, nodes[u].agl, nodes[v].p, nodes[v].agl, range);
      if (!q) continue;
      const c = D[u] + 1 + (1 - q) * 2;
      if (c < D[v]) { D[v] = c; prev[v] = u; }
    }
  }
  if (D[base] < Infinity) {
    const hops = [];
    for (let i = base; i >= 0; i = prev[i]) hops.unshift(nodes[i]);
    return { via: 'mesh', hops: hops.map(n => n.p), ids: hops.map(n => n.id), up: hops.map(n => n.agl), label: `Mesh · ${hops.length - 1} hop${hops.length > 2 ? 's' : ''}`, ms: 300 + 220 * (hops.length - 1) };
  }
  // 3. Satellite
  return { via: 'sat', hops: [p], label: 'Satellite', ms: 9000 };
}
