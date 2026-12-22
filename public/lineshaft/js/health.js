// Machine health. A worn bearing shakes more with every hour it runs, slowly at
// first and then fast. This holds the wear itself, the readings a sensor would
// give, and the forecast. The forecast only ever sees the readings.
import { MACHINES } from './data.js';
import { rng } from './util.js';

export const LIMIT = 7;                               // mm/s: where a machine shakes itself to a stop
export const NOISE = 0.1;                             // a reading is off by about 10%
export const SERVICE = { minutes: 240, price: 900 };  // a planned visit: four hours, new bearing
export const EVERY = 60;                              // one reading per running hour

const index = (id) => MACHINES.findIndex((m) => m.id === id);
// How each machine shakes: v(r) = base + a·exp(r / tau), r in running minutes.
// One bearing is really going. Everything else is fine.
const WORN = { [index('PT')]: { base: 1.3, a: 0.0194, tau: 1100 } };
const base = (m) => WORN[m]?.base ?? 1 + ((m * 37) % 11) / 10;
export const shake = (m, r) => { const w = WORN[m]; return w ? w.base + w.a * Math.exp(r / w.tau) : base(m); };
const lasts = (m) => { const w = WORN[m]; return w ? w.tau * Math.log((LIMIT - w.base) / w.a) : Infinity; };

// ---------------------------------------------------------------- running time
const jobs = (plan, m) => { const l = []; for (let i = 0; i < plan.start.length; i++) if (plan.mach[i] === m) l.push([plan.start[i], plan.end[i]]); return l.sort((x, y) => x[0] - y[0]); };
// Minutes machine m has run by open minute t. A visitor's own week has no past,
// so there the machines come with some hours on them (st.prior).
export function ranBy(st, plan, m, t) { let r = st.prior || 0; for (const [a, b] of jobs(plan, m)) if (a < t) r += Math.min(b, t) - a; return r; }
// The open minute at which it will have run r minutes, if this plan is followed.
export function reaches(st, plan, m, r) {
  let have = st.prior || 0; const l = jobs(plan, m);
  for (const [a, b] of l) { if (have + b - a >= r) return a + r - have; have += b - a; }
  // Past the last job we know of it keeps running at the pace it has had so far.
  const last = l.at(-1)?.[1] ?? st.t, pace = Math.max(0.2, (have - (st.prior || 0)) / Math.max(1, last - (l[0]?.[0] ?? 0)));
  return last + (r - have) / pace;
}
// When it really breaks. Infinity once it has been repaired, or if it is fine.
export function failAt(st, plan, m) {
  const r = lasts(m); if (r === Infinity) return Infinity;
  const at = reaches(st, plan, m, r), care = st.care?.[m];
  return care != null && at >= care ? Infinity : at;
}
export function nextFail(st, plan) { let best = { m: -1, at: Infinity }; for (const m of Object.keys(WORN).map(Number)) { const at = failAt(st, plan, m); if (at < best.at) best = { m, at }; } return best; }

// ---------------------------------------------------------------- what the sensor says
const bell = (r) => { let u = 0; for (let i = 0; i < 12; i++) u += r(); return u - 6; };
export function readings(st, plan, m, t) {
  const care = st.care?.[m], cured = care != null && t >= care, from = cured ? ranBy(st, plan, m, care) : 0, till = ranBy(st, plan, m, t), out = [];
  for (let r = Math.ceil((from + 1) / EVERY) * EVERY; r <= till; r += EVERY) out.push({ r, v: (cured ? base(m) : shake(m, r)) * (1 + NOISE * bell(rng(m * 7919 + r))) });
  return out;
}

// ---------------------------------------------------------------- the forecast
// Try many possible speeds of wear. For each one, fit the curve to the readings
// and see how well it explains them. Then draw possible futures from all of them,
// the likely ones more often. What comes out is a spread of moments, not one date.
export function forecast(points, { limit = LIMIT, seed = 5 } = {}) {
  if (points.length < 12) return null;
  const now = points.at(-1).r, fits = []; let top = -Infinity;
  // How far off a reading may be depends on the true level, so weigh each one by
  // its neighbours. Weighing it by itself would trust the low readings too much.
  const weight = points.map((_, i) => { const l = points.slice(Math.max(0, i - 4), i + 5).map((p) => p.v); return 1 / (NOISE * l.reduce((a, b) => a + b, 0) / l.length) ** 2; });
  for (let k = 0; k < 40; k++) {
    const tau = 200 * Math.pow(20, k / 39);
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < points.length; i++) { const p = points[i], w = weight[i], x = Math.exp((p.r - now) / tau); n += w; sx += w * x; sy += w * p.v; sxx += w * x * x; sxy += w * x * p.v; syy += w * p.v * p.v; }
    const det = n * sxx - sx * sx; if (det < 1e-9) continue;
    const a = (n * sxy - sx * sy) / det, b = (sy - a * sx) / n, miss = syy - b * sy - a * sxy, sa = Math.sqrt(n / det);
    const like = -miss / 2 - Math.log(det) / 2; top = Math.max(top, like); fits.push({ tau, a, b, sa, mx: sx / n, sm: 1 / Math.sqrt(n), my: sy / n, like });
  }
  const best = fits.reduce((x, y) => (y.like > x.like ? y : x));
  const rising = best.a / best.sa > 5 && best.a > 0.35; // clearly more than noise
  const r = rng(seed), draws = [];
  for (const f of fits) {
    const w = Math.exp(f.like - top); if (w < 1e-3) continue;
    for (let i = 0; i < 60; i++) { const a = f.a + bell(r) * f.sa, b = f.my + bell(r) * f.sm - a * f.mx; draws.push([a <= 0.01 ? 1e6 : Math.max(0, f.tau * Math.log(Math.max(1, (limit - b) / a))), w]); }
  }
  draws.sort((x, y) => x[0] - y[0]);
  const sum = draws.reduce((s, d) => s + d[1], 0);
  const at = (q) => { let c = 0; for (const [v, w] of draws) { c += w; if (c >= q * sum) return v; } return draws.at(-1)[0]; };
  // left: running minutes until it stops. The outer two are cut a little wider than
  // 10% and 90%: tried on hundreds of unknown bearings, that range holds 8 times in 10.
  return { rising, left: { soon: at(0.07), mid: at(0.5), late: at(0.93) }, curve: (x) => best.b + best.a * Math.exp((x - now) / best.tau), now, chance: (more) => { let c = 0; for (const [v, w] of draws) if (v <= more) c += w; return c / sum; } };
}
// Everything about one machine at moment t.
export function health(st, plan, m, t) {
  const points = readings(st, plan, m, t), f = forecast(points), now = ranBy(st, plan, m, t);
  const level = points.length ? points.slice(-5).reduce((s, p) => s + p.v, 0) / Math.min(5, points.length) : base(m);
  if (!f?.rising) return { m, points, level, f, warn: false };
  const at = (r) => reaches(st, plan, m, now + r);
  return { m, points, level, f, warn: true, soon: at(f.left.soon), mid: at(f.left.mid), late: at(f.left.late), chanceBy: (x) => f.chance(ranBy(st, plan, m, x) - now) };
}
