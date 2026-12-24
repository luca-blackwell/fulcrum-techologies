// Distance, speed and direction from one burst of radar. 128 sweeps are laid
// under each other. A Fourier transform along each sweep gives the distance, a
// second one from sweep to sweep gives the speed, and the small delay between
// eight antennas gives the direction.

import { LIGHT } from './physics.js';
import { rng } from './ensemble.js';

export const D = { ghz: 9.4, width: 20e6, time: 100e-6, samples: 1024, sweeps: 128, antennas: 8 };
export const WAVE = LIGHT / (D.ghz * 1e9), CELL_M = LIGHT / (2 * D.width), CELL_V = WAVE / (2 * D.sweeps * D.time);
const N = D.samples, M = D.sweeps, R = N / 2;

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const c = Math.cos(-2 * Math.PI / len), s = Math.sin(-2 * Math.PI / len);
    for (let i = 0; i < n; i += len) for (let k = 0, x = 1, y = 0; k < len / 2; k++) {
      const p = i + k, q = p + len / 2, a = re[q] * x - im[q] * y, b = re[q] * y + im[q] * x;
      re[q] = re[p] - a; im[q] = im[p] - b; re[p] += a; im[p] += b;
      [x, y] = [x * c - y * s, x * s + y * c];
    }
  }
}
const hann = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));

// What one antenna records. things: { meters, speed, side, loud }, speed in m/s
// toward the radar is negative, side is the direction in radians.
export function burst(things, antenna = 0, seed = 3) {
  const r = rng(seed + antenna * 97), re = new Float64Array(N * M), im = new Float64Array(N * M), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  for (let k = 0; k < re.length; k++) { re[k] = g(); im[k] = g(); }
  for (const o of things) for (let m = 0; m < M; m++) {
    const start = 2 * Math.PI * (2 * o.speed * m * D.time / WAVE + antenna * 0.5 * Math.sin(o.side)), step = 2 * Math.PI * o.meters / CELL_M / N;
    let x = o.loud * Math.cos(start), y = o.loud * Math.sin(start); const c = Math.cos(step), s = Math.sin(step);
    for (let n = 0; n < N; n++) { re[m * N + n] += x; im[m * N + n] += y; [x, y] = [x * c - y * s, x * s + y * c]; }
  }
  return { re, im };
}

// Two Fourier transforms: along each sweep, then from sweep to sweep.
export function distanceSpeed({ re, im }) {
  const a = hann(N), b = hann(M), X = new Float64Array(R * M), Y = new Float64Array(R * M);
  for (let m = 0; m < M; m++) {
    const x = re.slice(m * N, (m + 1) * N).map((v, n) => v * a[n] * b[m]), y = im.slice(m * N, (m + 1) * N).map((v, n) => v * a[n] * b[m]);
    fft(x, y); for (let r = 0; r < R; r++) { X[r * M + m] = x[r]; Y[r * M + m] = y[r]; }
  }
  for (let r = 0; r < R; r++) fft(X.subarray(r * M, (r + 1) * M), Y.subarray(r * M, (r + 1) * M));
  return { X, Y, P: X.map((v, k) => v * v + Y[k] * Y[k]) };
}

// CFAR: is this cell louder than its own neighborhood? The line follows the
// noise, so the rate of false alarms stays the same everywhere.
export const FALSE = 1e-7;
export function cfar(P, near = 2, wide = 7) {
  const out = [], cells = (2 * wide + 1) ** 2 - (2 * near + 1) ** 2;
  const alpha = cells * (FALSE ** (-1 / cells) - 1);
  const at = (r, m) => P[r * M + ((m % M) + M) % M];
  for (let r = wide; r < R - wide; r++) for (let m = 0; m < M; m++) {
    const v = at(r, m); let sum = 0, top = true;
    if (v < 40 * MEAN) continue;                         // quick skip: far below any line
    for (let i = -wide; i <= wide; i++) for (let j = -wide; j <= wide; j++) {
      const q = at(r + i, m + j), inner = Math.abs(i) <= near && Math.abs(j) <= near;
      if (inner) { if (q > v) top = false; } else sum += q;
    }
    if (top && v > alpha * sum / cells) out.push({ r, m, snr: 10 * Math.log10(v / (sum / cells)) });
  }
  return out;
}
const MEAN = 2 * hann(N).reduce((s, v) => s + v * v, 0) * hann(M).reduce((s, v) => s + v * v, 0) / 10;

// Direction: the antennas sit half a wave apart, so the same echo reaches each
// one a little later. The delay that lines all eight up is the angle.
export function directions(things, hits) {
  const a = hann(N), b = hann(M), Z = hits.map(() => []);
  for (let k = 0; k < D.antennas; k++) {
    const { re, im } = burst(things, k);
    hits.forEach((h, i) => { let X = 0, Y = 0;
      for (let m = 0; m < M; m++) {
        const w0 = -2 * Math.PI * h.m * m / M, w = -2 * Math.PI * h.r / N, c = Math.cos(w), s = Math.sin(w); let x = Math.cos(w0) * b[m], y = Math.sin(w0) * b[m];
        for (let n = 0; n < N; n++) { const p = re[m * N + n] * a[n], q = im[m * N + n] * a[n]; X += p * x - q * y; Y += p * y + q * x; [x, y] = [x * c - y * s, x * s + y * c]; }
      }
      Z[i].push([X, Y]);
    });
  }
  return Z.map(steer);
}
// Try every angle: turn each antenna back by its delay and add them up. The loudest angle wins.
export function steer(z) {
  let best = 0, top = 0;
  for (let u = -1; u <= 1; u += 0.004) {                              // u is the sine of the angle
    let x = 0, y = 0;
    z.forEach(([re, im], k) => { const w = -Math.PI * k * u; x += re * Math.cos(w) - im * Math.sin(w); y += re * Math.sin(w) + im * Math.cos(w); });
    if (x * x + y * y > top) { top = x * x + y * y; best = u; }
  }
  return Math.asin(best);
}
export const read = h => ({ meters: h.r * CELL_M, speed: (h.m < M / 2 ? h.m : h.m - M) * CELL_V, snr: h.snr });
