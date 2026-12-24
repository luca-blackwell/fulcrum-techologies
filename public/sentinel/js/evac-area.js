// The part of the map people have to leave: the town, and the ground the fire
// reaches first.
import { G, GH, cellX, cellY } from './terrain.js';
import { NONE } from './fire.js';
import { place } from './world.js';
import { dist } from './util.js';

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
  return cur;
}
