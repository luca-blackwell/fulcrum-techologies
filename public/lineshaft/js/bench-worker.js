// The slow sums behind the screens, on a background thread. See bench.js.
import { quote } from './quote.js';
import { whatIf } from './whatif.js';
import { weigh } from './service.js';
import { odds, safer, around } from './lists.js';
import { pack, unpack } from './engine.js';

const back = (s) => { const r = { ...s, st: unpack(s.st) }; r.alt = r; return r; };
const DO = {
  quote: ({ s, t, ask }, step) => quote(back(s), t, ask, step),
  whatif: ({ s, ask, base }) => whatIf(back(s), ask, { base }),
  weigh: ({ s, t, m }, step) => weigh(back(s), t, m, step),
  odds: ({ st, book, runs }) => odds(unpack(st), book, { runs }),
  safer: ({ st, book }, step) => { const s = unpack(st), r = safer(s, book, { onStep: step }); return { ...r, was: odds(s, book), odds: odds(s, { ...book, seq: r.seq }) }; },
  around: ({ st, seq, turn, i, m, before }, step) => around(unpack(st), seq, turn, i, m, before, { budget: 900, onStep: step }),
};
export { DO, pack };
if (typeof document === 'undefined' && typeof postMessage === 'function') onmessage = ({ data }) => postMessage({ done: DO[data.job](data.arg, (step) => postMessage({ step })) });
