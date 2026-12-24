// Fire forecast as an ensemble: the same fire run 100 times.
//
// Nobody knows tonight's wind and fuel exactly. Forecasters handle that by
// running the model many times, each with slightly different wind direction,
// wind speed and fuel dryness drawn from their measured spread, and then
// counting: "in how many of the 100 runs does the fire reach this house?"
// That count is the probability on the map.
//
// The 100 runs happen on a background thread (a Web Worker) so the map keeps
// moving while they compute. If workers are blocked, it runs in small chunks.

import { G, GH, SIZE } from './terrain.js';
import { WIND, IGNITION, MOISTURE } from './fire.js';
import { place } from './world.js';

export const RUNS = 100, HORIZON = 75; // minutes after ignition (the odds map: burned by 03:25)
export let ENS = null;

// Seeded random numbers so every visitor sees the same 100 runs.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// The 1st, 2nd ... 100th slice of a bell curve, in random order. Every kind of
// night is in the forecast exactly once, so 100 fires say what 600 random ones
// would (Latin hypercube sampling).
export function bell(n, r) {
  const v = Array.from({ length: n }, (_, k) => {
    const p = (k + 0.5) / n, q = Math.min(p, 1 - p), t = Math.sqrt(-2 * Math.log(q));       // Hastings' formula for the inverse
    return Math.sign(p - 0.5) * (t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3));
  });
  for (let k = n - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [v[k], v[j]] = [v[j], v[k]]; }
  return v;
}

export function members(n = RUNS, seed = 1043, base = WIND) {
  const r = rng(seed), turn = bell(n, r), speed = bell(n, r), dry = bell(n, r);
  return turn.map((_, k) => ({
    from: base.from + turn[k] * 14,                                      // how much the wind swings, degrees
    mph: Math.max(base.mph < 8 ? 1 : 6, base.mph + speed[k] * 4.5),     // gusty: 18 ± 4.5 mph
    dead: MOISTURE * Math.exp(dry[k] * 0.22),                            // brush moisture ± 22 %
  }));
}

// The part of the map around the town, kept for every fire: the evacuation is
// tested against each of them, car by car.
export const TOWN = (() => {
  const i0 = Math.floor((-4 / SIZE + 0.5) * G), i1 = Math.floor((4 / SIZE + 0.5) * G), j0 = Math.floor((0.5 - 3.6 / SIZE) * G), j1 = Math.floor((0.5 + 4.4 / SIZE) * G), w = i1 - i0, h = j1 - j0;
  return {
    w, h,
    cell(x, y) { const i = Math.floor((x / SIZE + 0.5) * G) - i0, j = Math.floor((0.5 - y / SIZE) * G) - j0; return i >= 0 && j >= 0 && i < w && j < h ? j * w + i : -1; },
    cut(arr) { const o = new Float32Array(w * h); for (let j = 0; j < h; j++) o.set(arr.subarray((j + j0) * G + i0, (j + j0) * G + i1), j * w); return o; },
  };
})();

// Accumulate one member's arrival map into the counts.
export function accumulate(acc, arr, m) {
  const { hits, sum, pine, town } = acc;
  for (let i = 0; i < arr.length; i++) if (arr[i] <= HORIZON) { hits[i]++; sum[i] += arr[i]; }
  pine.push({ ...m, min: pineArrival(arr) });
  town.push(TOWN.cut(arr));
  if (acc.places) acc.said.push(acc.places.map(k => arr[k]));   // when this fire reaches the places a drone will look at
}

const PINE = place('pine').p;
export function pineArrival(arr) {
  // First homes: the east edge of Pine Hollow, within 600 m of the centre.
  let best = 9999;
  const c = Math.floor((PINE[0] / 23.3 + 0.5) * G), rr = Math.floor((0.5 - PINE[1] / 23.3) * G), n = 7;
  for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
    if (di * di + dj * dj > n * n) continue;
    const v = arr[(rr + dj) * G + c + di];
    if (v < best) best = v;
  }
  return best;
}

export function summarize(acc, n, ms, how) {
  const prob = new Uint8Array(G * G);
  for (let i = 0; i < prob.length; i++) prob[i] = Math.round(acc.hits[i] / n * 255);
  const mins = acc.pine.map(p => p.min).sort((a, b) => a - b);
  const q = f => mins[Math.min(mins.length - 1, Math.floor(f * mins.length))];
  return { prob, n, ms, how, pine: acc.pine, town: acc.town, said: acc.said, p10: q(0.1), p50: q(0.5), p90: q(0.9), mins };
}

// How many runs reach the first homes before a given fire-minute.
export const reachBy = (ens, minute) => ens.mins.filter(v => v <= minute).length;

// `wind` is the AI's reading, not the broken mast's.
// `order` is the minute the town is told to leave: the evacuation programs are then tried against all the fires.
// `places` are cells on the edge a drone will look at later, so the forecast can be checked against them.
export function runEnsemble(onProgress, wind = WIND, order = 6, places = null) {
  if (ENS) return Promise.resolve(ENS);
  const ms = members(RUNS, 1043, wind);
  const t0 = performance.now();
  return new Promise(resolve => {
    const done = async (e, trials, waits) => {
      const evac = await import('./evac.js');
      const T = trials || evac.tryAll(e.town, order);
      evac.useTrials(T, waits || evac.waiting(T.findLast(t => t.kept).run, e.town, order));
      ENS = e; resolve(e);
    };
    let w = null;
    try { w = new Worker(new URL('./ensemble-worker.js', import.meta.url), { type: 'module' }); } catch { w = null; }
    const fallback = async () => {
      if (w) { try { w.terminate(); } catch {} w = null; }
      const { arrivalMap } = await import('./fire.js');
      const acc = { hits: new Uint16Array(G * G), sum: new Float32Array(G * G), pine: [], town: [], said: [], places };
      let k = 0;
      const chunk = () => {
        const end = Math.min(ms.length, k + 4);
        for (; k < end; k++) accumulate(acc, arrivalMap({ from: ms[k].from, mph: ms[k].mph }, IGNITION, ms[k].dead).arr, ms[k]);
        onProgress && onProgress(k, ms.length);
        if (k < ms.length) setTimeout(chunk, 0); else done(summarize(acc, ms.length, performance.now() - t0, 'main thread, in chunks'));
      };
      chunk();
    };
    if (!w) return fallback();
    let started = false;
    const timer = setTimeout(() => { if (!started) fallback(); }, 2500);
    w.onerror = () => { clearTimeout(timer); if (!started) fallback(); };
    w.onmessage = ev => {
      const d = ev.data;
      if (d.type === 'progress') { started = true; onProgress && onProgress(d.k, d.n); }
      if (d.type === 'done') {
        clearTimeout(timer); w.terminate();
        done(summarize({ hits: d.hits, sum: d.sum, pine: d.pine, town: d.town, said: d.said }, d.n, performance.now() - t0, 'background thread (Web Worker)'), d.trials, d.waits);
      }
    };
    w.postMessage({ gh: GH, members: ms, order, places });
  });
}
