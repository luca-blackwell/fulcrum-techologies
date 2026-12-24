// Corva's assistants: what they understand, what they may do alone, and what
// must stop for a person.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../public/corva/js/data.js';
import { check } from '../../public/corva/js/guard.js';
import { agentFor } from '../../public/corva/js/ai/brain.js';
import { runTests } from '../../public/corva/js/ai/evals.js';
import { propose, decide, configure, agent, waiting, can } from '../../public/corva/js/ai/team.js';
import { churn, failures, advise } from '../../public/corva/js/ai/predict.js';
import { coach } from '../../public/corva/js/ai/coach.js';

D.load();

test('the assistant passes every practice conversation and leaves no trace', async () => {
  const before = D.db.log.length, r = await runTests(agentFor, D.sandbox);
  assert.deepEqual(r.out.filter((x) => !x.ok).map((x) => `${x.name}: ${x.why}`), []);
  assert.ok(r.out.length >= 44);
  assert.equal(D.db.log.length, before);
});

test('an action above the limit waits, and runs only after a yes', () => D.sandbox(() => {
  let ran = 0; can('test_kind', () => { ran++; return 'ok'; });
  const a = agent('desk'); configure(a, { on: true, level: 2, limit: 100 }, 'u1');
  const small = propose('desk', { kind: 'test_kind', what: 'Small', value: 50 });
  assert.equal(small.status, 'done'); assert.equal(ran, 1);
  const big = propose('desk', { kind: 'test_kind', what: 'Big', value: 101 });
  assert.equal(big.status, 'waiting'); assert.equal(ran, 1); assert.ok(waiting().some((x) => x.id === big.id));
  decide(big.id, true, 'u1'); assert.equal(ran, 2);
  decide(big.id, true, 'u1'); assert.equal(ran, 2, 'a second yes does nothing');
  const no = propose('desk', { kind: 'test_kind', what: 'No', value: 500 }); decide(no.id, false, 'u1'); assert.equal(ran, 2);
  configure(a, { on: false }, 'u1'); assert.equal(propose('desk', { kind: 'test_kind', what: 'Off' }).status, 'paused');
}));

test('a reason to ask beats every level', () => D.sandbox(() => {
  can('gift', () => assert.fail('must not run'));
  assert.equal(propose('desk', { kind: 'gift', what: 'Discount', ask: 'It gives money away' }).status, 'waiting');
}));

test('the rules file takes the new records and still refuses odd ones', () => {
  const e = (coll, recId, rec = { id: recId }) => ({ id: 'abcdef123456', type: 'rec.create', coll, recId, rec, actor: 'u1' });
  for (const [c, id] of [['acts', 'AC-1'], ['agents', 'AG-1'], ['calls', 'CL-1'], ['leads', 'LD-1'], ['posts', 'PT-1'], ['bills', 'BL-1'], ['shop', 'SH-1'], ['customers', 'c12']]) assert.equal(check(e(c, id)), null, c);
  assert.ok(check(e('secrets', 'AC-1'))); assert.ok(check(e('acts', '../x')));
  assert.ok(check(e('leads', 'LD-1', { web: 'javascript:alert(1)' })));
});

test('the watchers find the customer who went quiet and rank units by risk', () => {
  const c = churn(); assert.ok(c.rows.length > 15);
  assert.ok(c.rows.slice(0, 2).some((r) => r.c.name === 'Cedar Spas')); assert.ok(c.rows.every((r) => r.gone >= 0 && r.gone <= 1));
  const f = failures(); assert.ok(f.length > 50); assert.ok(f.every((x, i) => !i || f[i - 1].p >= x.p));
});

test('the call coach scores a good call above a bad one', () => {
  const s = D.db.calls.filter((c) => c.lines?.length).map((c) => coach(c).score);
  assert.ok(s.length >= 3); assert.ok(s.every((x) => x >= 0 && x <= 100)); assert.ok(Math.max(...s) - Math.min(...s) > 25);
});

test('the price advisor lowers the chance as the price rises', () => {
  const q = D.db.quotes.find((x) => x.lines?.length), a = advise(q, q.lines);
  assert.ok(a.curve.every((x, i) => !i || x.p <= a.curve[i - 1].p + 1e-9));
  assert.ok(a.curve.every((x) => x.earn <= a.best.earn));
});
