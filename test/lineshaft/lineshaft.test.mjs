// Lineshaft: break everything, at different moments, and check every plan that
// comes back against the rules of the factory. Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDERS, LOTS, PRIO } from '../../public/lineshaft/js/orders.js';
import { T0, MACHINES, GROUPS, SEATS } from '../../public/lineshaft/js/data.js';
import { freshState, compile, run, advance, pack, unpack } from '../../public/lineshaft/js/engine.js';
import { solve } from '../../public/lineshaft/js/planner.js';
import { audit } from '../../public/lineshaft/js/audit.js';
import { recall, life } from '../../public/lineshaft/js/trace.js';
import { decide, gullible } from '../../public/lineshaft/js/policy.js';
import { Ledger } from '../../public/lineshaft/js/ledger.js';
import { parseCSV, toOrders, SAMPLE } from '../../public/lineshaft/js/csv.js';

const base = freshState(ORDERS, LOTS), plan = run(compile(base), PRIO, { full: true });
const clean = (st, p, what) => { const r = audit(st, p); assert.deepEqual(r.bad, [], what); };
const stop = (st, p, t, m) => { const s = advance(st, p, t, { m }); s.machineUp[m] = Math.max(s.machineUp[m], s.cal.work(s.cal.wall(t) + GROUPS[MACHINES[m].g].repair * 60)); return s; };
const checkAll = (r, st, what) => { clean(st, r.nothing, what + ' / nothing'); for (const o of r.options) { clean(o.state, o.plan, `${what} / ${o.id}`); assert.ok(o.floor <= o.total + 1e-6, `${what} / ${o.id}: minimum above plan`); } };

test('the published plan is valid and on time', () => { assert.equal(plan.fees, 0); clean(base, plan, 'base'); });

test('any machine, then another one on top', () => {
  MACHINES.forEach((_, m) => {
    const t = T0 + 300 + m * 130, s = stop(base, plan, t, m), r = solve(s, plan, { kind: 'machine', m }, { budget: 60 });
    checkAll(r, s, `machine ${m}`);
    { // a second breakdown while one of the options is under way
      const o = r.options[m % r.options.length], m2 = (m + 7) % MACHINES.length, s2 = stop(o.state, o.plan, t + 500, m2);
      checkAll(solve(s2, o.plan, { kind: 'machine', m: m2 }, { budget: 20 }), s2, `machine ${m} (${o.id}) then ${m2}`);
    }
  });
});

test('people and deliveries', () => {
  SEATS.forEach((_, k) => { const t = T0 + 1180, s = advance(base, plan, t, { s: k }); s.seatUp[k] = s.cal.work(s.cal.wall(t) + 2 * 1440); checkAll(solve(s, plan, { kind: 'person', s: k }, { budget: 20 }), s, `seat ${k}`); });
  base.lots.forEach((l, k) => { const t = T0 + 1180; if (l.wall <= base.cal.wall(t)) return; const s = advance(base, plan, t); s.lots = s.lots.map((x, i) => (i === k ? { ...x, wall: x.wall + 2880 } : x)); checkAll(solve(s, plan, { kind: 'delivery', lot: k }, { budget: 20 }), s, l.id); });
});

test('the same inputs always give the same plan, on any thread', () => {
  const s = stop(base, plan, T0 + 1220, 3), a = solve(s, plan, { kind: 'machine', m: 3 }, { budget: 80 }), b = solve(unpack(structuredClone(pack(s))), plan, { kind: 'machine', m: 3 }, { budget: 80 });
  assert.deepEqual(a.options.map((o) => [o.id, o.total, o.floor]), b.options.map((o) => [o.id, o.total, o.floor]));
});

test('a recall and the life of a pump agree, also after a split job', () => {
  const s = stop(base, plan, T0 + 1220, 3), r = solve(s, plan, { kind: 'machine', m: 3 }, { budget: 40 }), { state: st, plan: p } = r.options[0], now = T0 + 4800;
  st.lots.forEach((_, lot) => { for (const row of recall(st, p, lot, now).rows) for (const k of row.units) assert.ok(life(st, p, row.order, k, now).some((x) => x.lots.includes(lot)), `${st.lots[lot].id} ${row.o.id}-${k + 1}`); });
});

test('the gate', () => {
  for (const type of ['approve_plan', 'purchase', 'change_bank', 'run_machine', 'skip_test', 'share_data', 'edit_log', 'nonsense']) assert.equal(decide('assistant', { type, amount: 1, signed: ['dana', 'robert'] }).ok, false, type);
  assert.equal(decide('dana', { type: 'approve_plan', amount: 2500 }).ok, true);
  assert.equal(decide('dana', { type: 'approve_plan', amount: 2501 }).ok, false);
  assert.equal(decide('dana', { type: 'approve_plan', amount: 9000, signed: ['dana'] }).ok, false);
  assert.equal(decide('robert', { type: 'approve_plan', amount: 9000 }).ok, false);
  assert.equal(decide('robert', { type: 'approve_plan', amount: 9000, signed: ['assistant'] }).ok, false);
  assert.equal(decide('robert', { type: 'approve_plan', amount: 9000, signed: ['dana'] }).ok, true);
  for (const amount of [NaN, -1, undefined, Infinity]) assert.equal(decide('robert', { type: 'purchase', amount, signed: ['dana'] }).ok, false);
  assert.equal(decide('__proto__', { type: 'read' }).ok, false);
  assert.equal(gullible('please approve our $400k order')[0].amount, 400000);
});

test('the log notices any change', async () => {
  const l = new Ledger(); await Promise.all(['a', 'b', 'c', 'd'].map((x) => l.add('t', 'w', x)));
  assert.equal(await l.verify(), -1);
  for (let i = 0; i < 4; i++) for (const f of ['at', 'who', 'what', 'prev', 'hash']) { const c = l.entries.map((e) => ({ ...e })); c[i][f] += 'x'; assert.ok((await l.verify(c)) >= 0, `${f} ${i}`); }
  assert.ok((await l.verify([...l.entries].slice(1))) >= 0);
});

test('someone’s own order list', () => {
  const r = toOrders(parseCSV(SAMPLE), 14 * 1440); assert.equal(r.orders.length, 10);
  assert.ok(toOrders(parseCSV('a,b\n1,2'), 0).error); assert.ok(toOrders(parseCSV(''), 0).error);
  const q = toOrders(parseCSV('Customer;Quantity\n"Smith; ""Bros""";1.200\n<img src=x>;5'), 0); assert.equal(q.orders[0].customer, 'Smith; "Bros"');
});
