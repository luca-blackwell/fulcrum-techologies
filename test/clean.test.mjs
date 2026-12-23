// No file on the site may be left halfway through a merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const roots = ['public', 'src'];

test('no merge conflict markers', () => {
  const bad = roots.flatMap((root) => readdirSync(new URL(`../${root}/`, import.meta.url), { recursive: true })
    .filter((f) => /\.(m?js|css|html|json)$/.test(f))
    .filter((f) => /^(<{7}|>{7}) /m.test(readFileSync(new URL(`../${root}/${f}`, import.meta.url), 'utf8')))
    .map((f) => `${root}/${f}`));
  assert.deepEqual(bad, []);
});
