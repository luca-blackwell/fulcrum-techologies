// Lets the three big networks read their pictures once, and saves what they answered for
// the film. Serve public/ first, then: node answers.mjs http://localhost:8098  (needs playwright)
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), b = await chromium.launch(), p = await b.newPage();
await p.goto(`${process.argv[2]}/sentinel/how-its-built/`);
const out = await p.evaluate(async () => {
  const V = await import('/sentinel/js/vision.js'), H = await import('/sentinel/js/how.js'); V.mode.live = true;
  const A = await H.answers(), n = (v, k = 3) => +v.toFixed(k), pack = a => { const top = Math.max(...a, 1e-6); return btoa(String.fromCharCode(...Array.from(a, v => Math.round(Math.max(0, v) / top * 255)))); };
  const tidy = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? n(v) : Array.isArray(v) ? v.map(q => (typeof q === 'number' ? n(q) : q)) : v]));
  return { heat: Array.from(A.heat, s => s && { list: s.list.map(tidy), row: s.row && pack(s.row) }), ridge: A.ridge.map(L => L.map(tidy)), yard: { list: A.yard.list.map(v => n(v, 4)), edges: A.yard.edges.map(pack), seen: Array.from(A.yard.seen, v => n(v, 4)), scores: A.yard.scores.map(s => [s.k, n(s.score, 4)]) } };
});
writeFileSync(new URL('../../public/sentinel/data/answers.json', import.meta.url), JSON.stringify(out)); await b.close();
