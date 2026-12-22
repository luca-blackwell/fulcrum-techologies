// Working with the printed lists: which jobs each machine does and in which
// order. Used when a person moves a job, and to make a plan safer.
import { MACHINES } from './data.js';
import { compile, run, lockFrom, NM } from './engine.js';
import { rng } from './util.js';

// The lists of a plan, and `turn`: who goes first when two jobs want one person.
export const listsOf = (st, plan) => lockFrom(st, plan);
const toLock = (st, seq) => { const m = new Int16Array(st.ops.length); seq.forEach((l, k) => { for (const i of l) m[i] = k; }); return { m, seq }; };
export const follow = (st, seq, turn) => run(compile(st), turn, { full: true, lock: toLock(st, seq) });

// Do these lists hold every open job exactly once, on a machine that can do it?
export function fits(st, plan, seq) {
  if (!Array.isArray(seq) || seq.length !== NM + 1 || !seq.every(Array.isArray)) return false;
  const seen = new Set(); let open = 0;
  for (const f of st.fixed) if (!f) open++;
  for (let k = 0; k <= NM; k++) for (const i of seq[k]) {
    if (!Number.isInteger(i) || i < 0 || i >= st.ops.length || st.fixed[i] || seen.has(i)) return false;
    // Work at the partner shop was paid for by the job, so it stays there.
    if (k === NM ? plan.mach[i] !== NM : MACHINES[k].g !== st.ops[i].g || plan.mach[i] === NM) return false;
    seen.add(i);
  }
  return seen.size === open;
}

// Put job i on machine m, before job `before` (or last when that is null).
export function moved(seq, i, m, before) {
  const out = seq.map((l) => l.filter((x) => x !== i)), at = before == null ? -1 : out[m].indexOf(before);
  out[m].splice(at < 0 ? out[m].length : at, 0, i);
  return out;
}

// Search near the given lists. cost(seq) prices them; keep(seq) can veto.
export function improve(st, seq, { budget = 500, seed = 3, cost, keep = () => true, onStep = null }) {
  const r = rng(seed), open = []; seq.forEach((l, k) => { if (k < NM) open.push(...l); });
  const peers = MACHINES.map((x) => MACHINES.map((y, k) => (y.g === x.g ? k : -1)).filter((k) => k >= 0));
  let cur = seq, now = cost(seq), best = cur, low = now, T = Math.max(20, now * 0.05); const first = now, cool = Math.pow(0.01, 1 / budget);
  for (let n = 1; n <= budget && open.length && low > 0.5; n++) {
    const i = open[(r() * open.length) | 0], from = cur.findIndex((l) => l.includes(i)), at = cur[from].indexOf(i), to = r() < 0.75 ? from : peers[from][(r() * peers[from].length) | 0];
    const step = 1 + ((r() * r() * 7) | 0), next = cur.slice(); next[from] = cur[from].filter((x) => x !== i);
    const list = next[to].slice(), pos = to === from ? at + (r() < 0.6 ? -step : step) : Math.round(at / Math.max(1, cur[from].length) * list.length) + ((r() * 5) | 0) - 2;
    list.splice(Math.max(0, Math.min(list.length, pos)), 0, i); next[to] = list;
    if (keep(next)) { const c = cost(next); if (c <= now || r() < Math.exp((now - c) / T)) { cur = next; now = c; if (c < low - 1e-6) { low = c; best = next; } } }
    T *= cool; if (onStep && n % 25 === 0) onStep(n / budget);
  }
  return { seq: best, cost: low, first };
}

// ---------------------------------------------------------------- a job moved by hand
// Same lists as before, except for the one move. Everything after it slides.
export function tryMove(st, plan, i, m, before) {
  const { seq: old, turn } = listsOf(st, plan), seq = moved(old, i, m, before), res = follow(st, seq, turn);
  return { seq, turn, res, ok: !res.stuck };
}
// Keep the move, and look for better lists around it.
export function around(st, seq, turn, i, m, before, { budget = 700 } = {}) {
  const P = compile(st);
  const keep = (s) => { const l = s[m], a = l.indexOf(i); return a >= 0 && (before == null || l.indexOf(before) > a || l.indexOf(before) < 0); };
  return improve(st, seq, { budget, keep, cost: (s) => run(P, turn, { lock: toLock(st, s) }).cost });
}

// ---------------------------------------------------------------- uneven weeks
// The same week many times over: jobs take a bit longer or shorter than planned,
// and one in 25 jams. Returns how often each order still makes its truck. `clean`
// counts the weeks where nobody is late who wasn’t going to be late anyway.
export function roughWeek(st, r) { const f = st.ops.map(() => 1 + (r() + r() + r() - 1.5) * 0.12 + (r() < 0.04 ? 0.35 : 0)); return compile(st, (i) => f[i]); }
export function odds(st, { seq, turn }, { runs = 200, seed = 4242 } = {}) {
  const r = rng(seed), lock = toLock(st, seq), made = st.orders.map(() => 0), calm = run(compile(st), turn, { lock }), sure = st.orders.map((o, i) => st.cal.end(calm.fin[i]) <= o.due + 0.5); let cost = 0, clean = 0;
  for (let k = 0; k < runs; k++) {
    const res = run(roughWeek(st, r), turn, { lock }); cost += res.cost; let fine = true;
    st.orders.forEach((o, i) => { if (st.cal.end(res.fin[i]) <= o.due + 0.5) made[i]++; else if (sure[i]) fine = false; }); if (fine) clean++;
  }
  return { runs, sure, on: made.map((x) => x / runs), cost: cost / runs, clean: clean / runs };
}
// Lists that hold up better: judged on thirty uneven weeks at once, then checked
// by the caller on weeks this search never saw.
export function safer(st, { seq, turn }, { budget = 2200, weeks = 30, onStep = null } = {}) {
  const r = rng(77), P0 = compile(st), P = Array.from({ length: weeks }, () => roughWeek(st, r)), base = run(P0, turn, { lock: toLock(st, seq) }).cost;
  const cost = (s) => { const lock = toLock(st, s), calm = run(P0, turn, { lock }).cost; if (calm > base + 500) return Infinity; let c = 0; for (const p of P) c += run(p, turn, { lock }).cost; return c / weeks; };
  return improve(st, seq, { budget, cost, onStep });
}
