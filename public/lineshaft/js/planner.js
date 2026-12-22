// The planner. It searches for the cheapest way to run the rest of the week and
// proves how much cheaper any other plan could possibly be.
import { GROUPS, SEATS, MACHINES } from './data.js';
import { compile, run, feeAt, calendar, NM, MOVE, lockFrom } from './engine.js';
import { asked, truckAfter } from './events.js';
import { rng, soon } from './util.js';

const DAY = 1440;

// ---------------------------------------------------------------- search
// Simulated annealing over "how urgent is each job". Every candidate is a full
// run of the factory engine, so every plan it returns can really be carried out.
export function search(st, { budget = 1500, seed = 7, onStep = null, stopAt = 0, warm = null } = {}) {
  const P = compile(st), r = rng(seed), n = P.n, N = P.N, free = P.todo;
  const open = [...new Set(free.map((i) => P.ops[i].order))];
  if (!free.length) { const res = run(P, new Float64Array(n), { full: true }); return { res, prio: new Float64Array(n), tried: 1, cost: res.cost }; }
  const key = new Float64Array(N), off = new Float64Array(n), prio = new Float64Array(n);
  const due = st.orders.map((o) => o.due), pen = st.orders.map((o) => o.pen), base = Math.max(...pen);
  // Work still ahead of each step, so long tails count as urgent.
  const tail = tails(P);
  const fill = (k) => { for (const i of free) prio[i] = -(k[P.ops[i].order] + off[i]) + tail[i]; };
  let tried = 0, best = null, bestKey = null, bestOff = null, bias = 240, bestBias = 240;
  const score = () => { tried++; return run(P, prio, { bias }); };
  // Four sensible starting rules; keep the best.
  const starts = [
    (o) => due[o], (o) => due[o] - (pen[o] / base) * 2 * DAY, (o) => due[o] - (pen[o] / base) * 4 * DAY, (o) => -(pen[o] / base) * 9 * DAY + due[o] * 0.4,
  ];
  for (const f of starts) {
    for (let o = 0; o < N; o++) key[o] = f(o);
    fill(key); const c = score();
    if (!best || c.cost < best.cost) { best = c; bestKey = key.slice(); bestOff = off.slice(); }
  }
  // A plan that worked for a similar problem is a good place to start too.
  if (warm) {
    key.fill(0); for (const i of free) off[i] = tail[i] - warm[i];
    fill(key); const c = score();
    if (c.cost < best.cost) { best = c; bestKey = key.slice(); bestOff = off.slice(); }
    off.set(bestOff);
  }
  key.set(bestKey);
  let cur = best, T = Math.max(200, best.cost * 0.06);
  const cool = Math.pow(0.004, 1 / budget);
  while (tried < budget && best.cost > stopAt) {
    const undo = [];
    const moves = 1 + (r() * 2.2 | 0), wasBias = bias;
    // How long a job may wait here before it is worth sending outside.
    if (st.out && r() < 0.15) bias = 60 + r() * 1800;
    for (let m = 0; m < moves; m++) {
      if (r() < 0.6) {
        // Prefer to touch orders that are late right now.
        let o = open[(r() * open.length) | 0];
        if (r() < 0.45) for (let k = 0; k < 6; k++) { const c = open[(r() * open.length) | 0]; if (feeAt(st, c, cur.fin[c]) > 0) { o = c; break; } }
        if (r() < 0.35) { const q = open[(r() * open.length) | 0]; undo.push([key, o, key[o]], [key, q, key[q]]); const k = key[o]; key[o] = key[q]; key[q] = k; }
        else { undo.push([key, o, key[o]]); key[o] += (r() + r() + r() - 1.5) * 3 * DAY; }
      } else { const i = free[(r() * free.length) | 0]; undo.push([off, i, off[i]]); off[i] = r() < 0.3 ? 0 : off[i] + (r() + r() - 1) * 3 * DAY; }
    }
    fill(key);
    const c = score(), d = c.cost - cur.cost;
    if (d <= 0 || r() < Math.exp(-d / T)) {
      cur = c;
      if (c.cost < best.cost - 1e-6) { best = c; bestKey = key.slice(); bestOff = off.slice(); bestBias = bias; }
    } else { bias = wasBias; for (let k = undo.length - 1; k >= 0; k--) undo[k][0][undo[k][1]] = undo[k][2]; }
    T *= cool;
    if (onStep && tried % 50 === 0) onStep({ tried, best: best.cost, now: c.cost });
  }
  off.set(bestOff); fill(bestKey);
  const res = run(P, prio, { full: true, bias: bestBias });
  return { res, prio: prio.slice(), bias: bestBias, tried, cost: res.cost };
}

// Shortest possible time from the start of each job to the truck.
function tails(P) {
  const t = new Float64Array(P.n);
  for (const i of topo(P).reverse()) {
    let m = 0;
    for (const j of P.succ[i]) m = Math.max(m, t[j] + MOVE);
    t[i] = m + P.A.same[i] + P.A.work[i];
  }
  return t;
}
function topo(P) {
  const w = P.ops.map((o) => o.pre.length), q = [], out = [];
  w.forEach((v, i) => { if (!v) q.push(i); });
  while (q.length) { const i = q.pop(); out.push(i); for (const j of P.succ[i]) if (--w[j] === 0) q.push(j); }
  return out;
}

// ---------------------------------------------------------------- proof
// A floor under the late fees of ANY plan. Take one kind of machine (or one
// trade of people), pretend everything else is unlimited and that jobs can be
// chopped into 30-minute pieces. The best answer to that easier problem can only
// be cheaper than the real one. Lagrange multipliers price each time slot; any
// prices give a valid floor, and we keep the highest floor found. Work that may go
// to an outside shop can always leave the queue, at the shop's price.
export function lowerBound(st, { iters = 160 } = {}) {
  const P = compile(st), { A } = P, path = pathBound(st, P), D = 30;
  let best = path.total;
  const pools = [
    ...GROUPS.map((_, g) => ({ is: (i) => A.g[i] === g, ups: P.inGroup[g].map((m) => P.machineFree0[m]) })),
    ...[0, 1, 2].map((k) => ({ is: (i) => A.skill[i] === k, ups: P.seatsOf[k].map((s) => P.seatFree0[s]) })),
  ];
  for (const pool of pools) {
    const jobs = P.todo.filter(pool.is);
    if (!jobs.length) continue;
    const t0 = st.t, S = 240, cap = new Float64Array(S);
    for (let s = 0; s < S; s++) for (const u of pool.ups) if (t0 + (s + 1) * D > u) cap[s]++;
    const sum = new Float64Array(P.N);
    const work = jobs.map((i) => (A.same[i] + A.work[i]) / D);
    jobs.forEach((i, k) => { sum[A.order[i]] += work[k]; });
    // cost[k][s]: what one piece of job k placed in slot s must at least cost.
    const cost = jobs.map((i, k) => {
      const c = new Float64Array(S), o = A.order[i], h = path.head[i];
      for (let s = 0; s < S; s++) {
        const from = Math.max(t0 + s * D, h);
        c[s] = h >= t0 + (s + 1) * D ? Infinity : Math.max(path.fee[o], feeAt(st, o, from + path.after[i])) / sum[o];
      }
      return c;
    });
    // Price of sending one piece out instead, spread over the whole job.
    const away = jobs.map((i) => (P.outG === A.g[i] ? st.out.rate * D * A.work[i] / (A.same[i] + A.work[i]) + path.fee[A.order[i]] / sum[A.order[i]] : Infinity));
    const covered = new Set(jobs.map((i) => A.order[i]));
    let rest = 0;
    for (let o = 0; o < P.N; o++) if (!covered.has(o)) rest += path.fee[o];
    const lam = new Float64Array(S), load = new Float64Array(S), keys = new Float64Array(S), sorted = new Float64Array(S);
    let top = 0;
    for (let it = 0; it < iters; it++) {
      load.fill(0); let v = 0;
      for (let k = 0; k < jobs.length; k++) {
        const c = cost[k]; let need = work[k];
        // Cheapest slots at current prices; a job fills at most one machine at a time.
        // Sorting plain numbers finds the price limit, then one pass takes the slots.
        for (let s = 0; s < S; s++) keys[s] = c[s] + lam[s];
        sorted.set(keys); sorted.sort();
        const lim = Math.min(sorted[Math.min(S, Math.ceil(need)) - 1], away[k]);
        for (let s = 0; s < S && need > 1e-9; s++) if (keys[s] < lim) { const q = Math.min(1, need); v += q * keys[s]; load[s] += q; need -= q; }
        if (lim < away[k] && lim < Infinity) for (let s = 0; s < S && need > 1e-9; s++) if (keys[s] === lim) { const q = Math.min(1, need); v += q * lim; load[s] += q; need -= q; }
        if (need > 1e-9 && away[k] < Infinity) v += need * away[k];
      }
      for (let s = 0; s < S; s++) v -= lam[s] * cap[s];
      if (v > top) top = v;
      let g2 = 0;
      for (let s = 0; s < S; s++) { const g = load[s] - cap[s]; if (g > 0 || lam[s] > 0) g2 += g * g; }
      if (!g2) break;
      const step = (Math.max(top, 200) * 1.15 - v + 50) / g2 * Math.pow(0.985, it);
      for (let s = 0; s < S; s++) lam[s] = Math.max(0, lam[s] + step * (load[s] - cap[s]));
    }
    best = Math.max(best, top + rest);
  }
  return best;
}
// Even with endless machines, an order cannot finish before its own steps do.
function pathBound(st, P = compile(st)) {
  const { A } = P, head = new Float64Array(P.n), after = new Float64Array(P.n), fee = new Float64Array(P.N), fin = new Float64Array(P.N);
  const order = topo(P);
  for (const i of order) {
    const f = st.fixed[i];
    let h = f ? f.end : P.ready0[i];
    if (!f) {
      for (const p of P.ops[i].pre) if (!st.fixed[p]) h = Math.max(h, head[p] + A.same[p] + A.work[p] + MOVE);
      if (P.outG !== A.g[i]) h = Math.max(h, Math.min(...P.inGroup[A.g[i]].map((m) => P.machineFree0[m])));
    }
    head[i] = h;
    const e = f ? f.end : h + (P.outG === A.g[i] ? Math.min(A.same[i] + A.work[i], A.work[i]) : A.same[i] + A.work[i]);
    if (e > fin[A.order[i]]) fin[A.order[i]] = e;
  }
  for (const i of order.slice().reverse()) for (const j of P.succ[i]) if (!st.fixed[j]) after[i] = Math.max(after[i], MOVE + A.same[j] + A.work[j] + after[j]);
  let total = 0;
  for (let o = 0; o < P.N; o++) total += fee[o] = feeAt(st, o, fin[o]);
  // `after` is measured from the start of a piece, so it leaves the piece itself out.
  return { head, after, fee, total };
}

// ---------------------------------------------------------------- the ways out
export const OVERTIME_MIN = 120, OVERTIME_RATE = 58; // two extra hours a night, dollars per person-hour
const OUT_FEE = 1500, OUT_RATE = 1.9; // what a partner shop charges to start, and its price per minute of work

export const outRate = (g) => GROUPS[g].out / GROUPS[g].run * OUT_RATE;

// Each lever changes the real problem and has a price. Nothing is assumed about
// the result: every one is planned from scratch.
export function levers(st, hit) {
  const wall = st.cal.wall(st.t), today = Math.floor(wall / DAY), friday = today - (today % 7) + 4;
  const nights = Math.max(0, friday - today + 1);
  const list = [{ id: 'reshuffle', name: 'Reorder the work', say: 'Same people, same hours, smarter order.', spend: 0, apply: (s) => s }];
  if (nights > 0 && !st.cal.extra) list.push({
    id: 'overtime', name: 'Stay two hours later', say: `Two extra hours each night until Friday.`,
    spend: nights * (OVERTIME_MIN / 60) * SEATS.length * OVERTIME_RATE,
    apply: (s) => recalendar(s, { from: today, to: friday, minutes: OVERTIME_MIN }),
  });
  if (hit.kind === 'machine') {
    const g = GROUPS[MACHINES[hit.m].g];
    if ((hit.hours ?? g.repair) > g.rushH) list.push({
      id: 'rush', name: 'Pay for a rush repair', say: `Fixed in ${g.rushH} hours instead of ${hit.hours ?? g.repair}.`, spend: g.rush,
      apply: (s) => { const c = { ...s, machineUp: s.machineUp.slice() }; c.machineUp[hit.m] = Math.min(c.machineUp[hit.m], s.cal.work(wall + g.rushH * 60)); return c; },
    });
    list.push({
      id: 'outside', name: 'Use a shop nearby', say: `A partner shop does some of the ${g.name.toLowerCase()} work.`, spend: OUT_FEE,
      apply: (s) => ({ ...s, out: { g: MACHINES[hit.m].g, lead: 360, rate: outRate(MACHINES[hit.m].g) }, machineUp: s.machineUp.slice() }),
    });
  }
  if (hit.kind === 'delivery') {
    const l = st.lots[hit.lot];
    list.push({
      id: 'second', name: 'Buy from a second supplier', say: 'Costs more, arrives tomorrow morning.', spend: 1200 + Math.round(l.qty * 34),
      apply: (s) => ({ ...s, lots: s.lots.map((x, i) => (i === hit.lot ? { ...x, wall: Math.min(x.wall, (today + 1) * DAY + 480), id: x.id + 'B', from: 'second supplier' } : x)) }),
    });
  }
  if (hit.kind === 'person') list.push({
    id: 'temp', name: 'Bring in a temp', say: `A qualified ${['machinist', 'technician', 'assembler'][SEATS[hit.s].skill]} starts in four hours.`, spend: 2600,
    apply: (s) => { const c = { ...s, seatUp: s.seatUp.slice() }; c.seatUp[hit.s] = Math.min(c.seatUp[hit.s], s.cal.work(wall + 240)); return c; },
  });
  // A customer asked for something: answer with the first date that hurts nobody else.
  const k = asked(st, hit);
  if (k >= 0) list.push({
    id: 'later', name: 'Offer another date', say: 'The first date that makes nobody else late.', spend: 0,
    apply: (s) => ({ ...s, orders: s.orders.map((o, i) => (i === k ? { ...o, due: o.was ?? o.due + 14 * DAY } : o)) }),
    after: (s, plan) => {
      const o = s.orders[k], first = truckAfter(s.cal.end(plan.fin[k])), due = o.was ? Math.min(o.was, first) : first;
      return { st: { ...s, orders: s.orders.map((x, i) => (i === k ? { ...x, due } : x)) }, name: due === o.was ? 'Keep the old date' : `Offer ${soon(due, s.cal.wall(s.t))}` };
    },
  });
  return list;
}
// Some levers can only be named once the plan is known.
export const pull = (lever, st, plan) => (lever.after ? lever.after(st, plan) : { st, name: lever.name });

// Change opening hours from now on, keeping clock times of everything already known.
export function recalendar(s, extra) {
  const cal = calendar(extra), back = (x) => cal.work(s.cal.wall(x));
  return { ...s, cal, windows: s.windows.map((w) => ({ ...w, a: w.a > s.t ? back(w.a) : w.a, b: w.b > s.t ? back(w.b) : w.b })), machineUp: s.machineUp.map((x) => (x > s.t ? back(x) : x)), seatUp: s.seatUp.map((x) => (x > s.t ? back(x) : x)) };
}

// The same rough week, `runs` times over: jobs take longer or shorter than
// planned and machines jam. The plan's priorities stay; the clock does not.
export function stress(st, prio, { runs = 100, seed = 99, bias = 240 } = {}) {
  const r = rng(seed), out = [];
  for (let k = 0; k < runs; k++) {
    const f = st.ops.map(() => { const u = r() + r() + r() - 1.5; return 1 + u * 0.12 + (r() < 0.04 ? 0.35 : 0); });
    out.push(run(compile(st, (i) => f[i]), prio, { bias }).cost);
  }
  return out.sort((a, b) => a - b);
}

// What happens if nobody replans: every machine keeps its printed list.
export function doNothing(st, plan) { const lock = lockFrom(st, plan); return run(compile(st), lock.turn, { full: true, lock }); }

// Plan the week with one lever pulled. `committed` is outside work that was
// already approved earlier, so it isn't charged or signed for twice.
export function solveLever(st, lv, { budget = 1400, seed = 7, onStep = null, committed = 0 } = {}) {
  const s = lv.apply(st), r = search(s, { budget, seed, onStep }), extra = lv.spend - committed;
  const { st: state, name } = pull(lv, s, r.res);
  return {
    id: lv.id, name, say: lv.say, tried: r.tried, lever: lv.spend, spend: r.res.outCost + extra, fees: r.res.fees, late: r.res.late,
    total: r.res.cost + extra, floor: Math.min(r.res.cost, lowerBound(s)) + extra, state, plan: r.res, prio: r.prio, bias: r.bias,
  };
}
// Paying a partner shop and then sending it nothing is not a way out.
export const useful = (o) => o.id !== 'outside' || o.plan.outCost > 0;
export const rank = (options) => options.sort((a, b) => a.total - b.total || a.spend - b.spend);

// Everything the screen needs after something breaks, on one thread. The demo
// runs the same steps with one background thread per lever (see plan-pool.js).
export function solve(st, plan, hit, opt = {}) {
  const options = rank(levers(st, hit).map((lv) => solveLever(st, lv, opt)).filter(useful));
  return { nothing: doNothing(st, plan), options, tried: options.reduce((s, o) => s + o.tried, 0) };
}
