import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, strike, choose, replay } from '../../public/lineshaft/js/session.js';
import { read } from '../../public/lineshaft/js/read.js';
import { samples, full } from '../../public/lineshaft/js/inbox.js';
import { clean, describe, tested, isAsk } from '../../public/lineshaft/js/events.js';
import { notes, noThanks } from '../../public/lineshaft/js/notes.js';
import { solve } from '../../public/lineshaft/js/planner.js';
import { audit } from '../../public/lineshaft/js/audit.js';
import { ownWeek, fromText } from '../../public/lineshaft/js/own.js';
import { SAMPLE } from '../../public/lineshaft/js/csv.js';
import { T0 } from '../../public/lineshaft/js/data.js';

const s = begin(), t = T0 + 1200; // Tuesday 10 AM
const got = (text, at = { s, t }) => { const r = read(text, at); return r.kind === 'hit' ? describe(strike(at.s, at.t, r.hit)) : r.question || r.say; };
const pick = (o) => ({ lever: o.id, prio: o.prio, bias: o.bias });

test('messages as people write them', () => {
  for (const [text, want] of [
    ['grinder just made a horrible bang and stopped', 'Grinder is down until Thu 11:00 AM'],
    ['the grindr is brokn', 'Grinder is down until Thu 11:00 AM'],
    ['Marcus here. grinder is out', 'Grinder is down until Thu 11:00 AM'],
    ['Lathe 2 is leaking coolant, down for 6 hours', 'Lathe 2 is down until Tue 4:00 PM'],
    ['packing line jammed, back by noon tomorrow', 'Packing is down until Wed 12:00 PM'],
    ['Morning, this is Joanna. I’ve got the flu, won’t be in till Thursday.', 'Joanna Webb is out until Thu 6:00 AM'],
    ['Priya is out all week', 'Priya Nair is out until next Mon 6:00 AM'],
    ['Our truck is stuck in the snow. Bronze will be 3 days late. Keowee Bronze', 'The bronze blanks delivery is three days late'],
    ['castings delayed until friday', 'The iron castings delivery is two days late'],
    ['Any chance of 14 more BW-200 by Friday? Harbor Point Marina', 'Harbor Point Marina wants 14 BW-200 by Fri 5:00 PM'],
    ['Need a dozen heavy pumps next Tuesday', 'New customer wants 12 BW-400 by next Tue 5:00 PM'],
    ['Silver Creek wants theirs Friday instead of next Monday', 'Silver Creek Resorts wants its 32 BW-400 by Fri 5:00 PM'],
    ['Tidewater Paper needs their order a day early', 'Tidewater Paper wants its 14 BW-400 by Wed 11:00 AM'],
    ['6 pumps for Lone Star just failed the pressure test, castings are cracked', '6 pumps for Lone Star Chemical failed the pressure test'],
    ['lathe is dead', 'Which lathe?'], ['someone called in sick', 'Who is out?'], ['Acme wants 20 pumps', 'By when?'],
    ['Grinder is fixed now', 'Good news needs no new plan.'],
  ]) assert.equal(got(text), want, text);
  assert.match(got('make 500 pumps by friday'), /too many/);
  assert.match(got('hello there'), /can’t tell/);
});
test('an answer to a question completes the message', () => {
  for (const text of ['lathe is dead', 'mill wont start', 'someone called in sick', 'Acme wants 20 pumps', '3 pumps leaking on the test bench']) {
    const r = read(text, { s, t }); assert.equal(r.kind, 'ask', text);
    for (const o of r.options) assert.equal(read(`${text}. ${o.add}`, { s, t }).kind, 'hit', `${text} / ${o.label}`);
  }
});
test('strange input never breaks the reader', () => {
  const words = 'grinder lathe 2 sick Joanna by friday 14 BW-200 late truck bronze Harbor Point failed pumps sooner until in days hours next ’ ( [ \\ * + ? $ 99999999999 0 -3 <b> 😀 cancel tomorrow'.split(' ');
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 1500; k++) {
    const text = Array.from({ length: 1 + (rnd() * 9 | 0) }, () => words[rnd() * words.length | 0]).join(' '), r = read(text, { s, t });
    assert.ok(['hit', 'ask', 'say'].includes(r.kind), text);
    if (r.kind === 'hit') assert.deepEqual(clean(r.hit, s, t), r.hit, text);
  }
  for (const x of [null, undefined, '', '   ', 'x'.repeat(5000), {}]) assert.ok(read(x, { s, t }).kind);
});
test('every message in the inbox can be solved, by the rules, and replays on the server', () => {
  const seen = new Set();
  for (const at of [{ s, t }, { s: ownWeek(fromText(SAMPLE)), t: T0 + 60, own: true }]) for (const m of samples(at.s, at.t)) {
    const hit = read(full(m), at).hit, now = strike(at.s, at.t, hit); seen.add(hit.kind);
    assert.deepEqual(audit(now.st, now.plan).bad, [], m.id);
    for (const o of solve(now.st, at.s.plan, hit, { budget: 60 }).options) {
      const after = choose(now, pick(o)); assert.deepEqual(audit(after.st, after.plan).bad, [], `${m.id}/${o.id}`);
      assert.ok(Math.abs(after.quote.total - o.total) < 0.01 && after.quote.name === o.name);
      for (const n of notes(now, after, o.id)) assert.ok(n.to && n.how && !/undefined|NaN|null|Infinity/.test(n.text), n.text);
      if (!at.own) assert.equal(replay(JSON.parse(JSON.stringify(after.acts))).plan.fees, after.plan.fees);
    }
    if (isAsk(hit)) assert.match(noThanks(now.st, hit)[0].text, /can’t/);
  }
  assert.deepEqual([...seen].sort(), ['delivery', 'machine', 'order', 'person', 'scrap', 'sooner']);
});
test('one thing after another still obeys the rules', () => {
  let x = s; const later = [t, t + 200, t + 420, t + 700, t + 1000, t + 1300];
  for (const [k, text] of ['Harbor Point needs 20 more BW-200 by Friday', 'grinder is dead', '4 pumps failed the pressure test', 'Mei is sick', 'Acme needs 60 BW-400 by next Tuesday', 'lathe 1 broke, 5 hours'].entries()) {
    let r = read(text, { s: x, t: later[k] }); if (r.kind === 'ask') r = read(`${text}. ${r.options[0].add}`, { s: x, t: later[k] });
    if (r.kind !== 'hit') continue;
    const now = strike(x, later[k], r.hit); assert.deepEqual(audit(now.st, now.plan).bad, [], text);
    x = choose(now, pick(solve(now.st, x.plan, r.hit, { budget: 60, committed: now.committed }).options[0])); assert.deepEqual(audit(x.st, x.plan).bad, [], text);
  }
  assert.ok(x.acts.length >= 5); assert.equal(replay(JSON.parse(JSON.stringify(x.acts))).plan.fees, x.plan.fees);
});
test('events that could not happen are refused', () => {
  const lot = s.st.lots.findIndex((l) => l.wall <= s.st.cal.wall(t)), order = s.st.orders.findIndex((_, i) => !tested(s.st, s.plan, i, 1, t));
  for (const h of [{ kind: 'machine', m: 19 }, { kind: 'machine', m: 3, hours: 1.5 }, { kind: 'person', s: 1, eve: 'x' }, { kind: 'delivery', lot }, { kind: 'order', who: 99, model: 1, qty: 5, due: 26940 },
    { kind: 'order', who: 1, model: 1, qty: 61, due: 26940 }, { kind: 'order', who: 1, model: 1, qty: 5, due: 1 }, { kind: 'sooner', order: 0, due: 26940 }, { kind: 'scrap', order, qty: 1 }, { kind: '__proto__' }, { kind: 'toString' }, null])
    assert.equal(clean(h, s, t), null, JSON.stringify(h));
  assert.deepEqual(clean({ kind: 'machine', m: 3, note: '<b>' }, s, t), { kind: 'machine', m: 3 });
});
