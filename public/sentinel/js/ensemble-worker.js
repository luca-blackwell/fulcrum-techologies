// Background thread for the fire ensemble. It gets the terrain grid and the
// 100 sets of conditions, runs the fire model for each and sends back counts.
import { setGrid, G } from './terrain.js';
import { arrivalMap } from './fire.js';
import { accumulate } from './ensemble.js';
import { IGNITION } from './fire.js';

self.onmessage = ev => {
  const { gh, members, ign } = ev.data; // ign: optional ignition point (the How it's built lab)
  setGrid(gh);
  const acc = { hits: new Uint16Array(G * G), sum: new Float32Array(G * G), pine: [] };
  members.forEach((m, k) => {
    accumulate(acc, arrivalMap({ from: m.from, mph: m.mph }, ign || IGNITION, m.dead).arr, m);
    if (k % 2 === 1 || k === members.length - 1) self.postMessage({ type: 'progress', k: k + 1, n: members.length });
  });
  self.postMessage({ type: 'done', hits: acc.hits, sum: acc.sum, pine: acc.pine, n: members.length }, [acc.hits.buffer, acc.sum.buffer]);
};
