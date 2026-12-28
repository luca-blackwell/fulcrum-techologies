import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { makeEye } from '../../public/corva/js/ai/vision.js';

const root = new URL('../../public/corva/', import.meta.url), buf = readFileSync(process.env.EYE || new URL('js/ai/photo.bin', root));
const eye = makeEye(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));

test('the photo reader answers the same in the browser as where it was trained', () => {
  const c = readFileSync(process.env.CHECK || new URL('photo-check.bin', import.meta.url)), [h, w] = eye.info.size, n = h * w * 3;
  const { z, rank } = eye(Float32Array.from(c.subarray(0, n), (v) => v / 255)), want = eye.info.labels.map((_, i) => c.readFloatLE(n + i * 4));
  // Weights are rounded to 8 bits for the web, so the numbers move a little.
  z.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 0.6, `${eye.info.labels[i]}: ${v} instead of ${want[i]}`));
  assert.equal(rank[0].k, eye.info.labels[want.indexOf(Math.max(...want))]);
  assert.ok(Math.abs(rank.reduce((s, r) => s + r.p, 0) - 1) < 1e-6);
});

test('every problem has its three sample photos, and the page tells the true score', () => {
  for (const k of eye.info.labels) if (k !== 'none') for (let i = 1; i <= 3; i++) assert.ok(existsSync(new URL(`photos/${k}-${i}.webp`, root)), `${k}-${i}`);
  const page = readFileSync(new URL('how-its-built/index.html', root), 'utf8');
  assert.ok(page.includes(`${eye.info.right} of ${eye.info.tested}`), 'the page How it is built shows another score');
});
