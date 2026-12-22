// The shipped engine.wasm, map files and page code, run in Node.
// node --test tools/atlas/test/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fingerprint, readCode, writeCode } from '../../../public/atlas/js/code.js';
import { Core } from '../../../public/atlas/js/core.js';
import { damage } from '../../../public/atlas/js/damage.js';
import { RECEIPTS } from '../../../public/atlas/js/receipts.js';

const file = (f) => { const b = readFileSync(new URL(`../../../public/atlas/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const wasm = file('engine.wasm'), pipes = file('data/pipes.bin'), roads = file('data/roads.bin'), blocks = file('data/blocks.bin');
const code = new WebAssembly.Module(wasm);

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
  const core = await Core.load(wasm);
  assert.ok(core.openPipes(pipes) && core.openRoads(roads, blocks));
  for (const r of RECEIPTS) assert.equal(await fingerprint(core.solve(readCode(r.code))), r.print, r.code);
});

test('nonsense requests are refused', async () => {
  const core = await Core.load(wasm);
  assert.equal(core.solve({ kind: 0, place: 1, seed: 1 }), null); // nothing open yet
  const n = core.openPipes(pipes);
  for (const b of [{ kind: 0, place: n, seed: 1 }, { kind: 1, place: 1, seed: 1 }, { kind: 9, place: 1, seed: 1 }, { kind: 0, place: -1, seed: 1 }]) assert.equal(core.solve(b), null);
});

test('a damaged map never gets past the engine', async () => {
  const good = new Uint8Array(pipes);
  for (let seed = 1; seed <= 60; seed++) {
    const core = new Core((await WebAssembly.instantiate(code, {})).exports);
    if (core.openPipes(damage(good, seed).bytes)) core.solve({ kind: 0, place: seed, seed }, [80]);
  }
});

test('links are read strictly', () => {
  for (const c of ['pipe-12-99', 'road-3-4294967295', 'beat-road-3-7']) assert.equal(writeCode(readCode(`#${c}`)), c);
  for (const c of ['', 'pipe', 'pipe-1', 'pipe--1-2', 'pipe-1-4294967296', 'pipe-1-2-3', 'tank-1-2', 'pipe-1-2\n', 'pipe-1e3-2', '<img src=x>', null, undefined]) assert.equal(readCode(c), null, String(c));
});
