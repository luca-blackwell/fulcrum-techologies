// Terrain analysis that runs in the browser on the real elevation data.
//  - Coverage: line of sight from every camera to a person or vehicle on the
//    ground in each 91 m cell. Cells near the plant and port that no camera
//    can see are blind spots, and the largest one gets a suggested patrol point.
//  - Evacuation zone: homes the fire model reaches within 75 minutes, plus a
//    safety margin around Pine Hollow.

import { G, CELL, cellX, cellY, los, GH } from './terrain.js';
import { DEVICES, place } from './world.js';
import { dist } from './util.js';
import { NONE } from './fire.js';

const WATCH = [{ c: [-4.43, -1.61], r: 1.25, name: 'Plant' }, { c: [-8.6, 3.4], r: 1.0, name: 'Port' }];
const TARGET_AGL = 2;

export async function coverage(onProgress) {
  const t0 = performance.now();
  const cov = new Uint8Array(G * G); // number of sensors that see the cell
  const sensors = DEVICES.filter(d => d.kind === 'cam');
  let checks = 0;
  for (const s of sensors) {
    const range = Math.min(s.range, 9);
    const fov = s.ptz || s.kind === 'radar' ? 360 : 140;
    const [ci, cj] = [Math.floor((s.p[0] + G * CELL / 2) / CELL), Math.floor((G * CELL / 2 - s.p[1]) / CELL)];
    const n = Math.ceil(range / CELL);
    for (let dj = -n; dj <= n; dj++) {
      for (let di = -n; di <= n; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= G || j >= G) continue;
        const x = cellX(i), y = cellY(j);
        const d = Math.hypot(x - s.p[0], y - s.p[1]);
        if (d > range) continue;
        if (fov < 360) {
          const b = (Math.atan2(x - s.p[0], y - s.p[1]) * 180 / Math.PI + 360) % 360;
          let diff = Math.abs(b - s.look); if (diff > 180) diff = 360 - diff;
          if (diff > fov / 2) continue;
        }
        checks++;
        if (d < CELL || los(s.p[0], s.p[1], s.agl, x, y, TARGET_AGL, 0.09)) cov[j * G + i]++;
      }
      if (dj % 24 === 0) await new Promise(r => setTimeout(r));
    }
    onProgress && onProgress(s.id);
  }
  // Watched areas, gaps and a suggested patrol point
  const watch = new Uint8Array(G * G);
  const areas = WATCH.map(w => ({ ...w, cells: 0, seen: 0, gaps: [] }));
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const k = j * G + i, x = cellX(i), y = cellY(j);
    for (const a of areas) if (Math.hypot(x - a.c[0], y - a.c[1]) <= a.r) {
      watch[k] = 1; a.cells++;
      if (cov[k]) a.seen++; else a.gaps.push([x, y]);
    }
  }
  for (const a of areas) {
    a.pct = a.seen / a.cells;
    if (a.gaps.length) {
      // Largest cluster of gap cells by simple grid flood fill.
      const set = new Set(a.gaps.map(p => p.join()));
      let best = [];
      for (const p of a.gaps) {
        if (!set.has(p.join())) continue;
        const stack = [p], cl = [];
        set.delete(p.join());
        while (stack.length) {
          const q = stack.pop(); cl.push(q);
          for (const [dx, dy] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]]) {
            const kk = [+(q[0] + dx).toFixed(6), +(q[1] + dy).toFixed(6)];
            const key = a.gaps.find(g => Math.abs(g[0] - kk[0]) < 1e-4 && Math.abs(g[1] - kk[1]) < 1e-4);
            if (key && set.has(key.join())) { set.delete(key.join()); stack.push(key); }
          }
        }
        if (cl.length > best.length) best = cl;
      }
      a.patrol = [best.reduce((s, p) => s + p[0], 0) / best.length, best.reduce((s, p) => s + p[1], 0) / best.length];
      a.gapKm2 = a.gaps.length * CELL * CELL;
      a.biggest = best.length * CELL * CELL;
    }
  }
  return { cov, watch, areas, checks, ms: performance.now() - t0, sensors: sensors.length };
}

export function evacMask(arr) {
  const pine = place('pine').p;
  const m = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = cellX(i), y = cellY(j), d = dist([x, y], pine), k = j * G + i;
    if (GH[k] < 1.5) continue;
    if (d < 0.9 || (d < 2.2 && arr[k] !== NONE && arr[k] <= 75 && x < 3.6)) m[k] = 1;
  }
  // Two passes of dilation for a margin
  let cur = m;
  for (let pass = 0; pass < 2; pass++) {
    const nx = cur.slice();
    for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
      const k = j * G + i;
      if (!cur[k] && (cur[k + 1] || cur[k - 1] || cur[k + G] || cur[k - G])) nx[k] = 1;
    }
    cur = nx;
  }
  let cells = 0; for (const v of cur) cells += v;
  return { mask: cur, km2: cells * CELL * CELL };
}
