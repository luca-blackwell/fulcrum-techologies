// The forecast corrects itself. When the drone sends back the real edge of the
// fire, each of the 100 simulated fires gets a weight: the better it matches what
// was seen, the more it counts. This is a particle filter.

import { G, toCell } from './terrain.js';
import { perimeter } from './fire.js';

export const SEEN_AT = 12;                                            // minutes after the start

// The places on the edge the drone reports: cells that caught fire at that minute.
export function edgeCells(arr, minute = SEEN_AT) {
  const P = perimeter(arr, minute), n = 48;
  return Array.from({ length: n }, (_, i) => { const p = P[Math.floor(i * P.length / n)], [a, b] = toCell(...p); return b * G + a; });
}
// `said`: for each forecast, the minute it had the fire reach each of those places.
// `seen`: the minute it really did. Neighboring places repeat each other, so 48 of them count as 3.
export const USUAL = 1.5, APART = 3;                                  // the model's own error in minutes
export function weigh(said, seen) {
  const off = said.map(list => list.reduce((s, m, i) => s + Math.min(20, Math.abs(m - seen[i])) ** 2, 0) / list.length), best = Math.min(...off);
  const w = off.map(d => Math.exp(-APART * (d - best) / (2 * USUAL ** 2))), all = w.reduce((a, b) => a + b, 0);
  return w.map(v => v / all);
}
// The minute by which a share q of the weight has arrived.
export function quantile(minutes, w, q) {
  const o = [...minutes.keys()].sort((a, b) => minutes[a] - minutes[b]); let sum = 0;
  for (const k of o) { sum += w[k]; if (sum >= q) return minutes[k]; }
  return minutes[o.at(-1)];
}
// How many forecasts still really count.
export const alive = w => 1 / w.reduce((s, v) => s + v * v, 0);
