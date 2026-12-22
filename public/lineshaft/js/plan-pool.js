// Plans every way out at the same time, one background thread each.
import { levers, doNothing, rank, useful, solveLever } from './planner.js';
import { pack, unpack } from './engine.js';

export async function solveAll(st, plan, hit, { budget = 1400, onStep = null, committed = 0 } = {}) {
  const list = levers(st, hit), sent = pack(st), tried = list.map(() => 0), best = list.map(() => Infinity), t0 = performance.now();
  const step = (k, x) => { tried[k] = x.tried; best[k] = Math.min(best[k], x.best); onStep?.({ tried: tried.reduce((a, b) => a + b, 0), total: budget * list.length, best: Math.min(...best) }); };
  const one = (lv, k) => new Promise((res) => {
    const local = () => { const o = solveLever(st, lv, { budget: Math.min(budget, 400), committed }); step(k, { tried: o.tried, best: o.total }); res(o); };
    let w;
    try { w = new Worker(new URL('./plan-worker.js', import.meta.url), { type: 'module' }); } catch { return local(); }
    w.onmessage = ({ data }) => {
      if (data.step) return step(k, data.step);
      w.terminate(); tried[k] = data.done.tried;
      res({ ...data.done, state: unpack(data.done.state) });
    };
    // Very old browsers cannot run module workers: plan here instead, a little smaller.
    w.onerror = () => { w.terminate(); local(); };
    w.postMessage({ st: sent, hit, lever: lv.id, budget, committed });
  });
  const options = rank((await Promise.all(list.map(one))).filter(useful));
  return { nothing: doNothing(st, plan), options, tried: tried.reduce((a, b) => a + b, 0), ms: performance.now() - t0 };
}
