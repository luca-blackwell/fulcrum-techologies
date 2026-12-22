// Weak spots: break every machine in turn, in a copy of the factory, and see
// what it would cost. Split over a few background threads.
import { MACHINES } from './data.js';
import { strike } from './session.js';
import { levers, search, useful } from './planner.js';
import { pack, unpack } from './engine.js';

const TRIES = 120; // plans per way out; enough for a good estimate

export function exposure(s, t, m) {
  const x = strike(s, t, { kind: 'machine', m }), nothing = x.plan.fees;
  let best = nothing, how = '';
  if (nothing > 1) for (const lv of levers(x.st, x.hit)) {
    const plan = search(lv.apply(x.st), { budget: TRIES }).res, total = plan.cost + lv.spend - x.committed;
    if (useful({ id: lv.id, plan }) && total < best) { best = total; how = lv.name; }
  }
  return { m, nothing, best, how };
}

const bare = ({ st, plan, spent }) => ({ st: pack(st), plan, spent });
export const revive = ({ st, plan, spent }) => { const s = { st: unpack(st), plan, spent, acts: [] }; return { ...s, alt: s }; };

// Calls onOne for each machine as it is worked out. Returns a stop function.
export function scan(s, t, skip, onOne, onDone) {
  const todo = MACHINES.map((_, m) => m).filter((m) => !skip(m)), sent = bare(s), workers = [];
  let left = todo.length, stopped = false;
  const got = (r) => { if (stopped) return; onOne(r); if (!--left) onDone(); };
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  for (let k = 0; k < n; k++) {
    const mine = todo.filter((_, i) => i % n === k);
    const local = () => { const next = () => { if (stopped || !mine.length) return; got(exposure(s, t, mine.shift())); setTimeout(next); }; next(); };
    try {
      const w = new Worker(new URL('./risk-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { mine.splice(mine.indexOf(data.m), 1); got(data); if (!mine.length) w.terminate(); };
      w.onerror = () => { w.terminate(); local(); };
      w.postMessage({ s: sent, t, list: mine }); workers.push(w);
    } catch { local(); }
  }
  if (!left) onDone();
  return () => { stopped = true; workers.forEach((w) => w.terminate()); };
}
