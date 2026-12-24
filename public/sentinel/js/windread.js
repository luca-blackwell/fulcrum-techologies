// The AI reads the wind from the fire itself.
//
// A drone maps where the fire is, minute by minute. The shape and the ground
// under it say which wind must be pushing it. Going from wind to fire takes the
// fire model. Going back, from fire to wind, has no simple equation, so a
// network learned it from 172,000 simulated fires on these hills.

import { G, GH, toCell } from './terrain.js';
import { arrivalMap, MOISTURE } from './fire.js';
import { rng } from './ensemble.js';
import { load, dense } from './nn.js';

const SIDE = 15, R = 7;                       // 15 x 15 squares around the start, 91 m each
let net = null;
export const loadWind = async () => { net = await load('wind'); return net; };
export const size = () => net.size;

// What the drone saw: how long ago each square caught fire, and how high it is.
export function seenFire(arr, [x, y], minutes, noise = () => 0) {
  const [ci, cj] = toCell(x, y), S = SIDE * SIDE, v = new Float32Array(S * 2 + 1), h = GH[cj * G + ci];
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const c = (cj + j - R) * G + ci + i - R, at = arr[c] + noise();
    v[j * SIDE + i] = at >= minutes ? 0 : 1 - Math.max(0, at) / minutes;
    v[S + j * SIDE + i] = (GH[c] - h) / 150;
  }
  v[S * 2] = (minutes - 8) / 4;
  return v;
}

// Four layers. Out comes the wind as an arrow, and how unsure it is.
export function readWind(seen) {
  let x = dense(seen, net.w0, net.b0);
  x = dense(x, net.w1, net.b1);
  x = dense(x, net.w2, net.b2);
  const [east, north, doubt] = dense(x, net.w3, net.b3, false);
  return { x: east * 20, y: north * 20, off: WIDER * 20 * Math.exp(doubt) };
}
// Checked on 8,000 fires it never saw: with this factor, 9 in 10 real winds fall inside 2.15 x off.
const WIDER = 1.07;

export const speed = w => Math.hypot(w.x, w.y);
export const from = w => (Math.atan2(w.x, w.y) * 180 / Math.PI + 360) % 360;
export const arrow = (deg, mph) => ({ x: mph * Math.sin(deg * Math.PI / 180), y: mph * Math.cos(deg * Math.PI / 180) });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- the fix ----------
// What the forecast did until tonight: believe the weather mast.
export function windBefore(mast, fire) {
  return mast;
}
// The fix the AI (Claude) wrote when the mast and the fire stopped agreeing.
export function windAfter(mast, fire) {
  const MAST_OFF = 2;                              // mph, what a working mast is usually off
  const gap = apart(mast, fire) / Math.hypot(MAST_OFF, fire.off);
  if (gap > 4) return { ...fire, mastBroken: true };   // too far apart: trust the fire
  const a = 1 / MAST_OFF ** 2, b = 1 / fire.off ** 2;  // both work: average them, the surer one counts more
  return { x: (mast.x * a + fire.x * b) / (a + b), y: (mast.y * a + fire.y * b) / (a + b), off: Math.sqrt(1 / (a + b)) };
}

// The test it must pass before it goes live: 200 other fires, half of them with a stuck mast.
export function testFix(fix, n = 200) {
  const r = rng(2026), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const err = { works: [], stuck: [] };
  while (err.works.length + err.stuck.length < n) {
    const spot = [-6 + r() * 16, -9 + r() * 18], [ci, cj] = toCell(...spot);
    if (ci < 9 || cj < 9 || ci > G - 10 || cj > G - 10 || nearWater(ci, cj)) continue;
    const mph = 8 + r() * 22, deg = r() * 360, truth = arrow(deg, mph), dead = MOISTURE * Math.exp(g() * 0.22);
    const { arr } = arrivalMap({ from: deg, mph }, spot, dead, 7);
    const fire = readWind(seenFire(arr, spot, 6, () => g() * 0.25)), stuck = err.works.length > err.stuck.length;
    const mast = stuck ? arrow(deg, 2) : { x: truth.x + g() * 1.4, y: truth.y + g() * 1.4 };
    err[stuck ? 'stuck' : 'works'].push(apart(fix(mast, fire), truth));
  }
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  return { works: mean(err.works), stuck: mean(err.stuck), n };
}
function nearWater(ci, cj) { for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (GH[(cj + j) * G + ci + i] < 3) return true; return false; }
