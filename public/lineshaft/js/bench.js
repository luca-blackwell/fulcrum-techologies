// Runs one of the slow sums in bench-worker.js and hands back a promise with a
// stop() on it. Old browsers without module workers do the sum right here.
import { pack } from './engine.js';

export const bare = (s) => ({ st: pack(s.st), plan: s.plan, spent: s.spent, acts: [], committed: 0, hit: null, until: 0 });
export function work(job, arg, onStep = null) {
  let w = null, over = false, quit;
  const p = new Promise((res, rej) => {
    quit = res;
    const local = async () => { try { const { DO } = await import('./bench-worker.js'); if (!over) res(DO[job](arg, (x) => { if (!over) onStep?.(x); })); } catch (e) { rej(e); } };
    try {
      w = new Worker(new URL('./bench-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { if (over) return; if ('step' in data) onStep?.(data.step); else { over = true; w.terminate(); res(data.done); } };
      w.onerror = () => { w.terminate(); w = null; local(); };
      w.postMessage({ job, arg });
    } catch { local(); }
  });
  // Stopping leaves the promise empty-handed: it resolves to null.
  p.stop = () => { if (!over) { over = true; w?.terminate(); quit(null); } };
  return p;
}
