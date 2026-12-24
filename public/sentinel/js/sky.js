// A new fire, or a false flash? The pictures here are real: GOES-18, the US
// weather satellite 36,000 km up, takes one every five minutes and NOAA
// publishes them. One pixel is 2 km wide, so a young fire is a small part of a
// single pixel, and a warm gap between clouds can look the same.
//
// NOAA's own method raises an alarm for both. A network looks at 15 x 15 pixels
// at that moment and in the 15 minutes before, and says which one will still be
// burning later. It learned from 2024 and 2025; the two on the card are from 2026.

import { load, conv, pool, dense } from './nn.js';

export const S = 15, FRAMES = 8, ALARM = 3;      // eight pictures, the official alarm comes with the fourth
export const LINE = 0.5, LEARNED = 1235;         // above LINE it is a fire; real fires it learned from
let net = null, pics = null;
export const loadSky = async () => { [net, pics] = await Promise.all([load('sky'), load('skyfire')]); };
export const size = () => net.size;
// One picture: `which` 0 is the fire, 1 the flash. Degrees Celsius plus 7.
const cut = (a, which, k) => { const n = S * S, at = (which * FRAMES + k) * n; return a.subarray(at, at + n); };
export const hot = (which, k) => cut(pics.hot, which, k), warm = (which, k) => cut(pics.warm, which, k);

// Six pictures from two kinds of infrared. A flame glows at 3.9 micrometers, warm
// ground and clouds at 11.2. What matters is the difference, and what changed.
export function clues(which, k) {
  const h = hot(which, k), w = warm(which, k), h5 = hot(which, k - 1), h15 = hot(which, k - 3), w15 = warm(which, k - 3);
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length, mh = mean(h), mw = mean(w), x = new Float32Array(S * S * 6);
  const fit = v => Math.max(-12, Math.min(12, v));
  for (let i = 0; i < S * S; i++) x.set([(h[i] - mh) / 8, (w[i] - mw) / 8, (h[i] - w[i]) / 10, (h[i] - h5[i]) / 4, (h[i] - h15[i]) / 4, (w[i] - w15[i]) / 4].map(fit), i * 6);
  return x;
}
// How sure it is that the pixel in the middle is a real fire, from 0 to 1.
export function fireIn(x) {
  let side = S;
  for (const [w, b] of [[net.w0, net.b0], [net.w1, net.b1], [net.w2, net.b2]]) {
    x = conv(x, side, side, w, b);
    if (side > 3) { x = pool(x, side, side); side >>= 1; }
  }
  return 1 / (1 + Math.exp(-dense(x, net.w3, net.b3, false)[0]));
}
