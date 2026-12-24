// Evacuation, simulated car by car, with the plan as a program.
//
// Pine Hollow has 712 homes, one way out to the west, and a narrow ridge road
// to the north. Each household leaves when it is ready (some in 5 minutes, some
// in 30) or a few minutes after a deputy knocks. Every road passes only so many
// cars an hour and has room for so many. When more arrive a queue builds, and a
// full road backs up into the streets behind it: a point-queue traffic model
// with spillback, the kind used in evacuation studies.
//
// Who gets a knock first and which road each car takes is decided by a small
// program. An AI (Claude) wrote eight of them. Each one runs here, in full,
// against the 100 forecast fires, and the best is the one the map plays.

import { place } from './world.js';
import { rng, TOWN } from './ensemble.js';

const PINE = place('pine').p;
export const HOMES = 712, CARS_PER_HOME = 1.27, PEOPLE = place('pine').pop;

// Roads: polylines with class. Junction points are shared vertices.
const CLASS = {
  local: { cap: 500, mph: 25, lanes: 1, name: 'Neighborhood street' },
  arterial: { cap: 1200, mph: 45, lanes: 1, name: 'Pine Hollow Road' }, // vehicles an hour in one lane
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
const SINKS = { west: [-3.7, -2.6], north: [1.0, 3.3] };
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

// Households along their streets. The time to get ready is lognormal: half leave within 11 minutes.
function households(seed = 712) {
  const r = rng(seed), out = [];
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let home = -1;
  for (const s of STREETS) {
    const L = s.pts.slice(1).reduce((acc, p, i) => acc + Math.hypot(p[0] - s.pts[i][0], p[1] - s.pts[i][1]), 0);
    for (let h = 0; h < s.homes; h++) {
      const at = (h + 0.5) / s.homes * L * 0.95, cars = r() < CARS_PER_HOME - 1 ? 2 : 1, ready = Math.min(75, Math.exp(Math.log(11) + 0.6 * g())) * 60;
      home++;
      for (let c = 0; c < cars; c++) out.push({ street: s, at, home, ready: ready + c * 40 + r() * 30 });
    }
  }
  return out;
}

// ---------- the programs ----------
// knock(home, now): the home with the highest answer gets the next deputy.
// leave(car, roads, now): 'west', 'north', or a number of minutes to wait.
// `fire` is how many minutes the home has in the worst 10 of the 100 fires.
export const eta = road => road.drive + road.cars / road.perMin;     // minutes to get out, with the cars already on it
const quickest = roads => (eta(roads.west) < eta(roads.north) ? 'west' : 'north');
const NEAR = { L1: 'north', L2: 'west', L3: 'west', L4: 'west', L5: 'north', L6: 'north' };
export const PROGRAMS = [
  { name: 'One fixed road for each street', knock: (home, now) => -home.n, leave: (car, roads) => NEAR[car.street] },
  { name: 'Knock where the fire comes first', knock: (home, now) => -home.fire, leave: (car, roads) => NEAR[car.street] },
  { name: 'Send everyone west', knock: (home, now) => -home.fire, leave: () => 'west' },
  { name: 'Each car takes the quicker road', knock: (home, now) => -home.fire, leave: (car, roads) => quickest(roads) },
  { name: 'Open a second lane west', lane: 20, knock: (home, now) => -home.fire, leave: (car, roads) => quickest(roads) },
  { name: 'North only if 5 minutes faster', lane: 20, knock: (home, now) => -home.fire, leave: (car, roads) => (eta(roads.north) + 5 < eta(roads.west) ? 'north' : 'west') },
  { name: 'Western homes wait their turn', lane: 20, knock: (home, now) => -home.fire, leave: (car, roads) => (car.x < 1.7 && roads.west.cars > 40 && car.fire > 30 ? 1 : quickest(roads)) },
  { name: 'Homes with two cars first', lane: 20, knock: (home, now) => 4 * home.cars.length - home.fire, leave: (car, roads) => quickest(roads) },
];
const DEPUTIES = 4, KNOCK = 45, PACK = 180;     // deputies, seconds at each door, seconds to get in the car after it

// ---------- the simulation ----------
const PATHS = {};
const pathsOf = s => PATHS[s.id] || (PATHS[s.id] = { west: path(s.pts[0], SINKS.west), north: path(s.pts[0], SINKS.north) });
const minutesOf = p => p.reduce((a, L) => a + L.len / L.v, 0) / 60;
const on = (L, s) => { const u = L.len ? s / L.len : 0; return [L.a.p[0] + (L.b.p[0] - L.a.p[0]) * u, L.a.p[1] + (L.b.p[1] - L.a.p[1]) * u]; };
const skipTo = (p, s) => { let k = 0; while (k < p.length - 1 && s > p[k].len) { s -= p[k].len; k++; } return [k, s]; };

// Runs the evacuation with one program. `fireAt(x, y)` is the forecast in minutes
// from the order. Returns where every car is, `sample` seconds apart.
export function simulate(prog, fireAt, { sample = 7.5, maxMin = 120, seed = 712 } = {}) {
  const { links } = net();
  const cars = households(seed).map((h, i) => {
    const [k, s] = skipTo(pathsOf(h.street).west, h.at), p = on(pathsOf(h.street).west[k], s);
    return { i, home: h.home, street: h.street, at: h.at, p0: p, fire: fireAt(...p), t: h.ready, state: 0, dir: null, path: null, k: 0, s: 0, outAt: null };
  });
  const homes = []; for (const c of cars) (homes[c.home] ??= { n: c.home, x: c.p0[0], y: c.p0[1], fire: c.fire, cars: [] }).cars.push(c);
  const occ = new Int32Array(links.length), budget = new Float64Array(links.length), queue = links.map(() => []), busy = Array(DEPUTIES).fill(0);
  const DT = 2, frames = [], counts = []; let gone = 0;
  for (let now = 0; now <= maxMin * 60; now += DT) {
    const min = now / 60, two = prog.lane != null && min >= prog.lane, wide = L => (two && L.road === 'PHW' ? 1.65 : 1);
    // 1. Deputies go to the next door the program asks for.
    for (let d = 0; d < DEPUTIES; d++) if (now >= busy[d]) {
      let best = null, top = -Infinity;
      for (const h of homes) if (!h.done && h.cars.some(c => c.state === 0)) { const v = prog.knock({ ...h, fire: h.fire - min }, min); if (v > top) { top = v; best = h; } }
      if (best) { best.done = true; busy[d] = now + KNOCK; for (const c of best.cars) if (!c.state) c.t = Math.min(c.t, now + KNOCK + PACK + (c.i % 7) * 15); }
    }
    // 2. Cars that are ready ask the program which way to go.
    let roads = null;
    for (const c of cars) if (c.state === 0 && now >= c.t) {
      roads ??= { west: { perMin: (two ? 1980 : 1200) / 60, cars: cars.filter(q => q.dir === 'west' && q.state < 3).length }, north: { perMin: 800 / 60, cars: cars.filter(q => q.dir === 'north' && q.state < 3).length } };
      for (const d of ['west', 'north']) roads[d].drive = minutesOf(pathsOf(c.street)[d]);
      const a = prog.leave({ street: c.street.id, x: c.p0[0], y: c.p0[1], fire: c.fire - min }, roads, min);
      if (typeof a === 'number') { c.t = now + Math.max(0.5, a) * 60; continue; }
      c.dir = a; c.path = pathsOf(c.street)[a]; [c.k, c.s] = skipTo(c.path, c.at); c.state = 1; occ[c.path[c.k].id]++; roads[a].cars++;
    }
    // 3. Cars drive. A denser road is a slower one.
    for (const c of cars) if (c.state === 1) {
      const L = c.path[c.k]; c.s += L.v * DT * (1 - Math.min(0.7, occ[L.id] / L.store * 0.5));
      if (c.s >= L.len) { c.s = L.len; c.state = 2; queue[L.id].push(c); }
    }
    // 4. Junctions let cars through, if the next road has room.
    for (let l = 0; l < links.length; l++) {
      const q = queue[l]; budget[l] = Math.min(budget[l] + links[l].cap * DT * wide(links[l]), 2);
      while (q.length && budget[l] >= 1) {
        const c = q[0], next = c.path[c.k + 1];
        if (next && occ[next.id] >= next.store) break;
        q.shift(); budget[l] -= 1; occ[l]--;
        if (!next) { c.state = 3; c.outAt = now; gone++; continue; }
        c.k++; c.s = 0; c.state = 1; occ[next.id]++;
      }
    }
    if (now % sample < DT) {
      for (const q of queue) q.forEach((c, i) => { c.place = i; });
      const pos = new Float32Array(cars.length * 2).fill(NaN);
      cars.forEach((c, i) => {
        if (c.state === 3) return;
        if (!c.state) { pos[i * 2] = c.p0[0]; pos[i * 2 + 1] = c.p0[1]; return; }
        const L = c.path[c.k], [x, y] = on(L, c.state === 2 ? Math.max(0, L.len - c.place * 0.0075) : c.s);
        pos[i * 2] = x - (L.b.p[1] - L.a.p[1]) / (L.len || 1) * 0.006; pos[i * 2 + 1] = y + (L.b.p[0] - L.a.p[0]) / (L.len || 1) * 0.006; // keep right
      });
      frames.push(pos); counts.push({ min, home: cars.filter(c => !c.state).length, out: gone });
    }
    if (gone === cars.length) break;
  }
  return { cars: cars.length, frames, counts, sample, clearMin: Math.max(...cars.map(c => c.outAt ?? Infinity)) / 60, west: cars.filter(c => c.dir === 'west').length };
}

// How many people the fire reaches, at home or on the road, averaged over all fires.
export function caught(run, orderMin, fires) {
  const cell = run.frames.filter((_, i) => i % 4 === 0).map(f => { const o = new Int32Array(run.cars); for (let i = 0; i < run.cars; i++) o[i] = TOWN.cell(f[i * 2], f[i * 2 + 1]); return o; });
  let cars = 0;
  for (const fire of fires) for (let i = 0; i < run.cars; i++) for (let k = 0; k < cell.length; k++) {
    const c = cell[k][i];
    if (c >= 0 && fire[c] <= orderMin + k * run.sample * 4 / 60) { cars++; break; }
  }
  return cars / fires.length / run.cars * PEOPLE;
}

// The forecast the programs get: when the fire reaches a place in the worst 10 of 100 runs.
export function warning(fires, orderMin) {
  const early = new Float32Array(TOWN.w * TOWN.h);
  for (let c = 0; c < early.length; c++) early[c] = fires.map(f => f[c]).sort((a, b) => a - b)[Math.floor(fires.length * 0.1)] - orderMin;
  return (x, y) => { const c = TOWN.cell(x, y); return c < 0 ? 999 : early[c]; };
}

// What waiting costs: the same plan, ordered later. Minutes after the fire started -> people reached.
export function waiting(run, fires, orderMin, steps = 7) {
  return Array.from({ length: steps }, (_, k) => ({ min: orderMin + k * 5, people: caught(run, orderMin + k * 5, fires) }));
}
// The rule: leave now, unless waiting for the next look would put no more people in danger than the drive itself.
export const DRIVE = 2;                                              // our estimate: people hurt when a town leaves at night
export const leaveNow = (waits, k = 0) => waits[k + 1].people - waits[k].people > DRIVE;

// Runs every program against every fire. A version is kept only if it is at least as good as the best so far.
export let TRIALS = [], WINNER = null, WAITS = [];
export function tryAll(fires, orderMin) {
  const look = warning(fires, orderMin), out = [];
  let best = Infinity;
  for (const [n, prog] of PROGRAMS.entries()) {
    const run = simulate(prog, look), people = caught(run, orderMin, fires), kept = people <= best + 0.005;
    if (kept) best = people;
    out.push({ n, people, kept, run });
  }
  return out;
}
// The winner drives the cars on the map.
export function useTrials(list, waits) { WAITS = waits; TRIALS = list.map(t => ({ ...t, prog: PROGRAMS[t.n] })); WINNER = TRIALS.findLast(t => t.kept); }

// Positions at a real-time offset (seconds) after the order.
export function carsAt(res, sec) {
  if (sec < 0) return null;
  const k = Math.min(res.frames.length - 1, Math.floor(sec / res.sample));
  return { pos: res.frames[k], c: res.counts[k] };
}
export const PINE_P = PINE;
export const ROADS_EVAC = [...STREETS, ...MAIN];
