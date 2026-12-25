// The big networks: they load, don't disturb each other, and their answers turn into things and tracks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const get = globalThis.fetch;
globalThis.fetch = async (u) => (String(u).startsWith('file:') ? { arrayBuffer: async () => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } } : get(u));
const at = (f) => import(new URL(`../../public/sentinel/js/${f}`, import.meta.url));
const E = await at('eye.js'), V = await at('vision.js');
// A gray evening sky with one warm spot that moves to the right.
const sky = (spot = true) => { const a = new Float32Array(320 * 256 * 3); for (let y = 0; y < 256; y++) for (let x = 0; x < 320; x++) for (let c = 0; c < 3; c++) a[(y * 320 + x) * 3 + c] = 0.4 + (spot && Math.abs(x - 150 - 3 * c) < 7 && Math.abs(y - 90) < 3 ? 0.55 : 0); return a; };

test('it sees a warm spot in the sky, and nothing in an empty one', async () => {
  const eye = await E.finder('eye'), found = E.things(eye.look(sky()));
  assert.equal(eye.size, V.SIZES.eye);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.ok(Math.abs(found[0].x - 156) < 8 && Math.abs(found[0].y - 90) < 8 && found[0].was[0] < found[0].x);
  assert.equal(E.things(eye.look(sky(false)), 0.5).length, 0);
});

test('two networks at once do not write over each other', async () => {
  const eye = await E.finder('eye'), alone = eye.look(sky()).where, smoke = await E.finder('smoke');
  assert.equal(smoke.size, V.SIZES.smoke);
  const first = smoke.look(sky()).where;
  assert.deepEqual(eye.look(sky()).where, alone); assert.deepEqual(smoke.look(sky()).where, first);
});

test('attention is a set of shares', async () => {
  const { seen } = (await E.finder('eye')).look(sky()), row = seen.subarray(0, 320);
  assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-3);
});

test('tracks: each thing keeps its number, a new one gets a new number', () => {
  const thing = (x, was) => ({ x, y: 50, was: [was, 50] });
  const seen = [null, null, { list: [thing(10, 8), thing(200, 202)] }, { list: [] }, { list: [thing(198, 200.5), thing(12, 10.4)] }, { list: [] }, { list: [thing(14, 12.2), thing(90, 60)] }];
  assert.equal(V.link(seen), 2);
  const [a, b] = seen[4].list; assert.notEqual(a.id, b.id); assert.equal(seen[6].list[0].id, b.id); assert.equal(seen[6].list[1].id, undefined);
});

test('a face becomes a list of 256 numbers, the same one every time', async () => {
  const who = await E.namer('who'), face = Float32Array.from({ length: 112 * 112 * 3 }, (_, i) => 0.5 + 0.4 * Math.sin(i / 90));
  const a = who.look(face).list, b = who.look(face).list, n = Math.hypot(...a);
  assert.equal(who.size, V.SIZES.who); assert.equal(a.length, 256); assert.deepEqual(a, b);
  assert.ok(Math.abs(V.alike(a, a) / n / n - 1) < 1e-6);
});
