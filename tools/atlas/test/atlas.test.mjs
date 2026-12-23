// The shipped engine.wasm, map files and page code, run in Node.
// node --test tools/atlas/test/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fingerprint, readCode, writeCode } from '../../../public/atlas/js/code.js';
import { Core, HOURS } from '../../../public/atlas/js/core.js';
import { CITIES, HOME, cityOf } from '../../../public/atlas/js/cities.js';
import { fit, pairs, payers, plans, readRoads, slowest, total, trip } from '../../../public/atlas/js/facts.js';
import { damage } from '../../../public/atlas/js/damage.js';
import { RECEIPTS } from '../../../public/atlas/js/receipts.js';
import { sealed } from '../../../public/atlas/js/sealed.js';

const file = (f) => { const b = readFileSync(new URL(`../../../public/atlas/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const mapsOf = (c) => ['roads', 'places', 'evening'].map((n) => file(`data/${c}/${n}.bin`));
const json = (f) => JSON.parse(readFileSync(new URL(`../../../public/atlas/data/${f}`, import.meta.url), 'utf8'));
const wasm = file('engine.wasm'), maps = mapsOf(HOME);
const code = new WebAssembly.Module(wasm);
const ready = async (city = HOME) => { const c = await Core.load(wasm); assert.ok(c.open(...mapsOf(city))); return c; };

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
  const cores = {};
  for (const r of RECEIPTS) {
    const city = cityOf(r.code), core = (cores[city] ??= await ready(city));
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
  for (const c of [{ at: [1e9, 0] }, { at: [NaN, 0] }, { at, seats: -5 }, { at, seats: NaN }, { at, seats: 1e12 }, { at, perCar: 0 }, { at, train: NaN }, { at, spaces: 9 }, { at, busy: 0 }, { at, busy: NaN }]) assert.equal(core.plan(c), null);
  assert.equal(core.hour({ at }, 99), null);
  assert.equal(core.hour({ at }, -1), null);
  assert.equal(core.estimate({ at }, 1e6), null);
  assert.equal(core.drive(1), null); // no cars yet
  assert.equal(core.street({ at }, 99, true, false), null);
  assert.ok(core.street({ at }, 6, true, false));
  for (const s of [-1, NaN, 1e9]) assert.equal(core.drive(s), null);
});

test('every city has all its files, and its check holds', () => {
  for (const [city, about] of Object.entries(CITIES)) {
    const [roads, places] = mapsOf(city), names = json(`${city}/names.json`), check = json(`${city}/check.json`);
    assert.equal(new DataView(places).getUint32(0, true), json(`${city}/transit.json`).stations.length);
    assert.equal(names.road.length, readRoads(roads).length);
    assert.ok(names.hoods.length > 25);
    const f = fit(check.held);
    assert.ok(f.roads > 300 && f.explained > 0.7 && f.miss < 0.35, `${about.name} ${JSON.stringify(f)}`);
    const hard = fit(json(`${city}/streets.json`).held); // whole streets hidden
    assert.ok(hard.roads > 300 && hard.explained > 0.4, `${about.name} ${JSON.stringify(hard)}`);
    assert.equal(cityOf(`#${about.code}-1-2`), city);
  }
});

test('single cars keep their place in the list', async () => {
  const core = await ready(), choice = { at: [...core.snap([2560, -900])] };
  const usual = core.street(choice, 6, true, false);
  assert.ok(usual.speed > 1 && usual.speed < 30 && usual.cars > 100);
  const a = core.drive(1), b = core.drive(1);
  assert.equal(a.lights.length % 3, 0);
  let same = 0;
  for (let i = 0; i < Math.min(a.cars.length, b.cars.length); i += 4) if (a.cars[i + 3] >= 0 && b.cars[i + 3] >= 0) same += Math.hypot(a.cars[i] - b.cars[i], a.cars[i + 1] - b.cars[i + 1]) < 45;
  assert.ok(same > usual.cars * 0.8);
});

test('a damaged map never gets past the engine', async () => {
  const good = new Uint8Array(maps[0]);
  for (let seed = 1; seed <= 60; seed++) {
    const core = await Core.load(wasm);
    if (core.open(damage(good, seed).bytes, maps[1], maps[2])) core.estimate({ at: core.snap([2000, -3000]) });
  }
});

test('links are read strictly', () => {
  for (const c of ['stadium-841--4393', 'stadium--240-270', 'stadium-0-0', 'stadium-1-2-s70', 'stadium-1-2-f31', 'stadium-1-2-s20-f3-c845', 'stadium-1-2-c0', 'denver-1-2-f32', 'chicago--1--2-s70-t90']) assert.equal(writeCode(readCode(`#${c}`)), c);
  for (const c of ['', 'stadium', 'stadium-1', 'stadium-1-2-3', 'stadium---1-2', 'stadium-12345-1', 'arena-1-2', 'stadium-1-2\n', 'stadium-1e3-2', 'stadium-1-2-s99', 'stadium-1-2-f0', 'stadium-1-2-f64', 'stadium-1-2-t20', 'stadium-1-2-t160', 'paris-1-2', 'stadium-1-2-c12345', 'stadium-1-2-f3-s70', '<img src=x>', null, undefined]) assert.equal(readCode(c), null, String(c));
});

test('what people read adds up to what the engine says', async () => {
  const core = await ready(), choice = { at: [...core.snap([880, -4210])] }, plan = core.plan(choice);
  const names = JSON.parse(readFileSync(new URL('../../../public/atlas/data/atlanta/names.json', import.meta.url), 'utf8'));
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

test('a lost file gets one more try, and the seal goes with it', async () => {
  const real = globalThis.fetch, seen = [];
  const lose = (n) => { seen.length = 0; globalThis.fetch = async (_, o) => { seen.push(o); if (seen.length <= n) throw new TypeError('Failed to fetch'); return new Response('ok'); }; };
  try {
    lose(1);
    assert.equal((await sealed('engine.wasm', 0)).byteLength, 2);
    assert.ok(seen.length === 2 && seen.every((o) => o.integrity.startsWith('sha256-')));
    lose(2);
    await assert.rejects(sealed('engine.wasm', 0));
    assert.equal(seen.length, 2);
  } finally { globalThis.fetch = real; }
});
