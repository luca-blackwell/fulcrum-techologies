// Background thread for the fire ensemble. It gets the terrain grid and the
// 100 sets of conditions, runs the fire model for each, tries the evacuation
// programs against all of them and sends back the results.
import { setGrid, G } from './terrain.js';
import { arrivalMap } from './fire.js';
import { accumulate } from './ensemble.js';
import { IGNITION } from './fire.js';
import { tryAll, waiting } from './evac.js';

self.onmessage = ev => {
  const { gh, members, order, places } = ev.data;
  setGrid(gh);
  const acc = { hits: new Uint16Array(G * G), sum: new Float32Array(G * G), pine: [], town: [], said: [], places };
  members.forEach((m, k) => {
    accumulate(acc, arrivalMap({ from: m.from, mph: m.mph }, IGNITION, m.dead).arr, m);
    if (k % 2 === 1 || k === members.length - 1) self.postMessage({ type: 'progress', k: k + 1, n: members.length });
  });
  // Only the winner's cars are drawn, so only its positions go back.
  const all = tryAll(acc.town, order), best = all.findLast(t => t.kept);
  const waits = waiting(best.run, acc.town, order);
  const trials = all.map(t => ({ ...t, run: { ...t.run, frames: t === best ? t.run.frames : null } }));
  self.postMessage({ type: 'done', trials, waits, said: acc.said, hits: acc.hits, sum: acc.sum, pine: acc.pine, town: acc.town, n: members.length }, [acc.hits.buffer, acc.sum.buffer, ...acc.town.map(m => m.buffer)]);
};
