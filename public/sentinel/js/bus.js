// One order for everything. Sensors are not equally fast: a radar answers in 60
// milliseconds, a radio antenna in 300. So messages arrive in the wrong order,
// and a tracker that believes the arrival order would see drones jump back.

import { rng } from './ensemble.js';

export const SENSORS = { radar: { delay: 0.06, rate: 10 }, camera: { delay: 0.18, rate: 15 }, radio: { delay: 0.3, rate: 2 } };
export const DIES = 10, PATIENCE = 0.5, SILENT = 1;   // the radio dies after 10 s; waits in seconds

// Twenty seconds of messages, in the order they arrive.
export function traffic(seed = 1) {
  const r = rng(seed), out = [];
  for (const [who, s] of Object.entries(SENSORS)) for (let k = 0; k < 20 * s.rate; k++) {
    const at = k / s.rate;                               // when the sensor measured
    if (who === 'radio' && at > DIES) break;
    out.push({ who, at, came: at + s.delay * (0.8 + 0.8 * r()) });
  }
  return out.sort((a, b) => a.came - b.came);
}

// Holds each message until every living sensor has passed that moment.
export function inOrder(messages) {
  const last = Object.fromEntries(Object.keys(SENSORS).map(k => [k, 0])), hold = [], out = [];
  let done = -1, late = 0;
  for (const m of messages) {
    const now = m.came;
    last[m.who] = Math.max(last[m.who], m.at);
    if (m.at < done) { late++; continue; }               // too late: count it, never hide it
    hold.push(m); hold.sort((a, b) => a.at - b.at);
    const alive = Object.values(last).filter(t => now - t < SILENT);
    const safe = Math.max(Math.min(...alive), now - PATIENCE);   // the watermark
    while (hold.length && hold[0].at <= safe) { done = hold[0].at; out.push({ ...hold.shift(), used: now }); }
  }
  return { out, late };
}
export const backwards = list => list.filter((m, i) => i && m.at < list[i - 1].at).length;
