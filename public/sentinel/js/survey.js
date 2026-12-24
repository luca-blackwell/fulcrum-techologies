// The flight that maps the edge of the fire. Two ways are compared: sweeping the
// whole area in lines, or flying along the edge the forecast expects.

export const CAM = { lens: 13.5e-3, wide: 7.68e-3, pixels: 640 };    // heat camera: 13.5 mm lens, 640 pixels
export const FLY = { up: 120, air: 22, battery: 60 * 60, keep: 0.25 };   // meters, m/s, seconds, share kept for the way home
export const footprint = up => up * CAM.wide / CAM.lens;             // how much ground one picture covers, meters

// Seconds for a leg. To hold its line the drone points into the wind, and that costs speed.
export function legTime(a, b, wind) {
  const dx = (b[0] - a[0]) * 1000, dy = (b[1] - a[1]) * 1000, L = Math.hypot(dx, dy) || 1e-9;
  const along = (dx * wind[0] + dy * wind[1]) / L, across = (dx * wind[1] - dy * wind[0]) / L;
  return L / (along + Math.sqrt(FLY.air ** 2 - across ** 2));
}
export const flightTime = (path, wind, turn = 0) => path.slice(1).reduce((s, p, i) => s + legTime(path[i], p, wind) + turn, 0);

// The edge comes as loose points. Walk from each one to the closest one left, and they form a line.
export function outline(points) {
  const left = points.slice(1), out = [points[0]];
  while (left.length) {
    const [x, y] = out.at(-1); let at = 0, near = Infinity;
    left.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < near) { near = d; at = i; } });
    if (near > 0.06) break;                                           // 250 m: only strays are left
    out.push(left.splice(at, 1)[0]);
  }
  return out;
}
// Back and forth in lines, `angle` radians, with two thirds of overlap.
export function sweep(edge, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), P = edge.map(([x, y]) => [x * c + y * s, y * c - x * s]);
  const ys = P.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), gap = footprint(FLY.up) / 3 / 1000, out = [];
  for (let y = lo + gap / 2, k = 0; y < hi; y += gap, k++) {
    const xs = P.flatMap((a, i) => { const b = P[(i + 1) % P.length]; return (a[1] - y) * (b[1] - y) < 0 ? [a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])] : []; });
    if (xs.length < 2) continue;
    const ends = [Math.min(...xs), Math.max(...xs)]; if (k % 2) ends.reverse();
    for (const x of ends) out.push([x * c - y * s, x * s + y * c]);
  }
  return out;
}
// Along the edge, one tour, starting at the side closest to home.
export function around(edge, home) {
  const near = edge.map((p, i) => [Math.hypot(p[0] - home[0], p[1] - home[1]), i]).sort((a, b) => a[0] - b[0])[0][1];
  const loop = [...edge.slice(near), ...edge.slice(0, near)]; return [...loop, loop[0]];
}
// The tour as a mission file that the open autopilots PX4 and ArduPilot can read.
export function mission(path, toLatLon) {
  const item = (command, params) => ({ type: 'SimpleItem', command, frame: 3, autoContinue: true, params });
  const go = p => [0, 0, 0, null, ...toLatLon(p), FLY.up];
  return { fileType: 'Plan', version: 1, groundStation: 'QGroundControl', mission: { version: 2, vehicleType: 1, firmwareType: 12, cruiseSpeed: FLY.air,
    items: [item(22, go(path[0])), ...path.map(p => item(16, go(p))), item(20, [0, 0, 0, 0, 0, 0, 0])] } };   // take off, fly there, return
}
