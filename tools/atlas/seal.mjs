// Write the fingerprint of every engine and map file into public/atlas/js/seals.js.
// node tools/atlas/seal.mjs          write
// node tools/atlas/seal.mjs --check  fail if they don't match
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { CITIES, FILES } from '../../public/atlas/js/cities.js';

const root = new URL('../../public/atlas/', import.meta.url);
const files = ['engine.wasm', ...Object.keys(CITIES).flatMap((c) => [...FILES, 'transit.json', 'names.json', 'city.bin', 'check.json', 'streets.json'].map((f) => `data/${c}/${f}`))];
const seal = (f) => `sha256-${createHash('sha256').update(readFileSync(new URL(f, root))).digest('base64')}`;
const text = `// Written by tools/atlas/seal.mjs. The browser refuses a file that doesn't match.
export const SEALS = {
${files.map((f) => `  '${f}': '${seal(f)}',`).join('\n')}
};
`;
const out = new URL('js/seals.js', root);
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8') !== text) { console.error('seals.js is out of date: run node tools/atlas/seal.mjs'); process.exit(1); }
} else writeFileSync(out, text);
