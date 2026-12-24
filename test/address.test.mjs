// Old, unsecured and www-less addresses must reach the right page. Links to them are out there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { hidden, rightAddress } from '../src/address.js';

const W = 'https://www.fulcrum.contact', go = (a) => rightAddress(new URL(a));

test('Corva moved from /demo/ with everything that follows', () => {
  assert.equal(go(`${W}/demo`), `${W}/corva/`);
  assert.equal(go(`${W}/demo/`), `${W}/corva/`);
  assert.equal(go(`${W}/demo/?room=abc12345&x=1`), `${W}/corva/?room=abc12345&x=1`);
  assert.equal(go(`${W}/demo/how-its-built/`), `${W}/corva/how-its-built/`);
  assert.equal(go(`${W}/demo/js/app.js`), `${W}/corva/js/app.js`);
  assert.equal(go(`${W}/demo//evil.example/`), `${W}/corva//evil.example/`); // never another site
  assert.equal(go(`${W}/demography`), null);
});

test('one step to https and www, whatever was missing', () => {
  assert.equal(go('http://fulcrum.contact/demo/?room=abc12345'), `${W}/corva/?room=abc12345`);
  assert.equal(go('https://fulcrum.contact/?from=corva'), `${W}/?from=corva`);
  assert.equal(go(`${W}/`), null);
  assert.equal(go('http://localhost:8787/corva/'), null);
  assert.equal(go('https://x-fulcrumtechologies.lucablackwell.workers.dev/'), null);
});

test('every page in the sitemap exists and is checked for its address', () => {
  const pages = [...readFileSync('public/sitemap.xml', 'utf8').matchAll(/<loc>https:\/\/www\.fulcrum\.contact([^<]*)</g)].map((m) => m[1]);
  const first = readFileSync('wrangler.jsonc', 'utf8').match(/"run_worker_first": \[([^\]]*)\]/)[1];
  assert.ok(pages.length > 5);
  for (const p of pages) {
    assert.ok(existsSync(`public${p}index.html`), p);
    assert.ok(first.includes(`"${p}"`), `${p} is missing under run_worker_first`);
  }
});

test('hidden demos lead home, and nothing on show links to them', () => {
  const at = (p) => hidden(new URL(W + p));
  for (const d of ['lineshaft', 'atlas']) for (const p of ['', '/', '/index.html', '/how-its-built/']) assert.equal(at(`/${d}${p}`), '/#work', d + p);
  assert.equal(at('/atlas/report/'), '/#work');
  assert.equal(at('/lineshaft/approve/'), '/#work');
  for (const p of ['/', '/corva/', '/sentinel/', '/lineshaft/js/engine.js', '/atlas/engine.wasm']) assert.equal(at(p), null, p);
  for (const f of ['index.html', 'sitemap.xml', '404.html', 'corva/index.html', 'sentinel/index.html']) assert.ok(!/(lineshaft|atlas)\//.test(readFileSync(`public/${f}`, 'utf8')), f);
});

test('nothing on the site still points at /demo/', () => {
  for (const f of readdirSync('public', { recursive: true })) {
    if (/\.(html|js|json|css|xml)$/.test(f)) assert.ok(!/["'`(\w]\/demo\//.test(readFileSync(`public/${f}`, 'utf8')), f);
  }
});
