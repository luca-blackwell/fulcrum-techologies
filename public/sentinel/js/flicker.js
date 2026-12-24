// Drone or bird? The radar stares at one thing with a steady tone for a quarter
// of a second. Everything that moves shifts the tone a little: the body gives
// one steady line, rotor blades flash hundreds of times a second, and wings
// swing slowly. picture() turns the echo into an image, time across and speed
// up, and a small network trained on 60,000 of these says what it is.

import { rng } from './ensemble.js';
import { load, conv, pool, dense, shares } from './nn.js';

export const WAVE = 0.032, TONES = 8000, LONG = 2048;   // 9.4 GHz radar: wavelength in m, samples a second, samples
export const KINDS = ['drone', 'bird', 'nothing'];
export const FW = 32, FH = 32;

// The echo of one thing, as real and imaginary samples. `loud` is signal to noise in dB.
export function stare(kind, loud, seed) {
  const r = rng(seed), re = new Float32Array(LONG), im = new Float32Array(LONG), K = 4 * Math.PI / WAVE, TAU = 2 * Math.PI;
  const add = (n, a, range) => { const p = -K * range; re[n] += a * Math.cos(p); im[n] += a * Math.sin(p); };
  if (kind === 'drone') {
    const v = -18 + 36 * r(), tilt = 0.25 + 0.6 * r(), blade = 0.1 + 0.09 * r();
    const rotors = Array.from({ length: 4 }, () => ({ turn: 70 + 70 * r(), at: TAU * r(), way: r() < 0.5 ? 1 : -1 }));
    for (let n = 0; n < LONG; n++) {
      const t = n / TONES; add(n, 1, v * t);
      for (const o of rotors) for (let b = 0; b < 2; b++) {
        const a = o.at + o.way * TAU * o.turn * t + b * Math.PI, half = blade / 2 * tilt * Math.cos(a), q = K * half;
        add(n, 0.9 * (Math.abs(q) < 1e-3 ? 1 : Math.sin(q) / q), v * t + half);     // a blade flashes when it is side on
      }
    }
  } else if (kind === 'bird') {
    const v = (r() < 0.5 ? -1 : 1) * (6 + 12 * r()), beat = 3 + 10 * r(), wing = 0.12 + 0.35 * r(), up = 0.4 + 0.6 * r(), at = TAU * r();
    for (let n = 0; n < LONG; n++) {
      const t = n / TONES, a = up * Math.sin(TAU * beat * t + at); add(n, 1, v * t);
      for (const [l, w] of [[0.35, 0.5], [0.7, 0.4], [1, 0.25]]) add(n, w, v * t + l * wing * Math.sin(a));
    }
  }
  const s = Math.sqrt(0.5 * 10 ** (-loud / 10)) * 1.4;
  for (let n = 0; n < LONG; n++) { const u = Math.sqrt(-2 * Math.log(1 - r())), a = TAU * r(); re[n] += s * u * Math.cos(a); im[n] += s * u * Math.sin(a); }
  return { re, im };
}

// Echo -> image. A Fourier transform of each short piece, on a loudness scale.
const N = 128, HOP = 60;
const COS = Float32Array.from({ length: N }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float32Array.from({ length: N }, (_, i) => Math.sin(2 * Math.PI * i / N));
const SOFT = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * COS[i]);
export function picture({ re, im }) {
  const out = new Float32Array(FW * FH); let sum = 0;
  for (let f = 0; f < FW; f++) {
    for (let b = 0; b < N; b += 2) {
      let x = 0, y = 0;
      for (let i = 0; i < N; i++) { const k = b * i % N, a = re[f * HOP + i] * SOFT[i], c = im[f * HOP + i] * SOFT[i]; x += a * COS[k] + c * SIN[k]; y += c * COS[k] - a * SIN[k]; }
      out[((b / 4 | 0) + FH / 2) % FH * FW + f] += (x * x + y * y) / 2;
    }
  }
  for (let i = 0; i < out.length; i++) { out[i] = Math.log(out[i] + 1e-3); sum += out[i]; }
  const mean = sum / out.length; let q = 0; for (const v of out) q += (v - mean) ** 2;
  const sd = Math.sqrt(q / out.length) + 1e-3;
  return out.map(v => (v - mean) / sd);
}

// The network: three layers of learned patterns, each one on a smaller picture,
// then one layer that adds them up into three answers.
let net = null;
export const loadFlicker = async () => { net = await load('radar'); return net; };
export const size = () => net.size;
export function tell(pic) {
  let x = pic, side = 32;
  for (const [w, b] of [[net.w0, net.b0], [net.w1, net.b1], [net.w2, net.b2]]) {
    x = pool(conv(x, side, side, w, b), side, side); side /= 2;
  }
  return shares(dense(x, net.w3, net.b3, false));     // drone, bird, nothing
}
