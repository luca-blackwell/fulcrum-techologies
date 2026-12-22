// The shipped engine.wasm, map files and page code, run in Node.
// node --test tools/atlas/test/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fingerprint, readCode, writeCode } from '../../../public/atlas/js/code.js';
import { Core, HOURS } from '../../../public/atlas/js/core.js';
import { pairs, payers, plans, readRoads, slowest, total, trip } from '../../../public/atlas/js/facts.js';
import { damage } from '../../../public/atlas/js/damage.js';
import { RECEIPTS } from '../../../public/atlas/js/receipts.js';

const file = (f) => { const b = readFileSync(new URL(`../../../public/atlas/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const wasm = file('engine.wasm'), maps = ['roads', 'places', 'evening'].map((n) => file(`data/${n}.bin`));
const code = new WebAssembly.Module(wasm);
const ready = async () => { const c = await Core.load(wasm); assert.ok(c.open(...maps)); return c; };

test('every file matches its seal', () => {
  execFileSync('node', [new URL('../seal.mjs', import.meta.url).pathname, '--check']);
});

test('the engine cannot reach anything outside itself', () => {
  assert.deepEqual(WebAssembly.Module.imports(code), []);
});

test('memory has a ceiling', async () => {
  const { exports: e } = await WebAssembly.instantiate(code, {});
  assert.throws(() => e.memory.grow(8192), RangeError); // 512 MB
  assert.equal(e.input(64 * 1024 * 1024), 0);
});

test('published fingerprints still hold', async () => {
  const core = await ready();
  for (const r of RECEIPTS) {
    const choice = readCode(r.code), evening = Array.from({ length: HOURS }, (_, h) => core.hour(choice, h));
    assert.equal(Math.round(evening.reduce((s, h) => s + h.lost, 0)), r.hours);
    assert.equal(await fingerprint(evening.flatMap((h) => [h.lost, ...h.with])), r.print, r.code);
  }
});

test('nonsense requests are refused', async () => {
  const empty = await Core.load(wasm), at = [2000, -850];
  assert.equal(empty.snap(at), null); // nothing open yet
  assert.equal(empty.estimate({ at }), null);
  const core = await ready();
  for (const p of [[NaN, 0], [Infinity, 0], [0, -Infinity]]) assert.equal(core.snap(p), null);
  for (const c of [{ at: [1e9, 0] }, { at: [NaN, 0] }, { at, seats: -5 }, { at, seats: NaN }, { at, seats: 1e12 }, { at, perCar: 0 }, { at, train: NaN }, { at, spaces: 9 }]) assert.equal(core.plan(c), null);
  assert.equal(core.hour({ at }, 99), null);
  assert.equal(core.hour({ at }, -1), null);
  assert.equal(core.estimate({ at }, 1e6), null);
});

test('station names and stations line up', async () => {
  const { stations } = JSON.parse(readFileSync(new URL('../../../public/atlas/data/transit.json', import.meta.url), 'utf8'));
  assert.equal(new DataView(maps[1]).getUint32(0, true), stations.length);
});

test('a damaged map never gets past the engine', async () => {
  const good = new Uint8Array(maps[0]);
  for (let seed = 1; seed <= 60; seed++) {
    const core = await Core.load(wasm);
    if (core.open(damage(good, seed).bytes, maps[1], maps[2])) core.estimate({ at: core.snap([2000, -3000]) });
  }
});

test('links are read strictly', () => {
  for (const c of ['stadium-841--4393', 'stadium--240-270', 'stadium-0-0', 'stadium-1-2-s70', 'stadium-1-2-f31', 'stadium-1-2-s20-f3-c845', 'stadium-1-2-c0']) assert.equal(writeCode(readCode(`#${c}`)), c);
  for (const c of ['', 'stadium', 'stadium-1', 'stadium-1-2-3', 'stadium---1-2', 'stadium-12345-1', 'arena-1-2', 'stadium-1-2\n', 'stadium-1e3-2', 'stadium-1-2-s99', 'stadium-1-2-f0', 'stadium-1-2-f32', 'stadium-1-2-c12345', 'stadium-1-2-f3-s70', '<img src=x>', null, undefined]) assert.equal(readCode(c), null, String(c));
});

test('what people read adds up to what the engine says', async () => {
  const core = await ready(), choice = { at: [...core.snap([880, -4210])] }, plan = core.plan(choice);
  const names = JSON.parse(readFileSync(new URL('../../../public/atlas/data/names.json', import.meta.url), 'utf8'));
  const evening = Array.from({ length: HOURS }, (_, h) => core.hour(choice, h)), roads = readRoads(maps[0]);
  assert.equal(names.road.length, roads.length);
  assert.equal(evening[0].with.length, roads.length);
  const all = payers(evening, pairs(core.zones), names).reduce((s, h) => s + h.lost, 0);
  assert.ok(all >= total(evening) * 0.999 && all < total(evening) * 1.1); // a few neighborhoods gain a little
  const slow = slowest(evening[2], roads, names);
  assert.ok(slow.length > 2 && slow.every((s) => s.name && s.is < s.was && s.was < 80));
  const way = trip(evening, plan, choice);
  assert.ok(way.drive > way.empty && way.queue > 0 && way.tons > 0);
});

test('every plan is tried once', () => {
  const list = plans({ at: [0, 0] });
  assert.equal(list.length, 16);
  assert.equal(new Set(list.map((k) => [...k].sort().join())).size, 16);
  assert.ok(plans({ later: true }).every((k) => !k.includes('later')));
});

test('a road that holds the city together stays open', async () => {
  const core = await ready(), n = readRoads(maps[0]).length;
  const open = Array.from({ length: 60 }, (_, i) => core.canClose(i * 32));
  assert.ok(open.includes(true));
  assert.equal(core.canClose(n), false);
  assert.equal(core.canClose(-1), false);
  assert.equal(core.plan({ at: [2000, -850], closed: n }), null);
});
