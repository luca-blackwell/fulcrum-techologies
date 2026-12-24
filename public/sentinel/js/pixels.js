// From a heat picture to a fire, the way NOAA and NASA do it at night with
// 375 m pixels: compare each pixel with its neighbors, never with a fixed line.
// Then two colors of light give the two unknowns: how hot, and how big.

import { glow } from './physics.js';
import { rng } from './ensemble.js';

export const HOT = 3.74, WARM = 11.45, SIDE = 48, PIXEL = 375;
const C2 = 14387.769, top = um => glow(um, 1e9) * C2 / um / 1e9;       // from brightness back to kelvin
export const kelvin = (um, light) => C2 / um / Math.log(1 + top(um) / light);
const mixed = (um, share, fire, ground) => share * glow(um, fire) + (1 - share) * glow(um, ground);

// A night picture: hills that are cooler up high, a bank of cloud, and fires.
export const FIRES = [{ x: 30, y: 14, m2: 900 }, { x: 12, y: 27, m2: 25 }, { x: 37, y: 36, m2: 2 }];
export function night(seed = 2) {
  const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const A = new Float32Array(SIDE * SIDE), B = new Float32Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const k = y * SIDE + x, cloud = y + 3 * Math.sin(x / 5) < 6, ground = (cloud ? 259 : 284 + 4 * Math.sin(y / 9) * Math.cos(x / 11)) + g() * 0.6;
    const f = FIRES.find(q => q.x === x && q.y === y), share = f ? f.m2 / PIXEL ** 2 : 0;
    A[k] = kelvin(HOT, mixed(HOT, share, 1000, ground)) + g() * 0.4; B[k] = kelvin(WARM, mixed(WARM, share, 1000, ground)) + g() * 0.3;   // each sensor adds its own noise
  }
  return { A, B };
}

// The night test. `gap` is how much warmer a pixel looks at 3.74 than at 11.45.
export function fireTest(A, B, x, y) {
  const k = y * SIDE + x, gap = i => A[i] - B[i];
  if (A[k] > 320) return { fire: true };                               // hot enough on its own
  if (A[k] < 295 || gap(k) < 10) return { fire: false };
  for (let w = 10; w <= 35; w++) {                                     // a window of 21 pixels, up to 71
    const near = [];
    for (let j = Math.max(0, y - w); j <= Math.min(SIDE - 1, y + w); j++) for (let i = Math.max(0, x - w); i <= Math.min(SIDE - 1, x + w); i++) {
      const q = j * SIDE + i, cloud = B[q] < 265 && A[q] < 295, hot = A[q] > 300 && gap(q) > 10;
      if (!cloud && !hot) near.push(q);
    }
    if (near.length < 10 || near.length < 0.25 * (2 * w + 1) ** 2) continue;
    const mean = f => near.reduce((s, q) => s + f(q), 0) / near.length, m = mean(gap), a = mean(q => A[q]);
    const spread = mean(q => Math.abs(gap(q) - m)), spreadA = mean(q => Math.abs(A[q] - a));
    return { m, spread, gap: gap(k), fire: gap(k) > m + 3 * spread && gap(k) > m + 9 && A[k] > a + 3 * spreadA };
  }
  return { fire: false, unknown: true };                               // too much cloud: say so
}

// The ground under a fire: the average of the 24 pixels around it.
export function groundAt(B, x, y) {
  let sum = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i || j) sum += B[(y + j) * SIDE + x + i];
  return sum / 24;
}
// Two colors, two unknowns: how hot the fire is and what share of the pixel burns (Dozier, 1981).
export function sizeUp(hot, warm, ground) {
  const share = (um, T, kel) => (glow(um, kel) - glow(um, ground)) / (glow(um, T) - glow(um, ground));
  let lo = 400, hi = 2000;
  for (let i = 0; i < 40; i++) { const T = (lo + hi) / 2; if (share(HOT, T, hot) > share(WARM, T, warm)) lo = T; else hi = T; }
  return { kelvin: lo, m2: share(HOT, lo, hot) * PIXEL ** 2 };
}
