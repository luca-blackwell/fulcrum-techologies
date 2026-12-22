// Planning ahead: moves by hand, planned repairs, quotes, odds and what-ifs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES, T0 } from '../../public/lineshaft/js/data.js';
import { advance, NM } from '../../public/lineshaft/js/engine.js';
import { begin, strike, choose, rearrange, replay } from '../../public/lineshaft/js/session.js';
import { levers, search, doNothing } from '../../public/lineshaft/js/planner.js';
import { audit } from '../../public/lineshaft/js/audit.js';
import { listsOf, tryMove, around, odds, fits, follow } from '../../public/lineshaft/js/lists.js';
import { failAt, forecast, health, LIMIT, NOISE, nextFail } from '../../public/lineshaft/js/health.js';
import { weigh } from '../../public/lineshaft/js/service.js';
import { quote, pickDate } from '../../public/lineshaft/js/quote.js';
import { whatIf, CHANGES } from '../../public/lineshaft/js/whatif.js';
import { machineTime, whyWait, runsOut, totals } from '../../public/lineshaft/js/numbers.js';
import { cell, weekCSV, calendarFile } from '../../public/lineshaft/js/export.js';
import { fromText, ownWeek } from '../../public/lineshaft/js/own.js';
import { SAMPLE } from '../../public/lineshaft/js/csv.js';
import { rng } from '../../public/lineshaft/js/util.js';

const s0 = begin(), T = T0 + 1180, PT = MACHINES.findIndex((m) => m.id === 'PT');
const good = (st, plan, what) => assert.deepEqual(audit(st, plan).bad, [], what);
const solve = (s, budget = 60) => { const lv = levers(s.st, s.hit)[0], r = search(lv.apply(s.st), { budget }); return choose(s, { lever: lv.id, prio: r.prio, bias: r.bias }); };

test('when nothing happens, keeping the printed lists changes nothing', () => {
  for (const t of [T0 + 100, T, T0 + 2500, T0 + 4000]) { const st = advance(s0.st, s0.plan, t), p = doNothing(st, s0.plan); assert.equal(p.fees, 0); assert.deepEqual([...p.start], [...s0.plan.start]); }
});

test('hundreds of moves by hand: every one obeys the rules or is refused', () => {
  const r = rng(8), st = advance(s0.st, s0.plan, T), open = st.ops.map((_, i) => i).filter((i) => !st.fixed[i]); let done = 0;
  for (let k = 0; k < 400; k++) {
    const i = open[(r() * open.length) | 0], same = MACHINES.map((_, m) => m).filter((m) => MACHINES[m].g === st.ops[i].g), m = same[(r() * same.length) | 0], { seq } = listsOf(st, s0.plan), before = seq[m][(r() * seq[m].length) | 0] ?? null;
    if (before === i) continue;
    const x = tryMove(st, s0.plan, i, m, before); if (!x.ok) continue;
    done++; good(st, x.res, `move ${i}`); assert.equal(x.res.mach[i], m);
    if (before != null) assert.ok(x.res.start[i] <= x.res.start[before], 'the job goes first');
    if (k % 40 === 0) { const f = around(st, x.seq, x.turn, i, m, before, { budget: 80 }), res = follow(st, f.seq, x.turn); good(st, res, 'around'); assert.ok(res.fees <= x.res.fees + 1e-6); assert.equal(res.mach[i], m); if (before != null && f.seq[m].includes(before)) assert.ok(f.seq[m].indexOf(i) < f.seq[m].indexOf(before)); }
  }
  assert.ok(done > 150, String(done));
});

test('lists from outside are checked before they are used', () => {
  const st = advance(s0.st, s0.plan, T), { seq } = listsOf(st, s0.plan), copy = () => seq.map((l) => l.slice());
  assert.ok(fits(st, s0.plan, seq));
  const bad = [null, [], 'x', copy().slice(1), (() => { const c = copy(); c[1].pop(); return c; })(), (() => { const c = copy(); c[1].push(c[1][0]); return c; })(), (() => { const c = copy(); c[0].push(c[1].pop()); return c; })(), (() => { const c = copy(); c[NM].push(c[1].pop()); return c; })(), (() => { const c = copy(); c[1][0] = 1e9; return c; })(), (() => { const c = copy(); c[1][0] = '3'; return c; })()];
  for (const b of bad) { assert.equal(fits(st, s0.plan, b), false); if (b) assert.throws(() => replay([{ t: T, lists: b }])); }
});

test('a week with a move, a planned repair and a breakdown replays to the cent', () => {
  const st = advance(s0.st, s0.plan, T), i = listsOf(st, s0.plan).seq[1][1], x = tryMove(st, s0.plan, i, 2, null); assert.ok(x.ok);
  let s = rearrange(s0, T, x.seq); s = solve(strike(s, T + 30, { kind: 'service', m: PT, at: T0 + 2280 })); good(s.st, s.plan, 'service');
  s = solve(strike(s, T + 300, { kind: 'machine', m: 3 })); good(s.st, s.plan, 'breakdown'); good(s.alt.st, s.alt.plan, 'alt');
  const r = replay(JSON.parse(JSON.stringify(s.acts))); assert.equal(r.plan.fees, s.plan.fees); assert.equal(r.spent, s.spent); assert.equal(r.alt.plan.fees, s.alt.plan.fees);
});

test('planned repairs: at any time, on any machine, with every option', () => {
  MACHINES.forEach((_, m) => {
    const s = strike(s0, T + m * 40, { kind: 'service', m, at: T0 + 1500 + m * 130 }); good(s.st, s.plan, `service ${m}`); good(s.alt.st, s.alt.plan, `alt ${m}`);
    for (const lv of levers(s.st, s.hit)) { const w = lv.apply(s.st), r = search(w, { budget: 20 }); good(w, r.res, `service ${m} ${lv.id}`); }
  });
});

test('the worn machine really breaks, unless it is repaired first', () => {
  const at = failAt(s0.st, s0.plan, PT); assert.equal(nextFail(s0.st, s0.plan).m, PT); assert.ok(at > T0 + 1440 && at < T0 + 4800);
  const w = weigh(s0, T, PT); assert.ok(w.best.at < at, 'the slot it picks is in time'); assert.ok(w.rows.every((r) => r.total >= w.best.total));
  const s = strike(s0, T, { kind: 'service', m: PT, at: w.best.at }); assert.equal(failAt(s.st, s.plan, PT), Infinity); assert.ok(s.alt.plan.fees > s.plan.fees + 1000);
  const late = strike(s0, T, { kind: 'service', m: PT, at: Math.ceil(at) + 600 }); assert.ok(failAt(late.st, late.plan, PT) < Infinity, 'too late does not help');
  assert.deepEqual(MACHINES.map((_, m) => m).filter((m) => health(s0.st, s0.plan, m, T).warn), [PT]);
});

test('the forecast holds about as often as it says, and healthy machines stay quiet', () => {
  const r = rng(3), bell = () => { let u = 0; for (let i = 0; i < 12; i++) u += r(); return u - 6; }; let n = 0, held = 0, alarms = 0;
  for (let k = 0; k < 500; k++) {
    const base = 1 + r(), tau = 600 + r() * 1400, a = 0.005 + r() * 0.02, life = tau * Math.log((LIMIT - base) / a), now = life * (0.75 + r() * 0.22), p = [], q = [];
    for (let x = 60; x <= now; x += 60) p.push({ r: x, v: (base + a * Math.exp(x / tau)) * (1 + NOISE * bell()) }); for (let x = 60; x <= 6000; x += 60) q.push({ r: x, v: base * (1 + NOISE * bell()) });
    const f = forecast(p), left = life - p.at(-1).r; if (f?.rising) { n++; if (left >= f.left.soon && left <= f.left.late) held++; } if (forecast(q)?.rising) alarms++;
  }
  assert.ok(n > 400 && held / n > 0.7 && held / n < 0.9, `${held}/${n}`); assert.ok(alarms <= 5, `${alarms} false alarms`);
});

test('quotes: promises that can be kept, in their real price', () => {
  for (const ask of [{ model: 0, qty: 1 }, { model: 1, qty: 24 }, { model: 2, qty: 60 }]) {
    const rows = quote(s0, T, ask, null, { budget: 60 }), best = pickDate(rows); assert.equal(rows.length, 8);
    rows.forEach((r, i) => { assert.ok(r.chance >= 0 && r.chance <= 1 && r.fee >= 0); if (i) assert.ok(r.due > rows[i - 1].due); if (r.made) assert.ok(r.ready <= r.due + 0.5); });
    assert.ok(best.made, JSON.stringify(ask));
  }
});

test('what-ifs: a change never hurts, and the real week is left alone', () => {
  const was = JSON.stringify([s0.st.orders, s0.plan.fees]), base = whatIf(s0, { growth: 20 }, { budget: 60 }); assert.ok(base.fees > 0); assert.equal(whatIf(s0, { growth: 0 }, { budget: 10 }).fees, 0);
  for (const c of CHANGES) assert.ok(whatIf(s0, { growth: 20, changes: [c.id] }, { budget: 60, base }).fees <= base.fees + 1e-6, c.id);
  assert.equal(JSON.stringify([s0.st.orders, s0.plan.fees]), was);
});

test('numbers add up', () => {
  for (const r of machineTime(s0.st, s0.plan)) assert.ok(Math.abs(r.run + r.setup + r.down + r.wait - 4800) < 1, MACHINES[r.m].name);
  const t = totals(s0.st, s0.plan); assert.equal(t.onTime, t.due); assert.ok(t.touch > 0 && t.touch <= 1);
  s0.st.orders.forEach((_, k) => { const w = whyWait(s0.st, s0.plan, k); assert.ok(w.work > 0 && w.waits.every((x) => x.wait > 0)); });
  const o = odds(s0.st, listsOf(s0.st, s0.plan), { runs: 30 }); assert.ok(o.on.every((x) => x >= 0 && x <= 1));
  for (let i = 0; i < 5; i++) assert.ok(runsOut(s0.st, s0.plan, i, T) > T);
});

test('files: no formulas slip in, and calendars are well formed', () => {
  assert.equal(cell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"'); assert.equal(cell('-5'), "'-5"); assert.equal(cell('a,b'), '"a,b"');
  const lines = weekCSV(s0.st, s0.plan, T).split('\r\n'); assert.ok(lines.length > 100); const cal = calendarFile(s0.st, s0.plan, [0, 1, 2], 'A, B'); assert.equal(cal.match(/BEGIN:VEVENT/g).length, 3); assert.match(cal, /X-WR-CALNAME:A\\, B/);
});

test('a visitor’s own orders work on every new screen', () => {
  const own = ownWeek(fromText(SAMPLE)), t = T0 + 30; good(own.st, own.plan, 'own'); assert.ok(quote(own, t, { model: 1, qty: 5 }, null, { budget: 40 }).length === 8);
  whatIf(own, { growth: 30, changes: ['people'] }, { budget: 30 }); MACHINES.forEach((_, m) => assert.equal(health(own.st, own.plan, m, t).warn, false));
  const st = advance(own.st, own.plan, t); assert.equal(odds(st, listsOf(st, own.plan), { runs: 10 }).on.length, own.st.orders.length);
});
