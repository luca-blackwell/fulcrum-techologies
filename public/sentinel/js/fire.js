// Fire spread model. Instead of stepping a simulation, it computes when the
// fire would reach every 91 m cell (an "arrival time" map) with a shortest-path
// search, where each step costs distance / spread rate. Spread rate depends on
// fuel, slope (fire runs uphill) and wind. One map gives every isochrone, every
// ETA and every "what if" in a few milliseconds.

import { G, GH, CELL, cellX, cellY, toCell } from './terrain.js';
import { Heap } from './util.js';
import { ROADS } from './world.js';

export const IGNITION = [4.75, -4.05];
export const IGNITE_T = 72;              // playback seconds
export const WIND = { from: 112, mph: 18, gust: 31 }; // offshore, from the ESE
export const NONE = 9999;

let fuelMap = null;
function fuel() {
  if (fuelMap) return fuelMap;
  fuelMap = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const h = GH[j * G + i];
    // Water does not burn; the low coastal plain is irrigated farmland and town.
    fuelMap[j * G + i] = h < 1.5 ? 0 : h < 40 ? 0.35 : 1;
  }
  // Paved roads slow the fire down a little (they don't stop it in this wind).
  for (const r of ROADS) for (let k = 1; k < r.pts.length; k++) {
    const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (CELL / 2));
    for (let s = 0; s <= n; s++) {
      const [i, j] = toCell(ax + (bx - ax) * s / n, ay + (by - ay) * s / n);
      if (i >= 0 && j >= 0 && i < G && j < G) fuelMap[j * G + i] *= 0.7;
    }
  }
  return fuelMap;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]];

// Returns { arr: Float32Array minutes after ignition, ms }.
export function arrivalMap(wind = WIND, ign = IGNITION, R0 = 1.4) {
  const t0 = performance.now();
  const F = fuel();
  const arr = new Float32Array(G * G).fill(NONE);
  // Wind blows TOWARD (from + 180). Grid j grows southward, so flip y.
  const to = (wind.from + 180) * Math.PI / 180;
  const wx = Math.sin(to), wy = -Math.cos(to);
  const U = wind.mph;
  const heap = new Heap();
  const [si, sj] = toCell(ign[0], ign[1]);
  arr[sj * G + si] = 0;
  heap.push(0, sj * G + si);
  const r0 = R0 / 60; // km per minute
  while (heap.size) {
    const idx = heap.pop();
    const t = heap.lastKey;
    if (t > arr[idx]) continue;
    if (t > 600) break;
    const i = idx % G, j = (idx / G) | 0;
    for (const [dx, dy] of DIRS) {
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni >= G || nj >= G) continue;
      const n = nj * G + ni;
      const f = Math.min(F[idx], F[n]);
      if (f <= 0) continue;
      const len = Math.hypot(dx, dy);
      const km = len * CELL;
      const slope = (GH[n] - GH[idx]) / (km * 1000);
      const cos = (dx * wx + dy * wy) / len;
      const rate = r0 * f * Math.exp(2.4 * Math.max(-0.5, Math.min(0.9, slope))) * Math.exp(0.075 * U * cos);
      const nt = t + km / rate;
      if (nt < arr[n]) { arr[n] = nt; heap.push(nt, n); }
    }
  }
  return { arr, ms: performance.now() - t0 };
}

export function arrivalAt(arr, x, y) {
  const [i, j] = toCell(x, y);
  if (i < 0 || j < 0 || i >= G || j >= G) return NONE;
  return arr[j * G + i];
}
// Earliest arrival anywhere within r km of a point.
export function arrivalNear(arr, x, y, r) {
  const [ci, cj] = toCell(x, y);
  const n = Math.ceil(r / CELL);
  let m = NONE;
  for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
    if (di * di + dj * dj > n * n) continue;
    const i = ci + di, j = cj + dj;
    if (i < 0 || j < 0 || i >= G || j >= G) continue;
    m = Math.min(m, arr[j * G + i]);
  }
  return m;
}
export function arrivalAlong(arr, pts, r = 0.15) {
  let m = NONE, at = null;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1);
    for (let s = 0; s <= n; s++) {
      const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n;
      const v = arrivalNear(arr, x, y, r);
      if (v < m) { m = v; at = [x, y]; }
    }
  }
  return { min: m, at };
}
// Area burned (km²) and perimeter length (km) at a given minute.
export function burnStats(arr, minute) {
  let cells = 0, edge = 0;
  for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
    const k = j * G + i;
    if (arr[k] > minute) continue;
    cells++;
    if (arr[k + 1] > minute || arr[k - 1] > minute || arr[k + G] > minute || arr[k - G] > minute) edge++;
  }
  return { km2: cells * CELL * CELL, perimKm: edge * CELL, cells };
}
// Points on the fire edge, ordered by angle around the ignition (for drones).
export function perimeter(arr, minute) {
  const pts = [];
  for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
    const k = j * G + i;
    if (arr[k] > minute) continue;
    if (arr[k + 1] > minute || arr[k - 1] > minute || arr[k + G] > minute || arr[k - G] > minute) pts.push([cellX(i), cellY(j)]);
  }
  if (!pts.length) return [];
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  pts.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  return pts;
}
