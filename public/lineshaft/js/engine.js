// The factory engine. A plan is a pure function of
//   (orders, deliveries, priorities, what has already happened).
// It walks the week event by event: a job starts only when a machine, a
// qualified person and the parts are all free at the same moment.
import { GROUPS, G, MACHINES, SEATS, ROUTE, ITEMS, MODELS } from './data.js';

export const MOVE = 12;      // minutes to move a pallet between two machines
const DAY = 1440, OPEN = 360, LEN = 960, SAT = 480; // open 6 AM to 10 PM, Monday to Friday
export const NM = MACHINES.length;       // index of the outside shop, when used

// ---------------------------------------------------------------- calendar
// Work happens in "open minutes". The calendar converts them to clock time.
export function calendar(extra = null) {
  const days = [];
  let w = 0;
  for (let d = 0; d < 70; d++) {
    const sat = d % 7 === 5 && extra?.sat && d >= extra.from; // a Saturday shift, when there is one
    if (d % 7 > 4) { if (sat) { days.push({ d, w, wall: d * DAY + OPEN, len: SAT }); w += SAT; } continue; }
    const add = extra?.minutes && d >= extra.from && d <= extra.to ? extra.minutes : 0;
    days.push({ d, w, wall: d * DAY + OPEN, len: LEN + add });
    w += LEN + add;
  }
  const find = (x, end) => {
    let lo = 0, hi = days.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (end ? days[m].w < x : days[m].w <= x) lo = m; else hi = m - 1; }
    return days[lo];
  };
  return {
    days, extra,
    wall(x) { const k = find(x, false); return k.wall + (x - k.w); },
    // The clock time at which work ending at x is finished (10 PM, not 6 AM next day).
    end(x) { const k = find(x, true); return k.wall + (x - k.w); },
    work(wall) {
      for (const k of days) { if (wall < k.wall) return k.w; if (wall < k.wall + k.len) return k.w + wall - k.wall; }
      return w;
    },
  };
}

// ---------------------------------------------------------------- problem
export function buildOps(orders, tweak = null) {
  const ops = [];
  orders.forEach((o, oi) => {
    const base = ops.length, k = MODELS[o.model].k;
    ROUTE.forEach((r, ri) => {
      const g = G[r.g], gr = GROUPS[g];
      const f = tweak && tweak.run[g] && (tweak.model == null || tweak.model === o.model) ? tweak.run[g] : 1;
      const mats = [];
      for (const it of [r.item, r.item2]) if (it) mats.push(ITEMS.findIndex((x) => x.id === it));
      ops.push({ order: oi, step: ri, part: r.part, g, skill: gr.skill, setup: gr.setup, same: gr.same, unit: gr.run * k * f, qty: o.qty, from: 0, fam: o.model * 100 + ri, pre: r.pre.map((p) => base + p), mats });
    });
  });
  return ops;
}

// State of the factory at a moment: what is done or running, and what is blocked.
export function freshState(orders, lots, cal = calendar(), tweak = null) {
  const ops = buildOps(orders, tweak);
  return {
    t: 0, orders, ops, lots, cal,
    fixed: ops.map(() => null),
    machineUp: new Array(NM + 1).fill(0),  // machine unavailable before this minute
    seatUp: SEATS.map(() => 0),
    windows: [],                            // { m, a, b } planned repairs: machine m rests from a to b
    out: null,                              // { g } when the outside shop takes a kind of work
  };
}

// Flatten a state into arrays once, then try thousands of priority lists on it.
export function compile(st, noise = null) {
  const { ops, orders, lots, cal } = st, n = ops.length, N = orders.length;
  // What-ifs can add machines (st.moreM, a list of groups) and people (st.moreS,
  // a list of trades). They sit after the outside shop, so nothing renumbers.
  const moreM = st.moreM || [], moreS = st.moreS || [], K = NM + 1 + moreM.length;
  const release = orders.map((o) => cal.work(o.release));
  const todo = [];
  for (let i = 0; i < n; i++) if (!st.fixed[i]) todo.push(i);
  const succ = ops.map(() => []);
  ops.forEach((o, i) => o.pre.forEach((p) => succ[p].push(i)));
  const lotW = lots.map((l) => cal.work(l.wall));
  const byItem = ITEMS.map((_, it) => lots.map((l, i) => i).filter((i) => lots[i].item === it).sort((a, b) => lotW[a] - lotW[b]));
  // Parts already used by jobs that have started.
  const left0 = lots.map((l) => l.qty);
  const machineFree0 = [...st.machineUp, ...moreM.map(() => 0)], last0 = new Array(K).fill(-1), seatFree0 = [...st.seatUp, ...moreS.map(() => 0)];
  const lastEnd = new Array(K).fill(-1), wait0 = new Int16Array(n), ready0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const f = st.fixed[i];
    if (!f) continue;
    if (f.use) for (const [l, q] of f.use) left0[l] -= q;
    if (f.m <= NM) {
      machineFree0[f.m] = Math.max(machineFree0[f.m], f.end);
      if (f.end > lastEnd[f.m]) { lastEnd[f.m] = f.end; last0[f.m] = ops[i].fam; }
    }
    if (f.s >= 0) seatFree0[f.s] = Math.max(seatFree0[f.s], f.end);
  }
  for (const i of todo) {
    let r = Math.max(st.t, release[ops[i].order], ops[i].hold || 0);
    for (const p of ops[i].pre) { const f = st.fixed[p]; if (f) r = Math.max(r, f.end + (ops[i].cont === p ? 0 : MOVE)); else wait0[i]++; }
    ready0[i] = r;
  }
  const inGroup = GROUPS.map((_, g) => [...MACHINES.map((m, i) => i).filter((i) => MACHINES[i].g === g), ...moreM.map((x, i) => (x === g ? NM + 1 + i : -1)).filter((i) => i >= 0)]);
  const seatsOf = [0, 1, 2].map((k) => [...SEATS.map((s) => s.i).filter((i) => SEATS[i].skill === k), ...moreS.map((x, i) => (x === k ? SEATS.length + i : -1)).filter((i) => i >= 0)]);
  const rest = GROUPS.map((_, g) => (st.windows || []).some((w) => MACHINES[w.m].g === g)), windows = (st.windows || []).slice().sort((a, b) => a.a - b.a);
  const int = (f) => Int32Array.from(ops, f), flt = (f) => Float64Array.from(ops, f);
  // The rest of a job that was cut short already has its parts, so it takes none.
  const A = {
    g: int((o) => o.g), skill: int((o) => o.skill), order: int((o) => o.order), qty: int((o) => o.qty), fam: int((o) => o.fam),
    i1: int((o) => (o.cont != null ? -1 : o.mats[0] ?? -1)), i2: int((o) => (o.cont != null ? -1 : o.mats[1] ?? -1)),
    setup: flt((o) => o.setup), same: flt((o) => o.same), work: flt((o) => o.unit * o.qty),
  };
  const cum = byItem.map((l) => { let c = 0; return l.map((k) => (c += left0[k])); }), cumW = byItem.map((l) => l.map((k) => lotW[k]));
  return { st, ops, orders, n, N, todo, succ, A, lotW, byItem, cum, cumW, left0, machineFree0, last0, seatFree0, wait0, ready0, inGroup, seatsOf, skillOf: GROUPS.map((g) => g.skill), outG: st.out ? st.out.g : -1, release, noise, rest, windows };
}

// Late fees, in dollars, for an order that leaves the building at open minute x.
export const feeAt = (st, oi, x) => { const o = st.orders[oi]; return Math.max(0, st.cal.end(x) - o.due) / DAY * o.pen; };

// ---------------------------------------------------------------- run one plan
// prio[op]: higher goes first when two jobs want the same machine or person.
// lock: { m: machine per op, seq: jobs per machine } keeps the printed plan.
// This is the inner loop the planner calls thousands of times, so it works on
// flat arrays and allocates nothing per job.
export function run(P, prio, { full = false, lock = null, bias = 240 } = {}) {
  const { ops, n, todo, st, A } = P;
  const start = new Float64Array(n), end = new Float64Array(n), mach = new Int16Array(n).fill(-1), seat = new Int16Array(n).fill(-1);
  const mf = P.machineFree0.slice(), last = P.last0.slice(), sf = P.seatFree0.slice();
  const wait = P.wait0.slice(), rdy = P.ready0.slice(), taken = new Float64Array(ITEMS.length);
  const left = full ? P.left0.slice() : null, use = full ? new Array(n).fill(null) : null;
  for (let i = 0; i < n; i++) { const f = st.fixed[i]; if (f) { start[i] = f.start; end[i] = f.end; mach[i] = f.m; seat[i] = f.s; if (full) use[i] = f.use; } }
  const ready = new Int32Array(todo.length + 1);
  let nr = 0, done = 0, outCost = 0;
  for (const i of todo) if (!wait[i]) ready[nr++] = i;
  const ptr = lock ? new Int32Array(NM + 1) : null;
  const seatMin = [0, 0, 0], gMin = new Float64Array(GROUPS.length);
  // The minute the shelf can cover q more of an item.
  const shelf = (it, q) => { const c = P.cum[it], w = P.cumW[it], need = taken[it] + q; for (let k = 0; k < c.length; k++) if (c[k] >= need) return w[k]; return Infinity; };
  // The first moment from t that machine m has d minutes clear of planned repairs.
  const took = (i, m) => { const d = (last[m] === A.fam[i] ? A.same[i] : A.setup[i]) + A.work[i]; return P.noise ? d * P.noise(i) : d; };
  const clear = (m, t, d) => { for (const w of P.windows) if (w.m === m && t < w.b && t + d > w.a) t = w.b; return t; };
  while (nr) {
    for (let k = 0; k < 3; k++) { let v = Infinity; const l = P.seatsOf[k]; for (let s = 0; s < l.length; s++) if (sf[l[s]] < v) v = sf[l[s]]; seatMin[k] = v; }
    if (!lock) for (let g = 0; g < gMin.length; g++) { let v = Infinity; const l = P.inGroup[g]; for (let s = 0; s < l.length; s++) if (mf[l[s]] < v) v = mf[l[s]]; gMin[g] = Math.max(v, seatMin[P.skillOf[g]]); }
    let best = -1, bestT = Infinity, bestP = -Infinity, bestOut = false;
    for (let r = 0; r < nr; r++) {
      const i = ready[r], g = A.g[i];
      let t = rdy[i], out = false;
      if (lock) {
        const m = lock.m[i];
        if (lock.seq[m][ptr[m]] !== i) continue;
        if (mf[m] > t) t = mf[m];
        if (seatMin[A.skill[i]] > t) t = seatMin[A.skill[i]];
      } else if (P.outG === g) {
        const f = Math.max(mf[NM], t), own = Math.max(gMin[g], t);
        if (f + st.out.lead + bias < own) { t = f; out = true; } else t = own;
      } else if (gMin[g] > t) t = gMin[g];
      if (t > bestT) continue;
      if (A.i1[i] >= 0) { const a = shelf(A.i1[i], A.qty[i]); if (a > t) t = a; if (A.i2[i] >= 0) { const b = shelf(A.i2[i], A.qty[i]); if (b > t) t = b; } }
      if (P.rest[g] && !out) {
        if (lock) { const m = lock.m[i]; if (m !== NM) t = clear(m, t, took(i, m)); }
        else { let v = Infinity; for (const c of P.inGroup[g]) v = Math.min(v, clear(c, Math.max(t, mf[c]), took(i, c))); t = v; }
      }
      if (t < bestT || (t === bestT && prio[i] > bestP)) { best = r; bestT = t; bestP = prio[i]; bestOut = out; }
    }
    if (best < 0 || bestT === Infinity) break;
    const i = ready[best], g = A.g[i];
    ready[best] = ready[--nr];
    let m = NM;
    if (lock) m = lock.m[i];
    else if (!bestOut) {
      // Of the machines that are free, prefer one already set up for this model.
      m = -1;
      for (const c of P.inGroup[g]) if (mf[c] <= bestT && (!P.rest[g] || clear(c, bestT, took(i, c)) === bestT) && (m < 0 || (last[c] === A.fam[i] && last[m] !== A.fam[i]) || (last[c] !== A.fam[i] && last[m] !== A.fam[i] && mf[c] > mf[m]))) m = c;
    }
    const d = took(i, m);
    start[i] = bestT; end[i] = bestT + d; mach[i] = m;
    if (lock) ptr[m]++;
    if (A.i1[i] >= 0) {
      taken[A.i1[i]] += A.qty[i]; if (A.i2[i] >= 0) taken[A.i2[i]] += A.qty[i];
      if (full) for (const it of ops[i].mats) {
        let q = A.qty[i];
        for (const l of P.byItem[it]) { if (!left[l]) continue; const k = Math.min(q, left[l]); left[l] -= k; q -= k; (use[i] ||= []).push([l, k]); if (!q) break; }
      }
    }
    last[m] = A.fam[i];
    if (m === NM) { mf[NM] = bestT + d * 0.5; end[i] = bestT + d + st.out.lead; outCost += A.work[i] * st.out.rate; }
    else {
      mf[m] = end[i];
      // Take the person who has been free the shortest: keeps crews together.
      let s = -1, sv = -1;
      for (const c of P.seatsOf[A.skill[i]]) if (sf[c] <= bestT && sf[c] > sv) { sv = sf[c]; s = c; }
      seat[i] = s; sf[s] = end[i];
    }
    const su = P.succ[i];
    for (let k = 0; k < su.length; k++) {
      const j = su[k], a = end[i] + MOVE;
      if (a > rdy[j]) rdy[j] = a;
      if (--wait[j] === 0) ready[nr++] = j;
    }
    done++;
  }
  if (done < todo.length) return { cost: Infinity, fees: Infinity, late: P.N, stuck: true };
  // An order is finished when its last step (packing) is.
  const fin = new Float64Array(P.N);
  for (let i = 0; i < n; i++) if (end[i] > fin[A.order[i]]) fin[A.order[i]] = end[i];
  let fees = 0, late = 0;
  for (let k = 0; k < P.N; k++) { const f = feeAt(st, k, fin[k]); if (f > 0) { fees += f; late++; } }
  const res = { fees, late, outCost, cost: fees + outCost, fin };
  if (full) Object.assign(res, { start, end, mach, seat, use });
  return res;
}

// ---------------------------------------------------------------- time passes
// Freeze everything that has started by minute t and carry on from there.
// hit: { m } machine stops, { s } person leaves; their running job is split into
// the part that is done and the part that still has to be made somewhere.
export function advance(st, plan, t, hit = null) {
  const ops = st.ops.map((o) => ({ ...o, pre: o.pre.slice() }));
  const fixed = ops.map((o, i) => (plan.start[i] < t ? { start: plan.start[i], end: plan.end[i], m: plan.mach[i], s: plan.seat[i], use: plan.use[i] } : null));
  const n = ops.length;
  if (hit) for (let i = 0; i < n; i++) {
    const f = fixed[i];
    if (!f || f.end <= t || !((hit.m != null && f.m === hit.m) || (hit.s != null && f.s === hit.s))) continue;
    const o = ops[i], worked = f.end - f.start, share = (t - f.start) / worked;
    const made = Math.max(0, Math.min(o.qty - 1, Math.floor(o.qty * share)));
    const rest = { ...o, qty: o.qty - made, from: o.from + made, pre: [i], cont: i };
    for (const q of ops) q.pre = q.pre.map((p) => (p === i ? n + (ops.length - n) : p));
    o.qty = made; f.end = t; f.cut = true;
    ops.push(rest); fixed.push(null);
  }
  return { ...st, t, ops, fixed, machineUp: st.machineUp.slice(), seatUp: st.seatUp.slice() };
}

// Keep the printed plan: same machines, same sequence, everything just slips.
export function lockFrom(st, plan) {
  const m = new Int16Array(st.ops.length), seq = Array.from({ length: NM + 1 }, () => []);
  const at = new Float64Array(st.ops.length);
  const jobs = new Array(NM).fill(0);
  st.ops.forEach((o, i) => { if (!st.fixed[i] && i < plan.start.length) jobs[plan.mach[i]]++; });
  st.ops.forEach((o, i) => {
    const known = i < plan.start.length, src = !known && o.cont != null ? o.cont : i;
    if (src < plan.start.length) { m[i] = plan.mach[src]; at[i] = src === i ? plan.start[i] : st.t; return; }
    // Work nobody planned for goes to the end of the shortest list.
    let to = -1; MACHINES.forEach((x, k) => { if (x.g === o.g && (to < 0 || jobs[k] < jobs[to])) to = k; });
    m[i] = to; at[i] = Infinity; jobs[to]++;
  });
  st.ops.forEach((o, i) => { if (!st.fixed[i]) seq[m[i]].push(i); });
  seq.forEach((a) => a.sort((x, y) => (at[x] === at[y] ? x - y : at[x] - at[y])));
  // When two jobs want the same person, the one planned first goes first.
  return { m, seq, turn: at.map((x) => -Math.min(x, 1e9)) };
}

// States cross to the planner's background threads as plain data.
export const pack = (st) => ({ ...st, cal: st.cal.extra });
export const unpack = (o) => ({ ...o, cal: calendar(o.cal) });
