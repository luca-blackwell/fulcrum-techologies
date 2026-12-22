// Runs the engine off the main thread. The page starts a few of these.
import { CITIES, FILES } from './cities.js';
import { Core } from './core.js';
import { damage } from './damage.js';
import { SEALS } from './seals.js';

/** Fetch one of our own files. The browser refuses it if a single byte differs from the seal. */
async function file(name) {
  const r = await fetch(new URL(`../${name}`, import.meta.url), { integrity: SEALS[name] });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}

let core, files;
const load = (city) => (files ??= Promise.all(['engine.wasm', ...FILES.map((f) => `data/${city}/${f}`)].map(file)));

async function open({ city }) {
  if (!Object.hasOwn(CITIES, city)) throw new Error('unknown city');
  const [code, ...maps] = await load(city);
  core = await Core.load(code);
  const corners = core.open(...maps);
  if (!corners) throw new Error('map refused');
  return { corners, spots: core.spots(), places: core.places(), zones: core.zones, roads: maps[0] };
}

/**
 * Damage the road map at random and hand it to a separate copy of the engine.
 * 'refused', 'safe' (accepted, and an hour of traffic still runs to the end) or
 * 'stopped' (the engine halted itself; the page and the real copy are untouched).
 */
async function attack({ seed }) {
  const [code, good, places, evening] = await load();
  const { how, bytes } = damage(new Uint8Array(good), seed);
  try {
    const trial = await Core.load(code);
    if (!trial.open(bytes, places, evening)) return { how, result: 'refused' };
    trial.estimate({ at: trial.snap([2000, -3000]) });
    return { how, result: 'safe' };
  } catch (err) {
    if (err instanceof WebAssembly.RuntimeError) return { how, result: 'stopped' };
    throw err;
  }
}

const must = (v) => { if (v === null) throw new Error('refused'); return v; };
const DO = {
  open,
  attack,
  canClose: ({ road }) => core.canClose(road),
  snap: ({ at }) => core.snap(at),
  plan: ({ choice }) => must(core.plan(choice)),
  hour: ({ choice, hour }) => must(core.hour(choice, hour)),
  ambulance: ({ choice, hour }) => must(core.ambulance(choice, hour)),
  street: ({ choice, hour, game, smart }) => must(core.street(choice, hour, game, smart)),
  drive: ({ seconds }) => must(core.drive(seconds)),
  estimate: ({ choice, night }) => must(core.estimate(choice, night)),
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
