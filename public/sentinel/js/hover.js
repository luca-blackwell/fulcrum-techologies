// Where am I, really? The drone's motion sensor is fast but drifts. GPS doesn't
// drift, but it is 0.2 seconds old when it arrives. A Kalman filter joins them:
// it runs 0.2 s in the past, where the GPS belongs, then replays what the motion
// sensor felt since then. One axis is shown; the drone runs three.

import { rng } from './ensemble.js';

export const DT = 1 / 200, OLD = 40;                                  // 200 times a second; GPS is 40 steps old
export class Where {
  constructor(late = OLD) { this.late = late; this.x = 0; this.v = 0; this.b = 0; this.P = [[4, 0, 0], [0, 1, 0], [0, 0, 0.25]]; this.felt = []; this.refused = 0; this.row = 0; }
  // Every 5 ms: push the state forward by what the sensor felt, minus its bias b.
  feel(a) {
    this.felt.push(a); if (this.felt.length <= this.late) return;
    const u = this.felt.shift() - this.b, F = [[1, DT, -DT * DT / 2], [0, 1, -DT], [0, 0, 1]];
    this.x += this.v * DT + u * DT * DT / 2; this.v += u * DT;
    const A = F.map(r => [0, 1, 2].map(j => r.reduce((s, f, k) => s + f * this.P[k][j], 0)));
    this.P = A.map(r => F.map(q => r.reduce((s, a2, k) => s + a2 * q[k], 0)));
    this.P[0][0] += 3e-12; this.P[1][1] += 3.1e-6; this.P[2][2] += 2e-8;
  }
  // Five times a second: a GPS position. A jump of more than 5 sigma is a reflection, and is refused.
  fix(z) {
    const y = z - this.x, S = this.P[0][0] + 0.64;
    if (y * y / S > 25 && this.row < 5) { this.refused++; this.row++; return; }
    const K = this.P.map(r => r[0] / S), top = [...this.P[0]]; this.row = 0;
    this.x += K[0] * y; this.v += K[1] * y; this.b += K[2] * y;
    this.P = this.P.map((r, i) => r.map((p, j) => p - K[i] * top[j]));
  }
  now() { let { x, v } = this; for (const a of this.felt) { x += v * DT + (a - this.b) * DT * DT / 2; v += (a - this.b) * DT; } return { x, v }; }
}
// Position asks for a speed, speed asks for a push. The inner loop is the faster one.
export class Hold {
  sum = 0;
  push(goal, x, v) {
    const want = Math.max(-5, Math.min(5, goal - x)), e = want - v, a = 4 * e + this.sum, out = Math.max(-6, Math.min(6, a));
    if (a === out) this.sum += 1.5 * e * DT;                          // stop adding up while at the limit
    return out;
  }
}
// One minute along the winding edge of the fire, in gusts. `late` is how old the
// filter believes the GPS is; the real answer is always 40 steps.
export function fly(late, seed = 1, seconds = 60) {
  const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), W = new Where(late), H = new Hold(), past = [], line = [], gps = [];
  let x = 0, v = 0, gust = 0, motor = 0, off = 0, n = 0;
  for (let k = 0; k < seconds / DT; k++) {
    gust += -gust / 2 * DT + g() * 1.6 * Math.sqrt(DT);
    const me = W.now(), goal = 20 * Math.sin(k * DT * 0.35);
    motor += (H.push(goal, me.x, me.v) - motor) * DT / 0.08;            // motors answer after 80 ms
    const a = motor + gust; x += v * DT + a * DT * DT / 2; v += a * DT;
    W.feel(a + 0.25 + g() * 0.3); past.push(x);
    if (k % 40 === 0 && k > OLD) { const z = past[k - OLD] + g() * 0.5 + (r() < 0.03 ? 15 : 0); W.fix(z); gps.push([k * DT, z]); }
    if (k % 20 === 0) line.push([k * DT, x, me.x]);
    if (k * DT > 10) { off += (me.x - x) ** 2; n++; }
  }
  return { line, gps, off: Math.sqrt(off / n), bias: W.b, refused: W.refused };
}
