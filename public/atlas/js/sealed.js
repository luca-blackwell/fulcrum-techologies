import { SEALS } from './seals.js';

const once = async (name, more) => {
  const r = await fetch(new URL(`../${name}`, import.meta.url), { integrity: SEALS[name], ...more });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
};

/** Fetch one of our own files. The browser refuses it if a single byte differs from the seal.
 * A weak connection or an old copy in the cache gets one more try. */
export async function sealed(name, wait = 800) {
  try { return await once(name); } catch {
    await new Promise((ok) => setTimeout(ok, wait));
    return once(name, { cache: 'reload' });
  }
}

export const json = async (name) => JSON.parse(new TextDecoder().decode(await sealed(name)));
