// The approval desk and the replay behind it: every way we could think of to
// cheat, and the honest path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { T0, MACHINES } from '../../public/lineshaft/js/data.js';
import { begin, strike, choose, replay } from '../../public/lineshaft/js/session.js';
import { solve } from '../../public/lineshaft/js/planner.js';
import { Desk, newKey, words, digestOf, LIFETIME } from '../../public/lineshaft/js/desk.js';

const ROOM = 'abcdefgh2345', GR = MACHINES.findIndex((m) => m.id === 'GR');
const fix = (s, t, hit) => {
  const hurt = strike(s, t, hit), o = solve(hurt.st, hurt.before, hit, { budget: 60, committed: hurt.committed }).options[0];
  const done = choose(hurt, { lever: o.id, prio: o.prio, bias: o.bias });
  assert.ok(Math.abs(done.quote.total - o.total) < 1e-6, 'the session and the planner agree on the price');
  return done;
};
const week = fix(begin(), T0 + 1220, { kind: 'machine', m: GR });
const acts = JSON.parse(JSON.stringify(week.acts)), spend = week.quote.spend;
const dana = await newKey(), robert = await newKey();
const ask = async (list = acts, price = spend, key = dana, room = ROOM) => ({ type: 'open', pub: key.pub, acts: list, spend: price, sig: await key.sign(words.ask(ROOM, await digestOf(list))) });
const join = async (ticket, key = robert) => ({ type: 'join', pub: key.pub, ticket, sig: await key.sign(words.join(ROOM, ticket)) });
const answer = async (j, yes = true, key = robert, room = ROOM) => ({ type: 'answer', yes, sig: await key.sign(words.answer(room, j.digest, j.nonce, yes)) });
async function ready(now) { const d = new Desk(ROOM, null, now), o = await d.handle(await ask()), j = await d.handle(await join(o.ticket)); assert.ok(o.ok && j.ok); return { d, o, j }; }
const refused = (r, rule) => { assert.equal(r.ok, false); assert.equal(r.rule, rule); };

test('a week replays to the same cent after crossing the network', () => {
  let s = fix(week, T0 + 1700, { kind: 'person', s: 11 }); s = fix(s, T0 + 2400, { kind: 'delivery', lot: 13 });
  const r = replay(JSON.parse(JSON.stringify(s.acts)));
  assert.equal(r.plan.fees, s.plan.fees); assert.equal(r.quote.total, s.quote.total); assert.equal(r.spent, s.spent); assert.equal(r.alt.plan.fees, s.alt.plan.fees);
});

test('ask, scan, approve', async () => {
  const { d, o, j } = await ready();
  assert.equal(o.summary.spend, spend); assert.equal(j.summary.option, week.quote.name);
  assert.equal((await d.handle(await answer(j))).status, 'approved');
  assert.equal((await d.handle({ type: 'look' })).status, 'approved');
});

test('a refusal is final too', async () => {
  const { d, j } = await ready();
  assert.equal((await d.handle(await answer(j, false))).status, 'refused');
  refused(await d.handle(await answer(j)), 'Already answered');
});

test('cheating', async () => {
  refused(await new Desk(ROOM).handle(await ask(acts, 12)), 'Wrong price');
  refused(await new Desk(ROOM).handle(await ask(acts, NaN)), 'Wrong price');
  refused(await new Desk(ROOM).handle({ ...(await ask()), acts: [...acts, acts[0]] }), 'Bad signature');
  refused(await new Desk('zzzzzzzz2345').handle(await ask()), 'Bad signature');
  const { d, o, j } = await ready();
  refused(await d.handle(await ask()), 'Already asked');
  refused(await d.handle(await join(o.ticket, await newKey())), 'Wrong code');
  refused(await d.handle(await answer(j, true, dana)), 'Bad signature');
  refused(await d.handle({ ...(await answer(j, false)), yes: true }), 'Bad signature');
  refused(await d.handle(await answer(j, true, robert, 'zzzzzzzz2345')), 'Bad signature');
  assert.equal((await d.handle(await answer(j))).ok, true);
  refused(await d.handle(await answer(j)), 'Already answered');
});

test('the one who asks can’t also be the one who scans', async () => {
  const d = new Desk(ROOM), o = await d.handle(await ask());
  refused(await d.handle({ type: 'answer', yes: true, sig: '0'.repeat(128) }), 'Nobody signed in');
  refused(await d.handle(await join(o.ticket, dana)), 'Same device key');
  assert.equal((await d.handle(await join(o.ticket))).ok, true);
});

test('too late, and too many tries', async () => {
  let t = 1000; const { d, j } = await ready(() => t);
  t += LIFETIME + 1; refused(await d.handle(await answer(j)), 'Too late');
  const g = await ready();
  for (let i = 0; i < 25; i++) await g.d.handle({ type: 'answer', yes: true, sig: 'f'.repeat(128) });
  refused(await g.d.handle(await answer(g.j)), 'Already answered');
});

test('nonsense never gets further than the door', async () => {
  const a = acts[0], n = a.pick.prio.length;
  const bad = [null, [], 'x', {}, [null], [{}], Array(13).fill(a), [{ ...a, t: 'x' }], [{ ...a, t: NaN }], [{ ...a, t: -5 }], [{ ...a, hit: { kind: '__proto__' } }], [{ ...a, hit: { kind: 'machine', m: 99 } }], [{ ...a, hit: { kind: 'machine', m: 1.5 } }], [{ ...a, hit: { kind: 'delivery', lot: 0 } }],
    [{ ...a, pick: { ...a.pick, lever: 'free money' } }], [{ ...a, pick: { ...a.pick, prio: [1] } }], [{ ...a, pick: { ...a.pick, prio: Array(n).fill('9') } }], [{ ...a, pick: { ...a.pick, bias: Infinity } }], [{ t: a.t, hit: a.hit }]];
  for (const list of bad) assert.equal((await new Desk(ROOM).handle(await ask(list))).ok, false, JSON.stringify(list)?.slice(0, 80));
  for (const m of [null, 3, {}, { type: 'constructor' }, { type: 'handle' }, { type: 'join' }, { type: 'open' }]) assert.equal((await new Desk(ROOM).handle(m)).ok, false);
});

test('earlier outside work is not charged twice', () => {
  const again = strike(week, T0 + 1700, { kind: 'person', s: 11 }), o = solve(again.st, again.before, again.hit, { budget: 60, committed: again.committed }).options.find((x) => x.id === 'reshuffle');
  assert.ok(again.committed > 0); assert.ok(o.spend < again.committed, 'only new outside work counts as spending');
});
