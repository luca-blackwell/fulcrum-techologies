// The building monitor: the heat model, the search for the cause and what happens after.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../public/corva/js/data.js';
import { check } from '../../public/corva/js/guard.js';
import * as M from '../../public/corva/js/climate/model.js';
import { ready } from '../../public/corva/js/ai/actions.js';
import { decide, configure, agent } from '../../public/corva/js/ai/team.js';
import { alerts } from '../../public/corva/js/smart.js';

D.load(); ready(); M.open();
const warned = () => alerts().some((a) => a.kind === 'room'), five = ['212', '213', '214', '215', '216'];

test('the cause fits which rooms are warm, also when one of them stayed cool', () => {
  assert.equal(M.cause(['214'])[0].id, 'units'); assert.equal(M.cause(['203', '214'])[0].id, 'units'); assert.equal(M.cause(M.PIPES.flat())[0].id, 'roof');
  M.PIPES.forEach((p, i) => { assert.equal(M.cause(p)[0].id, 'pipe' + i); assert.equal(M.cause(p.slice(1))[0].id, 'pipe' + i); });
  assert.ok(Math.abs(M.cause(five).reduce((s, x) => s + x.p, 0) - 1) < 1e-9);
});

test('only the five rooms on the stuck pipe are warm, with slow wifi', () => {
  assert.deepEqual(M.rooms.filter(M.isWarm).map((r) => r.id), five); assert.deepEqual(M.rooms.filter((r) => M.wifi(r) < 100).map((r) => r.id), five);
  assert.equal(Math.round(M.room('214').stuck), 79); assert.ok(warned()); // the alert says 79 too
  for (let i = 0; i < 300; i++) M.tick(1); assert.ok(M.room('214').temp < 80.5, 'left open, the page stays believable');
});

test('a no is a no, and above its limit it asks first', () => {
  configure(agent('climate'), { limit: 100 }, 'u1'); const x = M.handle(); assert.equal(x.status, 'waiting'); assert.equal(M.job(), undefined);
  decide(x.id, false, 'u1'); assert.equal(M.phase(), 'found'); configure(agent('climate'), { limit: 500 }, 'u1');
});

test('one repair is booked right after room 412, and everything recovers', () => {
  const had = D.db.stock[M.FIX.sku]; assert.equal(M.handle().status, 'done'); assert.equal(M.handle(), null, 'never booked twice');
  const j = M.job(), main = D.db.byId.get('J-20481'), next = D.db.byId.get('J-20482');
  assert.equal(j.techId, 't1'); assert.equal(Date.parse(j.start), Date.parse(main.start) + main.hours * 3600000); assert.ok(Date.parse(j.start) + j.hours * 3600000 <= Date.parse(next.start)); assert.equal(warned(), false);
  M.arrive(); assert.equal(M.phase(), 'onsite'); assert.ok(M.isWarm(M.room('214'))); M.finish(); assert.equal(M.phase(), 'fixed'); assert.equal(D.db.stock[M.FIX.sku], had - 1);
  for (let i = 0; i < 60; i++) M.tick(1); for (const r of M.rooms) { assert.ok(Math.abs(r.temp - r.set) < 0.6, `${r.id} ${r.temp}`); assert.ok(M.wifi(r) > 150); }
});

test('every change passes the rules the server uses', () => { for (const e of D.db.log) assert.equal(check(e), null, JSON.stringify(e).slice(0, 200)); });
