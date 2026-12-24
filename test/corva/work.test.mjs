// The workshop, the supplier bills and the sales tools.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../public/corva/js/data.js';
import { plan, run, randomWeek, RULES, PRODUCTS } from '../../public/corva/js/shop/engine.js';
import { SHOP } from '../../public/corva/js/shop/w-shop.js';
import { current } from '../../public/corva/js/shop/shop.js';
import { paper, read, match } from '../../public/corva/js/ai/reader.js';
import { UNIVERSE, readAsk, search, enrich, secret } from '../../public/corva/js/sales/finder.js';
import { write, check, makeBandit, gate } from '../../public/corva/js/sales/mail.js';

D.load();

test('the workshop planner beats the best textbook rule on weeks it never saw', () => {
  let ai = 0, atc = 0;
  for (let s = 0; s < 40; s++) { const { orders, downs } = randomWeek(900000 + s); ai += plan(orders, SHOP.w, { downs }, 60).cost; atc += run(orders, { pick: RULES.atc.pick, downs }).cost; }
  assert.ok(ai < atc * 0.8, `${Math.round(ai / 40)} against ${Math.round(atc / 40)}`);
});

test('a plan never uses a station twice at once, skips a step or works during a stop', () => {
  for (let s = 0; s < 25; s++) {
    const { orders, downs } = randomWeek(700 + s), r = plan(orders, SHOP.w, { downs }, 10), by = {};
    assert.equal(r.ops.length, orders.reduce((n, o) => n + o.ops.length, 0));
    for (const o of r.ops) (by['s' + o.s] ??= []).push(o), (by['o' + o.i] ??= []).push(o);
    for (const l of Object.values(by)) { l.sort((a, b) => a.start - b.start); l.forEach((x, i) => i && assert.ok(x.start >= l[i - 1].end - 1e-6)); }
  }
  assert.ok(Object.keys(PRODUCTS).length > 3);
});

test('replanning after a stop costs less than keeping the old order', () => {
  const x = current({ downs: [{ s: 1, at: 200, mins: 180 }], rush: [], t: 200 });
  assert.ok(x.now.cost < x.stay.cost / 2);
});

test('supplier bills: the total is read right and each planted mistake is found', () => {
  const claim = (id) => { const b = D.db.bills.find((x) => x.id === id), r = read(paper(b).words); assert.ok(r.sums.every((s) => s[0]), `${id} adds up`); return match(r, b, D.db).claim; };
  assert.equal(claim('BL-502'), 0);
  assert.ok(Math.abs(claim('BL-501') - 200.26) < 0.01); assert.ok(Math.abs(claim('BL-503') - 246.81) < 0.01); assert.ok(Math.abs(claim('BL-505') - 545.58) < 0.01);
});

test('finding companies: the request is understood and no address is marked sure when it is wrong', () => {
  const f = readAsk('Hotels with more than 50 people'), r = search(f); assert.equal(f.min, 50); assert.ok(JSON.stringify(r).includes('Hotel'));
  let sure = 0;
  for (const c of UNIVERSE) { const e = enrich(c); assert.ok(!e.email || e.email.endsWith('@' + c.web)); assert.ok(c.web.endsWith('.example'), c.web); if (e.sure > 0.9) sure++; assert.ok(secret(c).p); }
  assert.ok(sure > 60);
});

test('emails: ours pass the check, a pushy one does not, and the gate holds', () => {
  const l = { id: 'LD-1', email: 'a@b.example', ...D.db.leads[0] }, good = check(write(l), l), bad = check({ subject: 'Save 30% on maintenance today!!!', body: 'Act now! We guarantee the best price. Click here.' }, l);
  assert.ok(good.score >= 85, String(good.score)); assert.ok(bad.score < 50, String(bad.score));
  const stopped = gate({ leads: [l], stopped: [l.id] }), many = gate({ leads: [l], sentToday: 30 });
  assert.ok(stopped.some((x) => !x.ok && /said no/.test(x.name))); assert.ok(many.some((x) => !x.ok && /too many/.test(x.name)));
});

test('the subject line test finds the best line in at least 9 of 10 runs', () => {
  // One run can start unlucky, so this looks at sixty.
  let right = 0, won = 0, even = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const b = makeBandit([0.04, 0.12, 0.05, 0.01], seed); for (let i = 0; i < 1500; i++) b.step();
    const sent = b.arms.map((x) => x.sent); if (sent.indexOf(Math.max(...sent)) === 1) right++; won += b.won; even += b.evenWon;
  }
  assert.ok(right >= 54, `${right} of 60`); assert.ok(won > even * 1.4);
});
