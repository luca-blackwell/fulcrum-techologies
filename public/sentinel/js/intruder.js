// The person who tries to get into the power plant while everyone watches the
// fire. Their walk is scripted; what the system thinks of it is not. behavior()
// scores any walk along the fence from positions alone, with no face and no
// name, and the engine uses it to raise the alarm before the fence is reached.

import { FENCE } from './world.js';
import { distToPoly, dist, minutes } from './util.js';

export const DOOR = [-4.36, -1.8];
const OUTSIDE = [-4.47, -2.2];
// [time, x, y]: two points in the same place are a pause.
const WALK = [
  [120, ...OUTSIDE], [128, -4.30, -2.0], [130, -4.30, -2.0], [136, -4.52, -1.985], [137, -4.52, -1.985],
  [140.5, -4.40, -1.965], [141.5, -4.40, -1.93], [143, -4.40, -1.91], [148, ...DOOR],
];
export const CLIMB = 141.5, INSIDE = 143, AT_DOOR = 148, PHOTO = 149.5, GIVE_UP = 154;
const BACK = [[GIVE_UP, ...DOOR], [159, -4.40, -1.91], [160.5, -4.40, -1.93], [168, ...OUTSIDE]];
const along = (w, t) => {
  if (t < w[0][0] || t > w[w.length - 1][0]) return null;
  let k = 0; while (k < w.length - 2 && t > w[k + 1][0]) k++;
  const [a, ax, ay] = w[k], [b, bx, by] = w[k + 1], u = (t - a) / (b - a);
  return [ax + (bx - ax) * u, ay + (by - ay) * u];
};
// Where they are if nobody stops them. Null before they appear and once gone.
export const personAt = t => t <= GIVE_UP ? along(WALK, Math.min(t, AT_DOOR)) && (t > AT_DOOR ? DOOR.slice() : along(WALK, t)) : along(BACK, t);

// Two harmless walks to compare with.
export const WALKS = {
  person: { name: 'The person tonight', at: personAt, from: 120, to: 141 },
  dog: { name: 'Someone walking a dog', at: t => along([[120, -4.85, -2.02], [130, -4.42, -2.05], [131, -4.42, -2.05], [141, -3.98, -2.1]], t), from: 120, to: 141 },
  runner: { name: 'A runner on the path', at: t => along([[120, -4.95, -2.06], [130, -4.38, -2.04], [141, -3.75, -2.08]], t), from: 120, to: 141 },
};

const RING = [...FENCE, FENCE[0]];
export const ALARM = 60;
// How unusual a walk is, 0 to 100, from its positions so far.
export function behavior(at, from, t) {
  const STEP = 0.25, near = 0.12;
  let nearT = 0, still = 0, back = 0, head = null, closest = Infinity, run = 0;
  for (let s = from; s <= t + 1e-6; s += STEP) {
    const p = at(s), q = at(s - STEP); if (!p) continue;
    const d = distToPoly(p, RING); closest = Math.min(closest, d);
    if (d > near) { head = null; continue; }
    nearT += STEP;
    if (!q) continue;
    const L = dist(p, q);
    if (L < 0.0015) { still += STEP; continue; }
    const v = [(p[0] - q[0]) / L, (p[1] - q[1]) / L];
    if (head && head[0] * v[0] + head[1] * v[1] < -0.3) back++;
    head = v; run += L;
  }
  const why = [];
  const add = (text, n) => { if (n >= 1) why.push([text, Math.round(n)]); };
  add(`${minutes(nearT).toFixed(1)} min within ${near * 1000} m of the fence`, Math.min(25, minutes(nearT) * 8));
  add(`Stood still for ${minutes(still).toFixed(1)} min beside it`, Math.min(30, minutes(still) * 40));
  add(`Turned back ${back === 1 ? 'once' : back + ' times'}`, Math.min(30, back * 20));
  if (closest < 0.075) add(`Came within ${Math.round(closest * 1000)} m`, 10);
  if (why.length) add('After hours, nobody expected', 5);
  return { score: Math.min(100, why.reduce((s, w) => s + w[1], 0)), why, nearT, still, back, closest };
}
