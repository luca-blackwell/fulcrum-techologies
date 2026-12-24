// Fire spread, the way US fire agencies model it.
//
// 1. Rothermel's equation (1972) gives the speed of the fire at one spot, from
//    the brush, how dry it is, the wind and the slope.
// 2. Wind and slope stretch the fire into an ellipse (Anderson, 1983), so it is
//    fast ahead, slow to the sides and slowest backwards.
// 3. A shortest-path search over 91 m cells finds the earliest moment the fire
//    can reach every spot (minimum travel time, Finney 2002).
//
// One map of arrival times gives every fire line, every ETA and every "what if".

import { G, GH, CELL, cellX, cellY, toCell } from './terrain.js';
import { Heap } from './util.js';
import { ROADS } from './world.js';

export const IGNITION = [4.75, -3.8];
export const IGNITE_T = 72;              // playback seconds
export const WIND = { from: 112, mph: 18, gust: 31 }; // offshore, from the ESE
export const MOISTURE = 0.04;            // water in the finest dead brush, by weight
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

// ---------- 1. Rothermel ----------
// Fuel model 4, chaparral (Anderson 1982): load (tons per acre), surface to
// volume ratio (per foot), and its water content. The units are Rothermel's own.
const TPA = 2000 / 43560, FT_MIN = 0.3048 / 1000; // to lb/ft2, and ft to km
export function brush(dead = MOISTURE) {
  return [
    { load: 5.01 * TPA, sv: 2000, water: dead }, { load: 4.01 * TPA, sv: 109, water: dead + 0.01 },
    { load: 2.0 * TPA, sv: 30, water: dead + 0.02 }, { load: 5.01 * TPA, sv: 1500, water: 0.7, live: true },
  ];
}
const DEPTH = 6, EXTINCT = 0.2, HEAT = 8000, WOOD = 32;
export function rothermel(dead = MOISTURE) {
  const F = brush(dead), sum = f => F.reduce((a, c) => a + f(c), 0);
  const area = c => c.sv * c.load / WOOD, total = live => sum(c => (!!c.live === live ? area(c) : 0));
  const all = total(true) + total(false), part = c => area(c) / total(!!c.live), share = live => total(live) / all;
  const mean = (live, f) => sum(c => (!!c.live === live ? part(c) * f(c) : 0));
  const sigma = share(false) * mean(false, c => c.sv) + share(true) * mean(true, c => c.sv);
  const bulk = sum(c => c.load) / DEPTH, beta = bulk / WOOD, ratio = beta / (3.348 * sigma ** -0.8189);
  // How fast it burns: reaction intensity.
  const top = sigma ** 1.5 / (495 + 0.0594 * sigma ** 1.5), A = 133 * sigma ** -0.7913;
  const gamma = top * ratio ** A * Math.exp(A * (1 - ratio));
  const damp = (m, x) => { const r = Math.min(1, m / x); return Math.max(0, 1 - 2.59 * r + 5.11 * r * r - 3.52 * r ** 3); };
  const fine = (live, k) => sum(c => (!!c.live === live ? c.load * Math.exp(k / c.sv) : 0));
  const W = fine(false, -138) / fine(true, -500);
  const wet = sum(c => (c.live ? 0 : c.water * c.load * Math.exp(-138 / c.sv))) / fine(false, -138);
  const liveOut = Math.max(EXTINCT, 2.9 * W * (1 - wet / EXTINCT) - 0.226);
  const minerals = 0.174 * 0.01 ** -0.19;
  const burn = live => mean(live, c => c.load * (1 - 0.0555)) * HEAT * damp(mean(live, c => c.water), live ? liveOut : EXTINCT) * minerals;
  const intensity = gamma * (burn(false) + burn(true));
  // How much of that heat reaches the next bush, and how much it takes to light it.
  const xi = Math.exp((0.792 + 0.681 * Math.sqrt(sigma)) * (beta + 0.1)) / (192 + 0.2595 * sigma);
  const light = c => Math.exp(-138 / c.sv) * (250 + 1116 * c.water);
  const sink = bulk * (share(false) * mean(false, light) + share(true) * mean(true, light));
  const C = 7.47 * Math.exp(-0.133 * sigma ** 0.55), B = 0.02526 * sigma ** 0.54, E = 0.715 * Math.exp(-3.59e-4 * sigma);
  const k = C * ratio ** -E;
  return {
    R0: intensity * xi / sink * FT_MIN,                 // km per minute, no wind, flat
    wind: mph => k * (mph * 88) ** B,                   // phi_w
    speedFor: phi => (phi / k) ** (1 / B) / 88,         // the wind that would push as hard
    slope: tan => 5.275 * beta ** -0.3 * tan * tan,     // phi_s
    intensity, xi, sink, sigma, beta,
  };
}
// Wind at flame height is about half of what a mast measures 20 ft up.
export const atFlame = mph => mph * 0.5;

// ---------- 2. The ellipse ----------
// How stretched the fire is, from the wind that pushes it (mph).
export function stretch(mph) {
  const u = mph * 0.44704, lw = Math.min(8, 0.936 * Math.exp(0.2566 * u) + 0.461 * Math.exp(-0.1548 * u) - 0.397);
  return Math.sqrt(Math.max(0, lw * lw - 1)) / lw;      // eccentricity
}

// Speed in one direction: `cos` is 1 straight ahead and -1 straight back.
export const speedToward = (ahead, ecc, cos) => ahead * (1 - ecc) / (1 - ecc * cos);

// ---------- 3. Minimum travel time ----------
// Every step a fire can take from one cell to another, in 32 directions.
const DIRS = (() => {
  const out = [], gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) if (gcd(Math.abs(x), Math.abs(y)) === 1) out.push([x, y]);
  return out.map(([x, y]) => ({ x, y, km: Math.hypot(x, y) * CELL, ux: x / Math.hypot(x, y), uy: y / Math.hypot(x, y) }));
})();

// Returns { arr: Float32Array minutes after ignition, ms }. Stops `until` minutes in.
export function arrivalMap(wind = WIND, ign = IGNITION, dead = MOISTURE, until = 600) {
  const t0 = performance.now();
  const F = fuel(), M = rothermel(dead);
  const arr = new Float32Array(G * G).fill(NONE);
  // Wind blows TOWARD (from + 180). Grid j grows southward, so flip y.
  const to = (wind.from + 180) * Math.PI / 180, push = M.wind(atFlame(wind.mph));
  const wx = Math.sin(to) * push, wy = -Math.cos(to) * push;
  // Speed ahead, its direction and the ellipse, worked out once for each cell.
  const head = new Float32Array(G * G).fill(-1), dx = new Float32Array(G * G), dy = new Float32Array(G * G), ecc = new Float32Array(G * G);
  const cell = k => {
    const i = k % G, j = (k / G) | 0, a = GH[j * G + Math.min(G - 1, i + 1)] - GH[j * G + Math.max(0, i - 1)], b = GH[Math.min(G - 1, j + 1) * G + i] - GH[Math.max(0, j - 1) * G + i];
    const gx = a / (CELL * 2000), gy = b / (CELL * 2000), tan = Math.min(0.9, Math.hypot(gx, gy)), up = tan ? M.slope(tan) / Math.hypot(gx, gy) : 0;
    // Wind and slope push together, as arrows.
    const px = wx + gx * up, py = wy + gy * up, phi = Math.hypot(px, py);
    head[k] = M.R0 * (1 + phi); dx[k] = phi ? px / phi : 0; dy[k] = phi ? py / phi : 0; ecc[k] = phi ? stretch(M.speedFor(phi)) : 0;
  };
  const heap = new Heap(), [si, sj] = toCell(ign[0], ign[1]);
  arr[sj * G + si] = 0; heap.push(0, sj * G + si);
  while (heap.size) {
    const k = heap.pop(), t = heap.lastKey;
    if (t > arr[k]) continue;
    if (t > until) break;
    if (head[k] < 0) cell(k);
    const i = k % G, j = (k / G) | 0;
    for (const d of DIRS) {
      const ni = i + d.x, nj = j + d.y;
      if (ni < 0 || nj < 0 || ni >= G || nj >= G) continue;
      const n = nj * G + ni, f = Math.min(F[k], F[n]);
      if (f <= 0) continue;
      const rate = f * speedToward(head[k], ecc[k], d.ux * dx[k] + d.uy * dy[k]);
      const nt = Math.fround(t + d.km / rate);   // same precision as arr, or the check above drops good cells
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
