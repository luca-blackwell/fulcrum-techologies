// The physics and the choices the story shows, as small real functions. The
// story draws their results and prints their source, so what a visitor reads
// is what just ran. The bigger models live in fusion.js, tdoa.js, fire.js,
// ensemble.js, evac.js, faces.js and helpers.js.

import { spectrum } from './helpers.js';
import { GRID } from './world.js';
import { PEOPLE } from './evac.js';
import { NONE, arrivalAlong } from './fire.js';
import { dist, noise, sha256 } from './util.js';

// ---------- radar ----------
export const LIGHT = 299792458;                       // m/s
export const SWEEP = { width: 150e6, time: 1e-3 };    // the pitch rises by 150 MHz in a thousandth of a second
const SLOPE = SWEEP.width / SWEEP.time, RATE = 8.192e6;
// What the receiver measures: every object adds a tone, and the farther it is, the higher the tone.
export function echo(objects, seed = 0, n = 8192) {
  const out = new Float32Array(n);
  for (const { meters, size } of objects) {
    const beat = 2 * SLOPE * meters / LIGHT;          // the gap in pitch, in Hz
    const loud = 90 * Math.sqrt(size) * (1000 / meters) ** 2;   // amplitude: power falls with distance to the 4th
    for (let i = 0; i < n; i++) out[i] += loud * Math.cos(2 * Math.PI * beat * i / RATE);
  }
  for (let i = 0; i < n; i++) out[i] += noise(i, seed, 3) * 4;
  return out;
}
export function distances(signal) {
  const S = spectrum(signal), found = [];
  for (let k = 60; k < S.length - 60; k++) {
    if (S[k] < S[k - 1] || S[k] < S[k + 1]) continue; // only the tops
    let around = 0;
    for (let j = 10; j < 50; j++) around += (S[k - j] + S[k + j]) / 80;
    const gap = k * RATE / signal.length;             // Hz
    if (S[k] > 5 * around) found.push(gap * LIGHT / (2 * SLOPE));
  }
  return { S, found };
}

// ---------- heat ----------
const PLANCK = 6.62607015e-34, BOLTZ = 1.380649e-23;
// How brightly something glows at one color of infrared (micrometers, kelvin).
export function glow(um, kelvin) {
  const m = um * 1e-6;
  return 2 * PLANCK * LIGHT ** 2 / m ** 5 / (Math.exp(PLANCK * LIGHT / (m * BOLTZ * kelvin)) - 1);
}
// The temperature a satellite reads for a pixel with a small fire in it.
export function pixelTemp(um, fireM2, pixelM = 375, fire = 1000, ground = 285) {
  const share = fireM2 / pixelM ** 2, m = um * 1e-6;
  const light = share * glow(um, fire) + (1 - share) * glow(um, ground);
  return PLANCK * LIGHT / (m * BOLTZ) / Math.log(1 + 2 * PLANCK * LIGHT ** 2 / (m ** 5 * light));
}

// ---------- power ----------
// Megawatts used on each side of the grid: about 1.5 kW for each customer.
const need = id => GRID.lines.filter(l => l.from === id && l.load).reduce((s, l) => s + l.customers * 0.0015, 0);
const OHMS = { 115: 0.45, 60: 0.5 };                  // reactance of a km of line
export function powerFlow(closed) {
  const nodes = ['gen', 'ssn', 'ssr'], lines = GRID.lines.filter(l => l.to && closed.includes(l.id));
  const fed = new Set(['gen']);
  for (let k = 0; k < 3; k++) for (const l of lines) if (fed.has(l.from) || fed.has(l.to)) { fed.add(l.from); fed.add(l.to); }
  const free = nodes.filter(n => n !== 'gen' && fed.has(n)), at = n => free.indexOf(n);
  // Build B * angle = power, and solve it by elimination.
  const M = free.map(n => [...free.map(() => 0), -need(n)]);
  const pull = l => l.kv ** 2 / (OHMS[l.kv] * l.pts.slice(1).reduce((s, p, i) => s + dist(p, l.pts[i]), 0));
  for (const l of lines) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) {
    if (at(a) < 0) continue;
    M[at(a)][at(a)] += pull(l); if (at(b) >= 0) M[at(a)][at(b)] -= pull(l);
  }
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) if (j !== i) {
    const f = M[j][i] / M[i][i]; M[j] = M[j].map((v, k) => v - f * M[i][k]);
  }
  const angle = n => (at(n) < 0 ? 0 : M[at(n)][free.length] / M[at(n)][at(n)]);
  return {
    flow: Object.fromEntries(lines.filter(l => fed.has(l.from)).map(l => [l.id, pull(l) * (angle(l.from) - angle(l.to))])),
    dark: nodes.filter(n => !fed.has(n)), need: Object.fromEntries(nodes.map(n => [n, need(n)])),
  };
}

// ---------- roads and people ----------
// The smallest lead, in minutes, a crew has over the fire anywhere on its way.
export function headStart(pts, arr, nowMin, kmPerMin) {
  let gone = 0, least = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const fire = arrivalAlong(arr, [pts[i - 1], pts[i]], 0.2).min;
    if (fire !== NONE) least = Math.min(least, fire - (nowMin + gone / kmPerMin));
    gone += dist(pts[i - 1], pts[i]);
  }
  return least;
}
// People still in town when the fire gets there, averaged over all 100 fires.
export function harm(plan, orderMin, fires) {
  let people = 0;
  for (const fire of fires) {
    const left = fire.min - orderMin;                 // minutes they have
    const now = left < 0 ? 0 : (plan.counts.findLast(c => c.min <= left)?.safe ?? 0);
    people += (1 - now / plan.cars) * PEOPLE;
  }
  return people / fires.length;
}

// ---------- proof ----------
// Each entry is locked with the fingerprint of the one before it.
export async function seal(entries) {
  const out = [];
  let last = '';
  for (const text of entries) { last = await sha256(last + text); out.push(last); }
  return out;
}
