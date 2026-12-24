// The workshop, as a simulation. Orders for custom ducts move through eight
// stations. Whenever a station is free and work is waiting, somebody has to
// choose what goes next. `pick` is that somebody: a simple rule, or the trained
// planner in brain.js. Times are working minutes from the start of the week,
// 480 to a day. Nothing here touches the page, so the browser, the tests and
// the training script all run the same shop.

export const DAY_MIN = 480, DAYS = 5;
export const STATIONS = [
  { id: 'cut', name: 'Plasma table', setup: 'gauge', mins: 18 },
  { id: 'brake', name: 'Press brake', setup: 'gauge', mins: 22 },
  { id: 'roll', name: 'Roll former', setup: 'gauge', mins: 16 },
  { id: 'weld', name: 'Spot welder', setup: null, mins: 0 },
  { id: 'seam', name: 'Seaming bench', setup: null, mins: 0 },
  { id: 'line', name: 'Insulation bench', setup: null, mins: 0 },
  { id: 'coat', name: 'Paint booth', setup: 'color', mins: 28 },
  { id: 'pack', name: 'Check and pack', setup: null, mins: 0 },
];
export const SI = Object.fromEntries(STATIONS.map((s, i) => [s.id, i]));
// Minutes per piece at each station, in the order the work happens.
export const PRODUCTS = {
  rect: { name: 'Rectangular duct', route: [['cut', 7], ['brake', 9], ['seam', 8], ['line', 7], ['pack', 3]] },
  round: { name: 'Round duct', route: [['cut', 5], ['roll', 8], ['seam', 7], ['pack', 3]] },
  plenum: { name: 'Plenum box', route: [['cut', 14], ['brake', 18], ['weld', 16], ['seam', 12], ['line', 14], ['pack', 6]] },
  cover: { name: 'Vent cover', route: [['cut', 5], ['brake', 5], ['weld', 4], ['coat', 6], ['pack', 2]] },
  hood: { name: 'Exhaust hood', route: [['cut', 22], ['brake', 24], ['weld', 34], ['coat', 26], ['pack', 9]] },
  elbow: { name: 'Elbows', route: [['cut', 6], ['roll', 7], ['weld', 6], ['seam', 5], ['pack', 2]] },
};
export function makeOrder(id, product, qty, gauge, color, due, rate, extra = {}) {
  return { id, product, qty, gauge, color, due, rate, ...extra, ops: PRODUCTS[product].route.map(([s, m]) => ({ s: SI[s], p: Math.round(m * qty) })) };
}

// Runs the week. `downs` are machine stops {s, at, mins}. `prefix` is what has
// already happened: choices made before `from` are replayed exactly.
export function run(orders, { pick, downs = [], prefix = null, from = 0, sick = null }) {
  const n = orders.length, M = STATIONS.length;
  const at = new Int16Array(n), ready = Float64Array.from(orders, (o) => o.release || 0), free = new Float64Array(M), last = Array(M).fill(null);
  const left = orders.map((o) => o.ops.reduce((s, x) => s + x.p, 0)), queues = Array.from({ length: M }, () => []);
  orders.forEach((o, i) => queues[o.ops[0].s].push(i));
  const ops = [], said = prefix ? prefix.filter((x) => x.start < from) : null, step = new Int16Array(M);
  const slow = (s) => (sick && sick.s === s ? sick.k : 1);
  const finish = (s, start, mins) => { // work stretches over any stop it runs into
    let end = start + mins;
    for (const d of downs) if (d.s === s && d.at < end && d.at + d.mins > start) end += d.at + d.mins - Math.max(start, d.at);
    return end;
  };
  const clear = (s, t) => { let x = t; for (const d of downs) if (d.s === s && x >= d.at && x < d.at + d.mins) x = d.at + d.mins; return x; };
  for (;;) {
    let s = -1, t = Infinity;
    for (let m = 0; m < M; m++) if (queues[m].length) { let r = Infinity; for (const i of queues[m]) if (ready[i] < r) r = ready[i]; const x = clear(m, Math.max(free[m], r)); if (x < t) { t = x; s = m; } }
    if (s < 0) break;
    const q = queues[s].filter((i) => ready[i] <= t);
    let c = -1;
    if (said) { const old = said.filter((x) => x.s === s)[step[s]]; if (old) c = q.find((i) => orders[i].id === old.id) ?? -1; }
    if (c < 0) c = q.length === 1 ? q[0] : q[pick({ orders, at, ready, free, last, left, queues, downs, t, s, q })];
    step[s]++;
    const o = orders[c], op = o.ops[at[c]], S = STATIONS[s], key = S.setup && o[S.setup];
    const setup = S.setup && last[s] !== null && last[s] !== key ? S.mins : 0, end = finish(s, t, setup + Math.round(op.p * slow(s)));
    ops.push({ id: o.id, i: c, k: at[c], s, start: t, end, setup, from: q.length });
    if (S.setup) last[s] = key;
    free[s] = end; ready[c] = end; left[c] -= op.p; at[c]++;
    queues[s].splice(queues[s].indexOf(c), 1);
    if (at[c] < o.ops.length) queues[o.ops[at[c]].s].push(c);
  }
  return { ops, ...score(orders, ops) };
}

// What a week costs: a crew that waits for its ducts, plus overtime past Friday.
export function score(orders, ops) {
  const done = {}; for (const x of ops) done[x.id] = Math.max(done[x.id] || 0, x.end);
  let cost = 0, late = 0; const per = {};
  for (const o of orders) { const h = Math.max(0, done[o.id] - o.due) / 60; per[o.id] = { end: done[o.id], late: h, cost: h * o.rate }; cost += h * o.rate; if (h > 0) late++; }
  const end = Math.max(...Object.values(done)), over = Math.max(0, end - DAY_MIN * DAYS) / 60;
  return { cost: cost + over * 180, late, done, per, end, over, setups: ops.reduce((s, x) => s + x.setup, 0) };
}

// ---------- rules a shop would normally use ----------
const by = (f) => (c) => { let b = 0, v = Infinity; c.q.forEach((i, k) => { const x = f(c, i); if (x < v) { v = x; b = k; } }); return b; };
const setupOf = (c, i) => { const S = STATIONS[c.s]; return S.setup && c.last[c.s] !== null && c.last[c.s] !== c.orders[i][S.setup] ? S.mins : 0; };
export const RULES = {
  fifo: { name: 'First come, first served', pick: by((c, i) => c.ready[i] + i * 1e-3) },
  edd: { name: 'Earliest due date first', pick: by((c, i) => c.orders[i].due) },
  spt: { name: 'Shortest job first', pick: by((c, i) => c.orders[i].ops[c.at[i]].p + setupOf(c, i)) },
  atc: { name: 'Apparent tardiness cost, the textbook best', pick: by((c, i) => { const p = c.orders[i].ops[c.at[i]].p + setupOf(c, i), avg = c.q.reduce((s, j) => s + c.orders[j].ops[c.at[j]].p, 0) / c.q.length; return -(c.orders[i].rate / p) * Math.exp(-Math.max(0, c.orders[i].due - c.t - c.left[i]) / (2.5 * avg)); }) },
};

// ---------- what the planner looks at ----------
export const FACTS = ['minutes of work here', 'setup needed', 'spare time before it is late', 'time until it is due', 'work left after this', 'steps left', 'cost of being late', 'queue at the next station', 'next station is stopped', 'others waiting here', 'already running late', 'same setup waiting', 'urgency for its size', 'shortest in the queue'];
export function look(c, i) {
  const o = c.orders[i], op = o.ops[c.at[i]], nx = o.ops[c.at[i] + 1], S = STATIONS[c.s], setup = setupOf(c, i), slack = o.due - c.t - c.left[i], p = op.p + setup;
  let nq = 0, stop = 0, same = 0, min = Infinity, avg = 0;
  if (nx) { for (const j of c.queues[nx.s]) nq += c.orders[j].ops[c.at[j]].p; nq += Math.max(0, c.free[nx.s] - c.t); for (const d of c.downs) if (d.s === nx.s && c.t >= d.at && c.t < d.at + d.mins) stop = 1; }
  for (const j of c.q) { const pj = c.orders[j].ops[c.at[j]].p; avg += pj / c.q.length; if (pj < min) min = pj; if (S.setup && j !== i && c.orders[j][S.setup] === o[S.setup]) same++; }
  return [p / 100, setup / 25, Math.max(-2, Math.min(3, slack / 480)), Math.max(-2, Math.min(4, (o.due - c.t) / 480)) / 2, c.left[i] / 480, (o.ops.length - c.at[i]) / 5, o.rate / 200, Math.min(3, nq / 240), stop, c.q.length / 6, slack < 0 ? 1 : 0, same / 3, Math.min(3, (o.rate / p) * Math.exp(-Math.max(0, slack) / (2.5 * avg))), op.p === min ? 1 : 0];
}
export const N_FACTS = FACTS.length, HIDDEN = 12, N_WEIGHTS = N_FACTS * HIDDEN + HIDDEN + HIDDEN;
// Two small layers turn those facts into one number: how much to pick it.
export function value(x, w) {
  let v = 0;
  for (let h = 0; h < HIDDEN; h++) { let a = w[N_FACTS * HIDDEN + h]; for (let k = 0; k < N_FACTS; k++) a += x[k] * w[h * N_FACTS + k]; v += Math.tanh(a) * w[N_FACTS * HIDDEN + HIDDEN + h]; }
  return v;
}
export const policy = (w) => (c) => { let b = 0, v = -Infinity; c.q.forEach((i, k) => { const x = value(look(c, i), w); if (x > v) { v = x; b = k; } }); return b; };
// The same planner, sometimes trying its second or third choice.
export const curious = (w, heat, rnd) => (c) => { const v = c.q.map((i) => value(look(c, i), w) - Math.log(-Math.log(rnd() * 0.999998 + 1e-6)) * heat); return v.indexOf(Math.max(...v)); };

export function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The planner's own plan, then many small variations of it. The cheapest wins.
export function plan(orders, w, opts, tries = 160, seed = 5) {
  let best = run(orders, { ...opts, pick: policy(w) }); const first = best, r = rng(seed);
  for (let k = 0; k < tries; k++) { const x = run(orders, { ...opts, pick: curious(w, 0.05 + 0.3 * (k % 4) / 3, r) }); if (x.cost < best.cost - 0.01) best = x; }
  return Object.assign(best, { first: first.cost, tried: tries + 1 });
}

// A made-up week, for training and testing.
export function randomWeek(seed) {
  const r = rng(seed), I = (a, b) => Math.floor(a + r() * (b - a + 1)), pick = (a) => a[Math.floor(r() * a.length)], n = I(12, 20), keys = Object.keys(PRODUCTS);
  const big = { hood: [1, 3], plenum: [2, 7], cover: [8, 24], rect: [6, 20], round: [6, 22], elbow: [8, 24] };
  const orders = Array.from({ length: n }, (_, i) => { const p = pick(keys); return makeOrder('W-' + i, p, I(...big[p]), pick([20, 22, 24, 26]), pick(['white', 'gray', 'black']), 0, I(3, 26) * 10, { release: r() < 0.25 ? I(0, 700) : 0 }); });
  for (const o of orders) { const work = o.ops.reduce((s, x) => s + x.p, 0); o.due = Math.round((o.release || 0) + work * (1.15 + r() * 2.2) + r() * 700); }
  const downs = Array.from({ length: pick([0, 0, 1, 1, 2]) }, () => ({ s: I(0, 7), at: I(0, 1600), mins: I(60, 420) }));
  return { orders, downs };
}
