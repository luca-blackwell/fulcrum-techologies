// Finding a radio transmitter by timing (TDOA multilateration).
//
// Radio travels at the speed of light, about 300 m per microsecond. Three
// receivers with GPS-synchronised clocks stamp the moment each burst from the
// drone's controller arrives. The receiver closer to the controller hears it
// a few hundred nanoseconds earlier. Each time difference puts the controller
// somewhere on a hyperbola; where the hyperbolas meet is the controller.
//
// We solve it with Gauss-Newton least squares on the range differences, and
// the covariance (J'J)^-1 σ² gives the 95 % error ellipse.

import { noise } from './util.js';
import { ellipse } from './fusion.js';

export const C_KM_US = 0.299792458;  // km per microsecond
export const CLOCK_NS = 18;           // timing noise per receiver, 1 sigma (GPS-disciplined)

// Arrival times (µs, relative to the emission) with clock noise.
export function arrivals(rx, src, t, salt = 0) {
  return rx.map((r, i) => ({ id: r.id, p: r.p, us: Math.hypot(src[0] - r.p[0], src[1] - r.p[1]) / C_KM_US + noise(t, i * 7 + 31, salt) * CLOCK_NS / 1000 * 1.3 }));
}

// Gauss-Newton solve. Measurements: d_i = c (t_i - t_0) for i = 1..n-1.
export function solve(arr, guess) {
  const r0 = arr[0], n = arr.length;
  const d = arr.slice(1).map(a => (a.us - r0.us) * C_KM_US);
  let x = guess ? guess.slice() : [arr.reduce((s, a) => s + a.p[0], 0) / n, arr.reduce((s, a) => s + a.p[1], 0) / n];
  let it = 0, res = 0;
  for (; it < 30; it++) {
    let a = 0, b = 0, c = 0, g0 = 0, g1 = 0; res = 0;
    const R0 = Math.max(1e-6, Math.hypot(x[0] - r0.p[0], x[1] - r0.p[1]));
    for (let i = 1; i < n; i++) {
      const ri = arr[i].p, Ri = Math.max(1e-6, Math.hypot(x[0] - ri[0], x[1] - ri[1]));
      const f = Ri - R0 - d[i - 1];
      const jx = (x[0] - ri[0]) / Ri - (x[0] - r0.p[0]) / R0, jy = (x[1] - ri[1]) / Ri - (x[1] - r0.p[1]) / R0;
      a += jx * jx; b += jx * jy; c += jy * jy; g0 += jx * f; g1 += jy * f; res += f * f;
    }
    const det = a * c - b * b;
    if (Math.abs(det) < 1e-12) break;
    const dx = (c * g0 - b * g1) / det, dy = (a * g1 - b * g0) / det;
    x = [x[0] - dx, x[1] - dy];
    if (Math.hypot(dx, dy) < 1e-7) { it++; break; }
  }
  // Covariance from the Jacobian at the solution. Range-difference noise is sqrt(2) clock noise.
  const R0 = Math.hypot(x[0] - r0.p[0], x[1] - r0.p[1]);
  let a = 0, b = 0, c = 0;
  for (let i = 1; i < n; i++) {
    const ri = arr[i].p, Ri = Math.hypot(x[0] - ri[0], x[1] - ri[1]);
    const jx = (x[0] - ri[0]) / Ri - (x[0] - r0.p[0]) / R0, jy = (x[1] - ri[1]) / Ri - (x[1] - r0.p[1]) / R0;
    a += jx * jx; b += jx * jy; c += jy * jy;
  }
  const s2 = 2 * (CLOCK_NS / 1000 * C_KM_US) ** 2, det = a * c - b * b;
  const P = [c / det * s2, -b / det * s2, a / det * s2];
  const ell = ellipse(P[0], P[1], P[2]);
  return { p: x, iters: it, resid: Math.sqrt(res) * 1000, ell, err: Math.max(ell[0], 0.012), diffs: d.map((v, i) => ({ a: arr[i + 1].id, b: r0.id, ns: Math.round(v / C_KM_US * 1000) })) };
}

// The hyperbola branch |p - A| - |p - B| = d, as a polyline (for the map).
export function hyperbola(A, B, d, span = 2.2, steps = 48) {
  const cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2;
  const c = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2, a = d / 2;
  if (Math.abs(a) >= c) return [];
  const b = Math.sqrt(c * c - a * a), th = Math.atan2(B[1] - A[1], B[0] - A[0]);
  const ct = Math.cos(th), st = Math.sin(th), pts = [];
  const umax = Math.asinh(span / b);
  for (let k = 0; k <= steps; k++) {
    const u = -umax + (2 * umax * k) / steps;
    const lx = a * Math.cosh(u), ly = b * Math.sinh(u);
    pts.push([cx + lx * ct - ly * st, cy + lx * st + ly * ct]);
  }
  return pts;
}
