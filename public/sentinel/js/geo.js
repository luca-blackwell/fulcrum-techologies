// From a pixel to a place on the map. One camera only gives a direction, but a
// very exact one. The satellite gives a place, but a rough one. Together they
// give the spot. The hills say how much of the smoke the camera can't see.

import { hAt } from './terrain.js';

const RAD = Math.PI / 180;
// Pixel -> compass direction and angle up, in degrees. `cam` looks at `az`, tilted by `pitch`.
export function direction(cam, px, py) {
  const f = cam.w / 2 / Math.tan(cam.fov / 2 * RAD);                 // the lens, measured in pixels
  const x = (px - cam.w / 2) / f, y = (cam.h / 2 - py) / f, p = cam.pitch * RAD;
  const up = y * Math.cos(p) + Math.sin(p), ahead = Math.cos(p) - y * Math.sin(p);   // undo the tilt
  return { az: cam.az + Math.atan2(x, ahead) / RAD, el: Math.atan2(up, Math.hypot(x, ahead)) / RAD };
}
// Two witnesses: the camera's line is exact across (turn), the satellite is equally rough
// both ways (spread, km). Each counts by one over its error squared.
export function pin(from, az, turn, sat, spread) {
  const u = [Math.sin(az * RAD), Math.cos(az * RAD)], n = [u[1], -u[0]], d = [sat[0] - from[0], sat[1] - from[1]];
  const along = d[0] * u[0] + d[1] * u[1], across = d[0] * n[0] + d[1] * n[1], s = along * turn * RAD;
  const a = 1 / s ** 2, b = 1 / spread ** 2, off = b * across / (a + b);
  return { p: [from[0] + u[0] * along + n[0] * off, from[1] + u[1] * along + n[1] * off], km: along, across: 1 / Math.sqrt(a + b), along: spread };
}
// The ground under the line, and the highest hill on the way: smoke must rise above it to be seen.
export function hidden(from, top, az, km) {
  const line = []; let hill = -90, at = 0;
  for (let k = 0; k <= 120; k++) {
    const d = km * k / 120, ground = hAt(from[0] + Math.sin(az * RAD) * d, from[1] + Math.cos(az * RAD) * d) - d * d / 17;   // the Earth curves away: 1 m at 4 km
    line.push({ d, ground });
    const el = Math.atan2(ground - top, d * 1000 || 1) / RAD;
    if (k > 3 && k < 117 && el > hill) { hill = el; at = d; }
  }
  return { line, hill, at, meters: Math.max(0, top + Math.tan(hill * RAD) * km * 1000 - line.at(-1).ground) };
}
