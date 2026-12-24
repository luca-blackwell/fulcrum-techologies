// Draws the training pictures in a real browser and saves them as raw bytes.
//   node photo-data.mjs out.bin sheet.jpg
import { writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = readFileSync(new URL('../../public/corva/js/ai/scenes.js', import.meta.url));
const srv = createServer((q, r) => { r.setHeader('content-type', q.url.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(q.url.endsWith('.js') ? src : '<body>'); }).listen(0);
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 780 } });
await p.goto(`http://localhost:${srv.address().port}/`);
const make = (seed, n) => p.evaluate(async ([seed, n]) => {
  const S = await import('/scenes.js'); let s = seed; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const c = document.createElement('canvas'); c.width = 480; c.height = 360; const g = c.getContext('2d', { willReadFrequently: true }); let out = '';
  for (let i = 0; i < n; i++) { const k = i % S.KINDS.length; S.draw(g, S.KINDS[k], r); const x = S.pixels(c); out += String.fromCharCode(k); for (const v of x) out += String.fromCharCode(Math.max(0, Math.min(255, Math.round((v + 0.5) * 255)))); } return btoa(out);
}, [seed, n]);
if (process.argv[3]) { await p.evaluate(async () => { const S = await import('/scenes.js'); document.body.style.cssText = 'margin:0;display:grid;grid-template-columns:repeat(8,160px)'; let s = 99; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; for (let j = 0; j < 4; j++) for (const k of S.KINDS) { const c = document.createElement('canvas'); c.width = 480; c.height = 360; c.style.width = '160px'; S.draw(c.getContext('2d'), k, r); document.body.append(c); } }); await p.screenshot({ path: process.argv[3], type: 'jpeg', clip: { x: 0, y: 0, width: 1280, height: 490 } }); }
if (process.argv[2] !== '-') { const parts = []; for (let i = 0; i < 24; i++) parts.push(Buffer.from(await make(1000 + i * 7919, 400), 'base64')); writeFileSync(process.argv[2], Buffer.concat(parts)); }
await b.close(); srv.close();
