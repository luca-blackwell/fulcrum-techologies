// The live map: real streets, a valid plan at every minute, and customers who
// are told the truth.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../../public/corva/js/data.js';
import { parse, unzip, reach, steps, snap, xy, milesOf, line } from '../../public/corva/js/map/net.js';
import { makeDay, FIRST, LAST } from '../../public/corva/js/map/clock.js';
import { VISITS } from '../../public/corva/js/map/today.js';
import { HQ, PLACES } from '../../public/corva/js/places.js';
import { canDo, driveMin } from '../../public/corva/js/smart.js';
import { YARD, spot } from '../../public/corva/js/biz.js';

D.load();
const file = async (n) => unzip(readFileSync(new URL(`../../public/corva/map/${n}`, import.meta.url)));
const g = parse(await file('roads.gz')), data = JSON.parse(new TextDecoder().decode(await file('day.gz'))), day = makeDay(g, data);
const node = (p) => snap(g, ...xy(p[1], p[2])), begin = (i) => (i[0] === 'd' ? i[2][0][0] : i[2]), end = (i) => (i[0] === 'd' ? i[2].at(-1)[1] : i[3]);

test('drives across Austin follow one-way streets and take a believable time', () => {
  const from = node(HQ), r = reach(g, from);
  assert.ok([...r.T].filter((t) => t < Infinity).length > g.N * 0.97, 'nearly every junction can be reached');
  const to = snap(g, ...xy(-97.7253, 30.4021)), l = line(g, steps(g, r, to)); // The Domain
  assert.ok(l.sec / 60 > 17 && l.sec / 60 < 32, `${l.sec / 60} min`); assert.ok(milesOf(l.m) > 13 && milesOf(l.m) < 21, `${milesOf(l.m)} miles`);
  for (const q of steps(g, r, to)) assert.ok(!(q & 1 && g.flag[q >> 1] & 32), 'wrong way on a one-way street');
});

test('no van is in two places, jumps, or drives a closed street', () => {
  for (const [vans, booked] of [...day.data.versions.map((v) => [day.plan(v.t), 0]), [data.booked, 1]]) for (const [id, items] of Object.entries(vans)) {
    items.forEach((i, n) => { assert.ok(end(i) >= begin(i) - 0.02); if (n) assert.ok(begin(i) >= end(items[n - 1]) - 0.05, `${id} overlaps`); });
    if (!booked) for (const i of items) if (i[0] === 'd') for (const [, , w, arcs] of i[2]) { let at = null; for (const q of arcs) { const a = q & 1 ? g.b[q >> 1] : g.a[q >> 1]; if (at !== null) assert.equal(a, at, 'a gap in the route'); at = q & 1 ? g.a[q >> 1] : g.b[q >> 1]; assert.ok(day.worlds[w].get(q >> 1) !== Infinity, `${id} on a closed street`); } }
  }
  for (const id of day.ids) { let p = null; for (let t = FIRST; t < LAST; t += 0.5) { const v = day.van(id, t); assert.ok(Number.isFinite(v.x + v.y)); if (p) assert.ok(Math.hypot(v.x - p.x, v.y - p.y) < 1100, `${id} jumps at ${t}`); p = v; } }
});

test('every visit happens once, by someone with the skill (Mike has the fixed story visits), and nobody is late', () => {
  for (const { t } of data.versions) {
    const vis = day.visits(t); assert.equal(new Set(vis.map((v) => v.job.id)).size, vis.length); assert.equal(vis.length, t < 712 ? 67 : 68);
    for (const v of vis) if (v.van !== 't1') assert.ok(canDo(D.person(v.van), v.job.svc), `${v.van} ${v.job.svc}`);
  }
  const end = day.visits(LAST); assert.equal(end.filter((v) => v.late).length, 0); assert.ok(day.visits(LAST, true).filter((v) => v.late).length >= 8);
  assert.ok(data.totals.plan.miles < data.totals.booked.miles * 0.8);
});

test('the schedule and the map show the same visits and addresses', () => {
  const today = D.db.jobs.filter((j) => D.sameDay(j.start, D.TODAY));
  for (const [id, site, svc, , tech] of VISITS) { const j = today.find((x) => x.id === id); if (!j) { assert.equal(tech, 't1'); continue; } assert.deepEqual([j.siteId, j.title, j.techId], [site, svc, tech]); }
  for (const c of D.db.customers) for (const s of c.sites) assert.equal(s.address, PLACES[s.id][0]);
  assert.ok(driveMin(YARD, spot({ id: 's0-0' })) > 5); assert.equal(driveMin(YARD, YARD), 0);
});
