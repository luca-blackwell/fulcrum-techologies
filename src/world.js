// What is happening right now, for the globe in Sentinel.
//
// /api/world          storm warnings, heat seen from space, and where the satellites are
// /api/world/clouds   the newest picture of the clouds over the United States
//
// All of it is free and public: the National Weather Service, NASA and CelesTrak.
// Visitors can't ask for anything else. Every source is kept for a few minutes, so
// a busy day here is still a quiet one for them, and the last good answer is kept
// for a week, with its time, in case one of them doesn't answer.
import { warnings, hotSpots, orbits } from '../public/sentinel/js/read.js';

export const WORLD = /^\/api\/world(\/clouds)?$/;

const WEEK = 604800;
const FEEDS = {
  alerts: { keep: 180, url: 'https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&severity=Extreme,Severe', read: async (r) => warnings(await r.json()) },
  heat: { keep: 900, url: 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_USA_contiguous_and_Hawaii_24h.csv', read: async (r) => hotSpots(await r.text()) },
  satellites: { keep: 10800, url: 'https://celestrak.org/NORAD/elements/gp.php?NAME=NOAA&FORMAT=json', read: async (r) => orbits(await r.json()) },
};
const CLOUDS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=GOES-East_ABI_GeoColor&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-140,10,-55,60&WIDTH=2040&HEIGHT=1200';

const get = (url, keep) => fetch(url, { headers: { 'user-agent': 'sentinel-demo', accept: '*/*' }, cf: { cacheTtl: keep, cacheEverything: true }, signal: AbortSignal.timeout(8000) }).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r; });

// A fresh answer if there is one, otherwise the last good one, with the time it was made.
async function feed(name, store, wait) {
  const { url, keep, read } = FEEDS[name], key = `https://world.internal/${name}`, old = await store.match(key).then((r) => r?.json()).catch(() => null);
  if (old && Date.now() - Date.parse(old.at) < keep * 1000) return old;
  try {
    const now = { at: new Date().toISOString(), list: await read(await get(url, keep)) };
    wait(store.put(key, Response.json(now, { headers: { 'cache-control': `public, max-age=${WEEK}` } })));
    return now;
  } catch { return old || null; }
}

export async function world(url, store, wait) {
  if (url.pathname.endsWith('/clouds')) {
    const key = 'https://world.internal/clouds', send = (r, keep) => new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': `public, max-age=${keep}`, 'x-content-type-options': 'nosniff' } });
    try {
      const r = await get(CLOUDS, 600); if (!/^image\/jpeg/.test(r.headers.get('content-type') || '')) throw new Error('format');
      const copy = new Response(await r.arrayBuffer(), { headers: { 'content-type': 'image/jpeg', 'cache-control': `public, max-age=${WEEK}` } });
      wait(store.put(key, copy.clone())); return send(copy, 600);
    } catch { const old = await store.match(key); return old ? send(old, 60) : new Response('Not available', { status: 503, headers: { 'cache-control': 'no-store' } }); }
  }
  const names = Object.keys(FEEDS), got = await Promise.all(names.map((n) => feed(n, store, wait)));
  return Response.json(Object.fromEntries(names.map((n, i) => [n, got[i]])), { headers: { 'cache-control': got.every(Boolean) ? 'public, max-age=120' : 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } });
}
