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

import { G, GH } from './terrain.js';
import { WIND, IGNITION, MOISTURE } from './fire.js';
import { place } from './world.js';

export const RUNS = 100, HORIZON = 75; // minutes after ignition (the odds map: burned by 03:25)
export let ENS = null;

// Seeded random numbers so every visitor sees the same 100 runs.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export function members(n = RUNS, seed = 1043, base = WIND) {
  const r = rng(seed), out = [];
  for (let k = 0; k < n; k++) out.push({
    from: base.from + gauss(r) * 14,                 // WX-2 vane spread, degrees
    mph: Math.max(base.mph < 8 ? 1 : 6, base.mph + gauss(r) * 4.5),     // gusty: 18 ± 4.5 mph
    dead: MOISTURE * Math.exp(gauss(r) * 0.22),      // brush moisture ± 22 %
  });
  return out;
}

// Accumulate one member's arrival map into the counts.
export function accumulate(acc, arr, m) {
  const { hits, sum, pine } = acc;
  for (let i = 0; i < arr.length; i++) if (arr[i] <= HORIZON) { hits[i]++; sum[i] += arr[i]; }
  pine.push({ ...m, min: pineArrival(arr) });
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
  return { prob, n, ms, how, pine: acc.pine, p10: q(0.1), p50: q(0.5), p90: q(0.9), mins };
}

// How many runs reach the first homes before a given fire-minute.
export const reachBy = (ens, minute) => ens.mins.filter(v => v <= minute).length;

export function runEnsemble(onProgress) {
  if (ENS) return Promise.resolve(ENS);
  const ms = members();
  const t0 = performance.now();
  return new Promise(resolve => {
    const done = e => { ENS = e; resolve(e); };
    let w = null;
    try { w = new Worker(new URL('./ensemble-worker.js', import.meta.url), { type: 'module' }); } catch { w = null; }
    const fallback = async () => {
      if (w) { try { w.terminate(); } catch {} w = null; }
      const { arrivalMap } = await import('./fire.js');
      const acc = { hits: new Uint16Array(G * G), sum: new Float32Array(G * G), pine: [] };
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
        done(summarize({ hits: d.hits, sum: d.sum, pine: d.pine }, d.n, performance.now() - t0, 'background thread (Web Worker)'));
      }
    };
    w.postMessage({ gh: GH, members: ms });
  });
}
