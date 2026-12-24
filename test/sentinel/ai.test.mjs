// Sentinel's networks and programs: they load, and what the story says about them is true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = new URL('../../public/sentinel/js/', import.meta.url);
const get = globalThis.fetch;
globalThis.fetch = async (u) => (String(u).startsWith('file:') ? { arrayBuffer: async () => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } } : get(u));
const at = (f) => import(new URL(f, js));
const { loadTerrain } = await at('terrain.js');
await loadTerrain();
const Fire = await at('fire.js'), Wind = await at('windread.js'), Radar = await at('flicker.js'), Faces = await at('faces.js'), Sky = await at('sky.js'), Many = await at('ensemble.js'), Evac = await at('evac.js');
await Promise.all([Wind.loadWind(), Radar.loadFlicker(), Faces.loadFaces(), Sky.loadSky()]);
const top = (p) => p.indexOf(Math.max(...p));

test('a tiny change of wind changes the fire only a little', () => {
  const a = Fire.arrivalMap({ from: 100.79, mph: 25 }).arr, b = Fire.arrivalMap({ from: 100.795, mph: 25.003 }).arr;
  assert.ok(Math.abs(Many.pineArrival(a) - Many.pineArrival(b)) < 0.5);
});

test('the wind is read from the fire, and the fix helps with and without a broken sensor', () => {
  const w = Wind.readWind(Wind.seenFire(Fire.arrivalMap().arr, Fire.IGNITION, 5));
  assert.ok(Math.abs(Wind.speed(w) - Fire.WIND.mph) < 1.5 && Math.abs(Wind.from(w) - Fire.WIND.from) < 4);
  const old = Wind.testFix(Wind.windBefore), now = Wind.testFix(Wind.windAfter);
  assert.equal(Math.round(old.stuck), 18); assert.equal(Math.round(now.stuck), 2); assert.ok(now.works < old.works);
});

test('the radar tells drones from birds', () => {
  let right = 0;
  for (let s = 0; s < 40; s++) for (const k of ['drone', 'bird']) right += Radar.KINDS[top(Radar.tell(Radar.picture(Radar.stare(k, 0, 5000 + s))))] === k;
  assert.ok(right >= 76, `${right} of 80`);
});

test('the person is not staff, the photo looks like staff', () => {
  assert.equal(Faces.CHECKS.yard.match, false); assert.ok(Faces.CHECKS.yard.best.score < 0.5);
  assert.equal(Faces.CHECKS.photo.match, true); assert.equal(Faces.CHECKS.photo.best.id, Faces.PEOPLE[2].id);
  assert.ok(Faces.CHECKS.photo.shift < Faces.LIVE);
});

test('of two official satellite alarms, the network picks the real fire', () => {
  const [fire, flash] = [0, 1].map((w) => Sky.fireIn(Sky.clues(w, Sky.ALARM)));
  assert.ok(fire > 0.9 && flash < 0.05, `${fire} ${flash}`);
});

test('the last evacuation program is the best: about sixty people down to thirty', () => {
  const fires = Many.members(100, 1043, { from: 112, mph: 18 }).map((m) => Many.TOWN.cut(Fire.arrivalMap({ from: m.from, mph: m.mph }, Fire.IGNITION, m.dead).arr));
  const all = Evac.tryAll(fires, 5.75);
  assert.equal(all.findLast((t) => t.kept).n, 7);
  assert.ok(all[0].people / all[7].people > 1.7);
  assert.ok(all.every((t) => t.run.cars === 916));
});
