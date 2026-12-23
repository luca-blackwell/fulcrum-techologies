// What it is like outside, for the Atlas demo.
//
// /api/atlas/weather?city=denver   tonight's forecast at 7 PM, from the National Weather Service (free, no key)
// /api/atlas/traffic?city=denver   how slow six main roads are right now, from TomTom
//
// Traffic needs a free TomTom key saved in Cloudflare as the secret TOMTOM_KEY. Without
// it the route says so and the page simply doesn't offer live traffic. The key is
// never sent to the visitor. Visitors can only name one of our cities, answers are kept
// for a while, and a daily cap keeps us inside TomTom's free plan.
import { CITIES } from '../public/atlas/js/cities.js';

export const ATLAS = /^\/api\/atlas\/(weather|traffic)$/;
const KEEP = { weather: 1800, traffic: 600 }; // seconds
const MOST_A_DAY = 100; // times all six roads are looked up, 600 calls of the 20,000 free ones a month
const KY = 110900; // metres in a degree, as in tools/atlas/cities.py

const get = async (url, keep) => {
  const r = await fetch(url, { headers: { 'user-agent': 'atlas-demo', accept: 'application/json' }, cf: { cacheTtl: keep, cacheEverything: true }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
};

/** The hour around 7 PM tonight, or the one we are in if that has passed. */
export function tonight(periods) {
  const list = periods.slice(0, 24), hour = (p) => Number(p.startTime.slice(11, 13));
  const p = hour(list[0]) >= 19 ? list[0] : list.find((q) => hour(q) === 19);
  const chance = p.probabilityOfPrecipitation?.value ?? 0;
  const text = String(p.shortForecast).toLowerCase().slice(0, 50);
  // "Scattered rain showers" can come with a 45% chance. The page must not call that dry.
  const wet = chance >= 50 || (/rain|shower|storm|snow|sleet|drizzle/.test(text) && !/chance|isolated/.test(text));
  return { text, degrees: p.temperature, rain: wet };
}

/** Which hour of the Atlas evening it is there, 0 at 4 PM to 8 at midnight, or -1. */
export function hourThere(zone, now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(now));
  return h >= 16 ? h - 16 : h === 0 ? 8 : -1;
}

async function weather(city) {
  const ask = () => get(`https://api.weather.gov/gridpoints/${city.grid}/forecast/hourly`, KEEP.weather);
  return tonight((await ask().catch(ask)).properties.periods); // it often fails once and then answers
}

async function traffic(city, env, now) {
  if (!env.TOMTOM_KEY) return 'not-configured';
  const hour = hourThere(city.zone, now);
  if (hour < 0) return 'not-evening';
  if (!(await env.LIMITER.get(env.LIMITER.idFromName('atlas-tomtom')).hit('day', MOST_A_DAY, 86400))) return 'enough-today';
  const kx = 111320 * Math.cos(city.lat * Math.PI / 180);
  const all = await Promise.allSettled(city.watch.map(async ([x, y]) => {
    const point = `${(city.lat + y / KY).toFixed(5)},${(city.lon + x / kx).toFixed(5)}`;
    const { flowSegmentData: f } = await get(`https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json?point=${point}&key=${encodeURIComponent(env.TOMTOM_KEY)}`, KEEP.traffic);
    if (!(f.currentTravelTime > 0 && f.freeFlowTravelTime > 0)) throw new Error('empty');
    return { at: [x, y], slow: f.currentTravelTime / f.freeFlowTravelTime };
  }));
  const good = all.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (good.length < 3) return 'no-answer';
  return { slow: good.reduce((s, g) => s + g.slow, 0) / good.length, hour, at: good.map((g) => g.at) };
}

/** Returns [answer, status, seconds the visitor may keep it]. */
export async function atlas(url, env, now) {
  const what = url.pathname.match(ATLAS)[1], name = url.searchParams.get('city');
  if (!Object.hasOwn(CITIES, name ?? '')) return [{ error: 'city' }, 400, 0];
  try {
    const got = await (what === 'weather' ? weather(CITIES[name]) : traffic(CITIES[name], env, now));
    return typeof got === 'string' ? [{ off: got }, 200, 60] : [got, 200, KEEP[what]];
  } catch (err) {
    console.log('atlas', what, name, String(err.message).replace(/key=[^&\s]*/g, 'key=…'));
    return [{ error: 'no-answer' }, 502, 0];
  }
}
