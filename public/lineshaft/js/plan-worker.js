// One lever, planned on a background thread so the 3D floor never stutters.
import { levers, solveLever, stress } from './planner.js';
import { pack, unpack } from './engine.js';

onmessage = ({ data }) => {
  const st = unpack(data.st), lv = levers(st, data.hit).find((l) => l.id === data.lever);
  const o = solveLever(st, lv, {
    budget: data.budget, committed: data.committed,
    onStep: (x) => postMessage({ step: { ...x, best: x.best + lv.spend - data.committed } }),
  });
  // The same plan in 100 rough weeks: what it costs in the middle one and in a bad one.
  const rough = stress(o.state, o.prio, { runs: 100, bias: o.bias }).map((x) => x + lv.spend - data.committed);
  postMessage({ done: { ...o, state: pack(o.state), rough: { mid: rough[50], bad: rough[90] } } });
};
