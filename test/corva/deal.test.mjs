// The negotiator: it never breaks its limit, never invents another offer, and
// buys better than the simple ways.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../public/corva/js/data.js';
import { propose, decide, agent } from '../../public/corva/js/ai/team.js';
import { ready } from '../../public/corva/js/ai/actions.js';
import { poTotal } from '../../public/corva/js/smart.js';
import { begin, round, makeSeller, rng, costOf, compare, sit, versus, ROUNDS } from '../../public/corva/js/ai/deal.js';

D.load(); ready();

test('it buys for less than every simple tactic, from suppliers it never met', () => {
  const r = compare(90, 31000); assert.equal(r.over, 0);
  for (const k of ['first', 'split', 'steady']) assert.ok(r.cost.ai < r.cost[k], `${k}: ${r.cost.ai.toFixed(3)} against ${r.cost[k].toFixed(3)}`);
  assert.ok(r.cost.ai >= r.cost.perfect, 'nobody can beat knowing the price');
});

test('three suppliers: no offer above the limit, no going back on an offer, and another offer is only mentioned when it exists', () => {
  for (let s = 1; s <= 12; s++) {
    const r = rng(s), T = begin([0, 1, 2].map(() => makeSeller(r)), s, 1), before = [];
    while (!T.over) { before.push(T.lanes.map((l) => (l.state === 'gone' ? Infinity : costOf(l.theirs)))); round(T); }
    assert.ok(T.k <= ROUNDS);
    for (const l of T.lanes) { let last = -1; for (const e of l.log) if (e.by === 'us' && !e.out) { assert.ok(costOf(e.x) <= 1 + 1e-9, 'over the limit'); if (!e.take) { assert.ok(costOf(e.x) >= last - 0.0011, 'went back on its offer'); last = costOf(e.x); } if (e.rival != null) assert.ok(before[e.k - 1].some((c, i) => i !== l.i && Math.abs(c - e.rival) < 1e-9), 'made up an offer'); } }
    if (T.over.won != null) { const w = T.lanes[T.over.won]; assert.ok(T.lanes.every((l) => l.state === 'gone' || costOf(l.theirs) >= costOf(w.theirs) - 1e-9), 'did not take the best'); }
  }
});

test('a person as the supplier cannot push it over its limit', () => {
  const G = sit(5); for (let i = 0; !G.over && i < 20; i++) versus(G, { p: 1.4, d: 10, n: 15 });
  assert.equal(G.over, 'out'); for (const e of G.log) if (e.by === 'us' && !e.out) assert.ok(costOf(e.x) <= 1 + 1e-9);
});

test('small orders go out alone, big ones wait for a yes and then keep the agreed price', () => {
  const go = (total) => propose('buy', { kind: 'place_order', what: 'Order', value: total, data: { supplier: 'Juniper Trade', sku: 'LED-24', name: 'LED panels', qty: 120, total, days: 4, net: 60 } });
  const a = go(900); assert.equal(a.status, 'done'); assert.equal(poTotal(D.rec('pos', a.result)), 900);
  const n = D.db.pos.length, b = go(agent('buy').limit + 1); assert.equal(b.status, 'waiting'); assert.equal(D.db.pos.length, n);
  const id = decide(b.id, true, 'u1'); assert.equal(D.rec('pos', id).agreed, agent('buy').limit + 1);
});
