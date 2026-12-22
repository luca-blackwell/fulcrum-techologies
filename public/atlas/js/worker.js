// Runs the engine off the main thread.
import { Core } from './core.js';
import { damage } from './damage.js';
import { SEALS } from './seals.js';

/** Fetch one of our own files. The browser refuses it if a single byte differs from the seal. */
async function file(name) {
  const r = await fetch(new URL(`../${name}`, import.meta.url), { integrity: SEALS[name] });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}

let core, counts;
async function open() {
  const [code, pipes, roads, blocks] = await Promise.all(['engine.wasm', 'data/pipes.bin', 'data/roads.bin', 'data/blocks.bin'].map(file));
  core = await Core.load(code);
  counts = [core.openPipes(pipes), core.openRoads(roads, blocks)];
  if (!counts[0] || !counts[1]) throw new Error('map refused');
  return { maps: counts.map((n, kind) => core.map(kind, n)), roads };
}

let target;
/**
 * Damage a map file at random and hand it to a separate copy of the engine.
 * 'refused', 'safe' (accepted, and a burst still runs to the end) or 'stopped'
 * (the engine halted itself; the page and the real copy are untouched).
 */
async function attack({ seed }) {
  target ??= await Promise.all([file('engine.wasm').then((c) => WebAssembly.compile(c)), file('data/pipes.bin')]);
  const [code, good] = target;
  const { how, bytes } = damage(new Uint8Array(good), seed);
  try {
    const trial = new Core((await WebAssembly.instantiate(code, {})).exports);
    if (!trial.openPipes(bytes)) return { how, result: 'refused' };
    trial.solve({ kind: 0, place: seed % 1000, seed }, [80]);
    return { how, result: 'safe' };
  } catch (err) {
    if (err instanceof WebAssembly.RuntimeError) return { how, result: 'stopped' };
    throw err;
  }
}

const DO = {
  open,
  solve: ({ kind, place, seed }) => {
    const c = core.solve({ kind, place, seed });
    if (!c) throw new Error('break refused');
    return c;
  },
  attack,
};

onmessage = async ({ data }) => {
  const { id, job, args } = data;
  try {
    if (!Object.hasOwn(DO, job)) throw new Error('unknown job');
    postMessage({ id, ok: await DO[job](args) });
  } catch (err) {
    postMessage({ id, error: String(err.message || err) });
  }
};
