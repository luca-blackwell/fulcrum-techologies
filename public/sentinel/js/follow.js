// The camera that follows someone. The picture is three frames old, and the motor
// needs time too. So it aims at where the person will be, not where they were.

import { rng } from './ensemble.js';

export const FRAME = 1 / 30, LATE = 3, LENS = 18000;                  // seconds, frames, pixels per radian
export class Motor {
  constructor() { this.sum = 0; this.last = 0; this.speed = 0; }
  // PID on the error, plus the speed the target already has. Limits: 60 degrees a second.
  step(error, ahead) {
    const want = ahead + 6 * error + 1.5 * this.sum + 0.15 * (error - this.last) / FRAME, max = 1.05, v = Math.max(-max, Math.min(max, want));
    if (Math.abs(error) < 0.01) this.sum += error * FRAME;             // add up only when it's close, or it overshoots
    this.last = error; this.speed += Math.max(-0.116, Math.min(0.116, v - this.speed));   // it can't jump either
    return this.speed;
  }
}
// Someone runs past at 5 m/s, 60 m away. Returns the miss in pixels, frame by frame.
export function chase(predict, seed = 4) {
  const r = rng(seed), M = new Motor(), seen = [], miss = []; let aim = -0.7, at = -0.7, turn = 0;
  for (let k = 0; k < 600; k++) {
    const real = Math.atan2(5 * k * FRAME - 50, 60); seen.push(real); miss.push(Math.abs(real - aim) * LENS);
    if (k < LATE) continue;
    const z = seen[k - LATE] + (r() - 0.5) * 7e-4, guess = at + turn * FRAME;
    at = guess + 0.5 * (z - guess); turn += 0.2 * (z - guess) / FRAME;                 // position and speed from what it sees
    aim += M.step((predict ? at + turn * (LATE + 1) * FRAME : z) - aim, predict ? turn : 0) * FRAME;
  }
  const late = miss.slice(90); return { miss, typical: Math.sqrt(late.reduce((s, v) => s + v * v, 0) / late.length), worst: Math.max(...late) };
}
