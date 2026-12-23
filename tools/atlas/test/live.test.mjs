// The live weather and traffic route, with the outside services played by the test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ATLAS, atlas, hourThere, tonight } from '../../../src/atlas.js';
import { CITIES } from '../../../public/atlas/js/cities.js';

const url = (what, city) => new URL(`https://x.test/api/atlas/${what}?city=${city}`);
const period = (h, chance = 0) => ({ startTime: `2026-12-22T${String(h).padStart(2, '0')}:00:00-05:00`, temperature: 50 + h, shortForecast: 'Rain Showers', probabilityOfPrecipitation: { value: chance } });
const env = (ok = true, key = 'secret') => ({ TOMTOM_KEY: key, LIMITER: { idFromName: (n) => n, get: () => ({ hit: async () => ok }) } });
const evening = new Date('2026-12-23T00:30:00Z'); // 7:30 PM in Atlanta

async function served(answer, run) {
  const real = globalThis.fetch, seen = [];
  globalThis.fetch = async (u) => { seen.push(String(u)); const a = answer(String(u), seen.length); return new Response(JSON.stringify(a ?? {}), { status: a ? 200 : 500 }); };
  try { return [await run(), seen]; } finally { globalThis.fetch = real; }
}

test('only our two routes exist', () => {
  assert.ok(ATLAS.test('/api/atlas/weather') && ATLAS.test('/api/atlas/traffic'));
  for (const p of ['/api/atlas/', '/api/atlas/key', '/api/atlas/weather/x']) assert.ok(!ATLAS.test(p));
});

test("tonight is 7 PM, or now if that has passed", () => {
  assert.deepEqual(tonight([period(15), period(19, 80), period(20)]), { text: 'rain showers', degrees: 69, rain: true });
  assert.equal(tonight([period(22), period(23)]).degrees, 72);
  const says = (shortForecast, value) => tonight([{ ...period(19), shortForecast, probabilityOfPrecipitation: { value } }]).rain;
  assert.ok(says('Scattered Rain Showers', 45) && !says('Slight Chance Light Rain', 20) && !says('Clear', 0));
});

test('the hour is the one in that city', () => {
  assert.equal(hourThere('America/New_York', evening), 3);
  assert.equal(hourThere('America/Denver', evening), 1);
  assert.equal(hourThere('America/New_York', new Date('2026-12-23T05:10:00Z')), 8);
  assert.equal(hourThere('America/New_York', new Date('2026-12-22T15:00:00Z')), -1);
});

test('unknown cities are refused before anything is fetched', async () => {
  for (const c of ['', 'paris', '__proto__', 'constructor', 'https://evil.test']) {
    const [[, status], seen] = await served(() => ({}), () => atlas(url('weather', c), env()));
    assert.equal(status, 400);
    assert.equal(seen.length, 0);
  }
});

test('live traffic is off without a key, by day and past the daily cap', async () => {
  for (const [e, now] of [[env(true, ''), evening], [env(), new Date('2026-12-22T15:00:00Z')], [env(false), evening]]) {
    const [[got], seen] = await served(() => ({}), () => atlas(url('traffic', 'atlanta'), e, now));
    assert.equal(typeof got.off, 'string');
    assert.equal(seen.length, 0);
  }
});

test('live traffic averages the roads that answer, and keeps the key to itself', async () => {
  const flow = (u, i) => (i === 1 ? null : { flowSegmentData: { currentTravelTime: 150, freeFlowTravelTime: 100 } });
  const [[got, status], seen] = await served(flow, () => atlas(url('traffic', 'atlanta'), env(), evening));
  assert.equal(status, 200);
  assert.equal(got.slow, 1.5);
  assert.equal(got.hour, 3);
  assert.equal(got.at.length, CITIES.atlanta.watch.length - 1);
  assert.ok(seen.every((u) => u.startsWith('https://api.tomtom.com/')));
  assert.ok(!JSON.stringify(got).includes('secret'));
});

test('a service that is down gives an error, not a crash', async () => {
  const [[, status]] = await served(() => null, () => atlas(url('weather', 'denver'), env()));
  assert.equal(status, 502);
});
