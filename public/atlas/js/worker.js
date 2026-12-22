// Runs the engine off the main thread. Only this file knows where the burst is;
// the search inside engine.wasm is handed sensor readings and nothing else.
let e;
const floats = (ptr, n) => new Float32Array(e.memory.buffer, ptr, n).slice();
const ints = (ptr, n) => new Uint32Array(e.memory.buffer, ptr, n).slice();

async function boot() {
  const [code, pipes] = await Promise.all(['../engine.wasm', '../data/pipes.bin'].map(async (f) => {
    const r = await fetch(new URL(f, import.meta.url));
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r.arrayBuffer();
  }));
  e = (await WebAssembly.instantiate(code)).instance.exports;
  const at = e.input(pipes.byteLength);
  new Uint8Array(e.memory.buffer, at, pipes.byteLength).set(new Uint8Array(pipes));
  const junctions = e.start();
  const count = e.sensor_count();
  const inlets = [];
  for (let i = 0; i < junctions; i++) if (e.is_inlet(i)) inlets.push(i);
  postMessage({ type: 'ready', sensors: floats(e.sensors(), count * 2), inlets });
}

// How many sensors have reported at each beat of the story.
const BEATS = [5, 10, 20, 30, 40, 60, 80];

function investigate({ node, seed }) {
  const t0 = performance.now();
  e.burst(node, seed);
  const t1 = performance.now();
  const beats = BEATS.map((heard) => {
    const n = e.think(heard);
    return { heard, likely: ints(e.likely(), n) };
  });
  const thinkMs = (performance.now() - t1) / BEATS.length;
  const stops = ints(e.stops(), 3);
  const surprise = floats(e.surprise(), e.sensor_count());
  postMessage({ type: 'case', node, seed, beats, stops, surprise, thinkMs, cityMs: t1 - t0 });
}

const ready = boot().catch((err) => { postMessage({ type: 'error', message: String(err) }); throw err; });
onmessage = ({ data }) => ready.then(() => investigate(data), () => {});
