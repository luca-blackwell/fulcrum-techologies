// The live globe: what our server keeps from each source, and the checks against the sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hotSpots, orbits, warnings } from '../../public/sentinel/js/read.js';
import { atRisk, closest, inside, miles, orbit } from '../../public/sentinel/js/live.js';
import { SITES } from '../../public/sentinel/js/sites.js';
import { world } from '../../src/world.js';

const alert = (event, zone) => ({ properties: { event, ends: null, expires: '2026-12-27T00:00:00Z', affectedZones: [zone] } });
const LAND = { features: [alert('High Wind Warning', 'https://api.weather.gov/zones/forecast/CAZ055'), alert('Red Flag Warning', 'https://api.weather.gov/zones/fire/CAZ055'), alert('Gale Warning', 'https://api.weather.gov/zones/forecast/PZZ535'), alert('Wind Advisory', 'https://api.weather.gov/zones/forecast/CAZ001')] };
const CSV = 'latitude,longitude,confidence,frp\n38,-120,nominal,5\n38.001,-120.001,high,9\n39,-121,low,50\n19,-155,high,99\n40,-110,nominal,3';

test('only warnings are kept, and fire areas stay apart from weather areas', () => {
  assert.deepEqual(warnings(LAND).map((w) => [w.what, w.areas[0]]), [['High Wind Warning', 'CAZ055'], ['Red Flag Warning', 'CAZ055f']]);
});
test('hot spots: one per place, the strongest first, no unsure ones', () => {
  assert.deepEqual(hotSpots(CSV), [[38.001, -120.001, 9], [40, -110, 3]]);
  assert.throws(() => hotSpots('<html>busy</html>'));
});
test('miles, inside, and the closest hot spot', () => {
  assert.ok(Math.abs(miles(40.7128, -74.006, 34.0522, -118.2437) - 2446) < 10); // New York to Los Angeles
  const ring = [[-10, 0], [10, 0], [10, 10], [-10, 10]];
  assert.ok(inside(5, 0, ring)); assert.ok(!inside(5, 11, ring)); assert.ok(!inside(-1, 0, ring));
  const site = { lat: 5, lon: 0 };
  assert.equal(atRisk([site], [{ areas: ['A'] }, { areas: ['none'] }], { A: [ring] })[0].warnings.length, 1);
  assert.deepEqual(closest([site], [[50, 0], [6, 0]]).lat, 6);
  assert.equal(closest([site], []), null);
});
test('a satellite stays on its orbit, 830 km up', () => {
  const [s] = orbits([{ OBJECT_NAME: 'NOAA 20 (JPSS-1)', EPOCH: '2026-12-26T01:46:56.87', MEAN_MOTION: 14.1955627, INCLINATION: 98.7404, RA_OF_ASC_NODE: 297.7787, ARG_OF_PERICENTER: 80.8197, MEAN_ANOMALY: 279.3196 }]);
  assert.equal(s.name, 'NOAA-20');
  for (let m = 0; m < 100; m += 7) { const up = Math.hypot(...orbit(s, Date.parse(s.at) + m * 60000)) - 6371; assert.ok(up > 800 && up < 860, up); }
});
test('the outlines and the saved copy that come with the page fit together', () => {
  const file = (n) => JSON.parse(readFileSync(new URL(`../../public/sentinel/data/earth/${n}`, import.meta.url)));
  const { at, rings } = file('areas.json'), saved = file('saved.json');
  assert.ok(Object.keys(at).length > 9000 && Object.values(at).every((i) => rings[i]));
  for (const k of ['alerts', 'heat', 'satellites']) assert.ok(saved[k].list.length && Date.parse(saved[k].at), k);
  assert.equal(SITES.length, 24);
});
test('when a source is down, the last good answer comes back with its own time', async () => {
  const kept = new Map(), store = { match: async (k) => kept.get(k)?.clone(), put: async (k, r) => { kept.set(k, r); } }, real = globalThis.fetch, now = Date.now;
  const ask = async () => (await world(new URL('https://x/api/world'), store, () => {})).json();
  try {
    globalThis.fetch = async (u) => (String(u).includes('weather.gov') ? Response.json(LAND) : String(u).includes('firms') ? new Response(CSV) : new Response('', { status: 500 }));
    const first = await ask(); assert.equal(first.alerts.list.length, 2); assert.equal(first.satellites, null);
    globalThis.fetch = async () => { throw new Error('down'); };
    Date.now = () => now() + 3600000;
    const later = await ask(); assert.equal(later.alerts.at, first.alerts.at); assert.equal(later.heat.list.length, 2);
    assert.equal((await world(new URL('https://x/api/world/clouds'), store, () => {})).status, 503);
  } finally { globalThis.fetch = real; Date.now = now; }
});
