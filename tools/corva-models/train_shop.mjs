// Trains the workshop planner by evolution strategies: try many small changes
// to its weights on random weeks, move toward the ones that made weeks cheaper.
//   node train_shop.mjs [generations]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import * as E from '../../public/corva/js/shop/engine.js';
const cost = (w, seeds) => seeds.map((s) => { const k = E.randomWeek(s); return E.run(k.orders, { downs: k.downs, pick: E.policy(w) }).cost; });
if (!isMainThread) parentPort.on('message', ({ id, w, seeds }) => { const c = cost(w, seeds), base = seeds.map((s) => ref(s)); parentPort.postMessage({ id, v: c.reduce((a, x) => a + x, 0) / (base.reduce((a, x) => a + x, 0) + 1) }); });
const memo = new Map(); function ref(s) { if (!memo.has(s)) { const k = E.randomWeek(s); memo.set(s, E.run(k.orders, { downs: k.downs, pick: E.RULES.atc.pick }).cost); } return memo.get(s); }
if (isMainThread) {
  const N = E.N_WEIGHTS, r = E.rng(11), gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r()), GEN = +process.argv[2] || 240, POP = 32;
  const pool = Array.from({ length: 4 }, () => new Worker(new URL(import.meta.url)));
  const all = (jobs) => new Promise((ok) => { const out = Array(jobs.length); let next = 0, done = 0; const give = (p) => { if (next < jobs.length) p.postMessage({ id: next, ...jobs[next++] }); }; pool.forEach((p) => { p.removeAllListeners('message'); p.on('message', (m) => { out[m.id] = m.v; if (++done === jobs.length) ok(out); else give(p); }); give(p); }); });
  // Start from "urgency for its size" so early generations are not spent on chaos.
  let w = Float64Array.from({ length: N }, () => gauss() * 0.15); w[12] = 1; w[N - E.HIDDEN] = 1.5;
  const m = new Float64Array(N), v = new Float64Array(N), check = Array.from({ length: 300 }, (_, i) => 500000 + i); let best = Infinity, keep = w;
  for (let g = 1; g <= GEN; g++) {
    const seeds = Array.from({ length: 40 }, () => 1000 + Math.floor(r() * 400000)), sig = 0.12 * (1 - 0.6 * g / GEN), eps = Array.from({ length: POP }, () => Float64Array.from({ length: N }, gauss));
    const f = await all(eps.flatMap((e) => [1, -1].map((s) => ({ w: w.map((x, i) => x + s * sig * e[i]), seeds }))));
    const rank = new Float64Array(f.length); [...f.keys()].sort((a, b) => f[a] - f[b]).forEach((i, k) => (rank[i] = k / (f.length - 1) - 0.5));
    for (let i = 0; i < N; i++) { let d = 0; for (let p = 0; p < POP; p++) d += (rank[2 * p] - rank[2 * p + 1]) * eps[p][i]; d = d / (POP * sig) * 0.5 + 0.0005 * w[i]; m[i] = 0.9 * m[i] + 0.1 * d; v[i] = 0.99 * v[i] + 0.01 * d * d; w[i] -= 0.02 * (1 - 0.8 * g / GEN) * (m[i] / (1 - 0.9 ** g)) / (Math.sqrt(v[i] / (1 - 0.99 ** g)) + 1e-8); }
    if (g % 20 === 0) { const [c] = await all([{ w, seeds: check }]); if (c < best) { best = c; keep = w.slice(); } console.log(g, c.toFixed(4)); }
  }
  pool.forEach((p) => p.terminate());
  w = Array.from(keep, (x) => +x.toFixed(4));
  // Weeks it never trained on.
  const T = Array.from({ length: 400 }, (_, i) => E.randomWeek(900000 + i)), avg = (pick) => T.reduce((s, k) => s + E.run(k.orders, { downs: k.downs, pick }).cost, 0) / T.length;
  const res = { weeks: T.length, trainedOn: GEN * 40, plans: GEN * 40 * POP * 2, ai: Math.round(avg(E.policy(w))) };
  for (const [k, x] of Object.entries(E.RULES)) res[k] = Math.round(avg(x.pick));
  res.search = Math.round(T.reduce((s, k) => s + E.plan(k.orders, w, { downs: k.downs }).cost, 0) / T.length);
  console.log(res);
  writeFileSync(new URL('../../public/corva/js/shop/w-shop.js', import.meta.url), `// The workshop planner's weights and its results on weeks it never saw.\n// Made by tools/corva-models/train_shop.mjs. Do not edit by hand.\nexport const SHOP = ${JSON.stringify({ res, w })};\n`);
}
