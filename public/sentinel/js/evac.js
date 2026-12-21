// Evacuation traffic, simulated car by car.
//
// Pine Hollow has 712 homes and one way out to the west, plus a narrow ridge
// road to the north. When the order goes out, each household leaves when it
// is ready (some in 5 minutes, some in 30: a measured "departure curve"),
// drives its street to the main road and joins the traffic.
//
// Every road has a capacity (cars per hour it can pass) and room for so many
// cars. When more cars arrive than the road can pass, a queue builds, and if
// the queue fills the road it backs up into the streets behind it. This is a
// point-queue traffic model with spillback, the same family of model that
// transport planners use for evacuation studies, run for about 900 cars.

import { place } from './world.js';
import { rng } from './ensemble.js';

const PINE = place('pine').p;
export const HOMES = 712, CARS_PER_HOME = 1.27, PEOPLE = place('pine').pop;

// Roads: polylines with class. Junction points are shared vertices.
const CLASS = {
  local: { cap: 500, mph: 25, lanes: 1, name: 'Neighbourhood street' },
  arterial: { cap: 1200, mph: 45, lanes: 1, name: 'Pine Hollow Road' },
  ridge: { cap: 800, mph: 30, lanes: 1, name: 'Skyline Road' },
};
const STREETS = [
  { id: 'L1', cls: 'local', pts: [[2.6, -2.4], [2.3, -2.6], [2.0, -2.8]], homes: 140, split: 'north' },
  { id: 'L2', cls: 'local', pts: [[2.7, -3.2], [2.35, -3.0], [2.0, -2.8]], homes: 130, split: 'west' },
  { id: 'L3', cls: 'local', pts: [[1.9, -3.35], [1.95, -3.05], [2.0, -2.8]], homes: 110, split: 'west' },
  { id: 'L4', cls: 'local', pts: [[1.45, -3.2], [1.3, -2.95], [1.2, -2.7]], homes: 120, split: 'west' },
  { id: 'L5', cls: 'local', pts: [[1.95, -2.15], [1.6, -2.267]], homes: 90, split: 'north' },
  { id: 'L6', cls: 'local', pts: [[2.4, -2.0], [2.0, -2.3], [1.75, -2.467]], homes: 122, split: 'north' },
];
const MAIN = [
  { id: 'PHW', cls: 'arterial', pts: [[2.0, -2.8], [1.2, -2.7], [0.4, -2.6], [-1.6, -2.3], [-3.7, -2.6]] },
  { id: 'SKY', cls: 'ridge', pts: [[2.0, -2.8], [1.75, -2.467], [1.6, -2.267], [1.4, -2.0], [1.6, -1.2], [2.2, 0.2], [2.0, 1.6], [1.0, 3.3]] },
];
// Where a car counts as safe: well clear of the fire, on the way to the shelter.
const SINKS = { west: [-3.7, -2.6], north: [1.0, 3.3] };
const SAFE = { west: [-1.6, -2.3], north: [2.2, 0.2] };
export const SHELTER = { west: 'Calder High School', north: 'Ridge Road shelter at Valley East' };

const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3);

// Directed links in both directions for every segment of every road.
let NET = null;
function net() {
  if (NET) return NET;
  const nodes = new Map(), links = [];
  const node = p => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { k, p, out: [] }); return nodes.get(k); };
  for (const r of [...STREETS, ...MAIN]) {
    const c = CLASS[r.cls];
    for (let i = 1; i < r.pts.length; i++) for (const [a, b] of [[r.pts[i - 1], r.pts[i]], [r.pts[i], r.pts[i - 1]]]) {
      const A = node(a), B = node(b), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const L = { id: links.length, road: r.id, cls: r.cls, a: A, b: B, len, cap: c.cap / 3600, v: c.mph * 1.609 / 3600, store: Math.max(3, Math.floor(len * c.lanes / 0.0075)) };
      links.push(L); A.out.push(L);
    }
  }
  NET = { nodes, links };
  return NET;
}

function path(from, to) {
  const { nodes } = net();
  const S = nodes.get(key(from)), T = nodes.get(key(to));
  const D = new Map([[S, 0]]), prev = new Map(), open = [S];
  while (open.length) {
    open.sort((x, y) => D.get(x) - D.get(y));
    const n = open.shift();
    if (n === T) break;
    for (const L of n.out) {
      const d = D.get(n) + L.len / L.v;
      if (d < (D.get(L.b) ?? Infinity)) { D.set(L.b, d); prev.set(L.b, L); open.push(L.b); }
    }
  }
  const out = [];
  for (let n = T; n !== S; n = prev.get(n).a) out.unshift(prev.get(n));
  return out;
}

// Households along their streets, with a departure delay each (lognormal: median 11 min).
function households(seed = 712) {
  const r = rng(seed), out = [];
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  for (const s of STREETS) {
    const L = s.pts.slice(1).reduce((acc, p, i) => acc + Math.hypot(p[0] - s.pts[i][0], p[1] - s.pts[i][1]), 0);
    for (let h = 0; h < s.homes; h++) {
      const at = (h + 0.5) / s.homes * L * 0.95;
      const cars = r() < CARS_PER_HOME - 1 ? 2 : 1;
      const delay = Math.min(75, Math.exp(Math.log(11) + 0.6 * g())) * 60;
      for (let c = 0; c < cars; c++) out.push({ street: s, at, delay: delay + c * 40 + r() * 30 });
    }
  }
  return out;
}

// Run the evacuation. plan = 'west' (everyone by Pine Hollow Road) or 'split'.
// Returns real-time results plus car positions sampled every `sample` real seconds.
export function simulate(plan = 'split', { sample = 7.5, maxMin = 120 } = {}) {
  const t0 = performance.now();
  const { links } = net();
  const H = households();
  const cars = H.map((h, i) => {
    const dir = plan === 'west' ? 'west' : h.street.split;
    const start = h.street.pts[0];
    const p = path(start, SINKS[dir]);
    // Start part-way along the street, at the house.
    let skip = h.at, k = 0;
    while (k < p.length - 1 && skip > p[k].len) { skip -= p[k].len; k++; }
    return { i, dir, path: p, k, s: skip, t: h.delay, state: 0, safeAt: null, outAt: null };
  });
  const occ = new Int32Array(links.length), budget = new Float64Array(links.length), queue = links.map(() => []);
  const DT = 2, frames = [], counts = [];
  let gone = 0, safe = 0, maxQ = 0, maxQroad = '';
  const safeKey = { west: key(SAFE.west), north: key(SAFE.north) };
  for (let now = 0; now <= maxMin * 60; now += DT) {
    for (let l = 0; l < links.length; l++) budget[l] = Math.min(budget[l] + links[l].cap * DT, 2);
    for (const c of cars) {
      if (c.state === 3) continue;
      if (c.state === 0) { if (now >= c.t) { c.state = 1; occ[c.path[c.k].id]++; } else continue; }
      const L = c.path[c.k];
      if (c.state === 1) {
        c.s += L.v * DT * (1 - Math.min(0.7, occ[L.id] / L.store * 0.5)); // denser road, slower cars
        if (c.s >= L.len) { c.s = L.len; c.state = 2; queue[L.id].push(c); }
      }
    }
    // Discharge queues, respecting capacity and room on the next link (spillback).
    for (let l = 0; l < links.length; l++) {
      const q = queue[l];
      while (q.length && budget[l] >= 1) {
        const c = q[0], nextL = c.path[c.k + 1];
        if (nextL && occ[nextL.id] >= nextL.store) break;
        q.shift(); budget[l] -= 1; occ[l]--;
        if (!nextL) { c.state = 3; c.outAt = now; gone++; if (!c.safeAt) { c.safeAt = now; safe++; } continue; }
        c.k++; c.s = 0; c.state = 1; occ[nextL.id]++;
        if (!c.safeAt && key(nextL.a.p) === safeKey[c.dir]) { c.safeAt = now; safe++; }
      }
      if (q.length > maxQ) { maxQ = q.length; maxQroad = links[l].road; }
    }
    if (now % sample < DT) {
      const pos = new Float32Array(cars.length * 2).fill(NaN);
      cars.forEach((c, i) => {
        if (c.state === 0 || c.state === 3) return;
        const L = c.path[c.k];
        let s = c.s;
        if (c.state === 2) s = Math.max(0, L.len - queue[L.id].indexOf(c) * 0.0075);
        const u = L.len ? s / L.len : 0;
        // Keep the two directions of a road apart by a few metres.
        const nx = -(L.b.p[1] - L.a.p[1]) / (L.len || 1), ny = (L.b.p[0] - L.a.p[0]) / (L.len || 1);
        pos[i * 2] = L.a.p[0] + (L.b.p[0] - L.a.p[0]) * u + nx * 0.006;
        pos[i * 2 + 1] = L.a.p[1] + (L.b.p[1] - L.a.p[1]) * u + ny * 0.006;
      });
      frames.push(pos);
      counts.push({ min: now / 60, left: cars.filter(c => c.state > 0).length, safe });
    }
    if (gone === cars.length) break;
  }
  const safeT = cars.map(c => c.safeAt ?? Infinity).sort((a, b) => a - b);
  const clear = safeT[Math.floor(safeT.length * 0.98) - 1] / 60;
  return {
    plan, cars: cars.length, people: PEOPLE, frames, counts, sample, clearMin: clear, halfMin: safeT[Math.floor(safeT.length / 2)] / 60,
    maxQ, maxQroad, ms: performance.now() - t0, byDir: { west: cars.filter(c => c.dir === 'west').length, north: cars.filter(c => c.dir === 'north').length },
  };
}

// Cached per plan.
const cache = {};
export const evacRun = plan => cache[plan] || (cache[plan] = simulate(plan));

// Positions at a real-time offset (seconds) after the order.
export function carsAt(res, sec) {
  if (sec < 0) return null;
  const k = Math.min(res.frames.length - 1, Math.floor(sec / res.sample));
  return { pos: res.frames[k], c: res.counts[k] };
}
export const PINE_P = PINE;
export const ROADS_EVAC = [...STREETS, ...MAIN];
