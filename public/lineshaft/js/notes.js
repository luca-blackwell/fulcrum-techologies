// Once a plan is approved, people have to hear about it. This writes those
// messages from the plan itself: who is affected, and what changes for them.
import { GROUPS, MACHINES, ITEMS, MODELS, SEATS } from './data.js';
import { NM } from './engine.js';
import { asked, isAsk, personOf, truckAfter } from './events.js';
import { personAt } from './trace.js';
import { money, soon, plural } from './util.js';

const DAY = 1440;
const what = (o) => `${o.asked ?? o.qty} ${o.product || MODELS[o.model].name}`;

// before: the session when the choice was made. after: with the plan in place.
export function notes(before, after, pick) {
  const { st, plan, hit } = after, now = st.cal.wall(st.t), out = [], k = asked(st, hit), at = (w) => soon(w, now).replace(':00', ''), truck = (w) => at(truckAfter(w)); // pumps leave with the 11 AM or 5 PM truck
  const add = (to, how, text) => out.push({ to, how, text });
  const first = (n) => n.split(' ')[0];

  // The customer who asked gets an answer.
  if (isAsk(hit)) {
    const o = st.orders[k], end = st.cal.end(plan.fin[k]), kept = o.due === before.st.orders[k].was;
    if (pick === 'later') add(o.customer, 'Email', kept ? `We looked at every way to do it, but we can’t move your ${what(o)} forward. They will be ready ${at(o.due)}, as promised.` : `We can’t make ${at(hit.due)}, but we can have your ${what(o)} ready ${at(o.due)}. Shall we go ahead?`);
    else add(o.customer, 'Email', end > o.due ? `Yes, we can do it, but not quite by ${at(hit.due)}. Your ${what(o)} will be ready ${truck(end)}.` : `Yes, we can. Your ${what(o)} will be ready ${at(o.due)}.`);
  }
  // Customers whose pumps will be late hear it now, with a date that holds.
  const late = st.orders.map((o, i) => ({ o, i, end: st.cal.end(plan.fin[i]) })).filter((x) => x.i !== k && x.end > x.o.due + 0.5 && x.end > now).sort((a, b) => b.o.pen - a.o.pen);
  for (const { o, end } of late.slice(0, 4)) add(o.customer, 'Email', `Your ${what(o)} will be ready ${truck(end)} instead of ${at(o.due)}. We’re sorry about the delay.`);
  if (late.length > 4) add(plural(late.length - 4, 'more customer'), 'Email', 'The same message, each with its own new date.');

  // Whoever has to do something about it.
  if (pick === 'overtime') add('Both shifts', 'Text', 'We’re staying open until midnight, tonight through Friday. The extra hours are paid. Tell your lead if you can’t make it.');
  if (pick === 'rush') add('Repair company', 'Text', `Please come now for the ${MACHINES[hit.m].name.toLowerCase()}. We approved the rush price of ${money(GROUPS[MACHINES[hit.m].g].rush)}.`);
  if (hit.kind === 'service') { const w = st.windows.findLast((x) => x.m === hit.m); if (w) add('Repair company', 'Email', `Please come ${at(st.cal.wall(w.a))} for the ${MACHINES[hit.m].name.toLowerCase()}. It’s shaking more each day and needs a new bearing. We’ve set four hours aside.`); }
  if (pick === 'outside') {
    const jobs = st.ops.filter((o, i) => plan.mach[i] === NM && plan.start[i] >= st.t), n = jobs.reduce((s, o) => s + o.qty, 0);
    if (n) add('Partner shop', 'Email', `Can you take ${plural(n, jobs[0].part.toLowerCase())} for ${GROUPS[MACHINES[hit.m].g].name.toLowerCase()} work? We’ll send ${jobs.length === 1 ? 'them in one batch' : `them in ${jobs.length} batches`} and the drawings are attached.`);
  }
  if (pick === 'second') { const l = st.lots[hit.lot]; add('Second supplier', 'Email', `Please send ${l.qty} ${ITEMS[l.item].name.toLowerCase()} for ${at(l.wall)}. The purchase order is attached.`); }
  if (pick === 'temp') add('Temp agency', 'Text', `We need a ${['machinist', 'technician', 'assembler'][SEATS[hit.s].skill]} in four hours, until ${at(after.until)}.`);
  if (hit.kind === 'person') add(first(personOf(hit, now)), 'Text', 'Got it, your work is covered. Get well soon.');
  if (hit.kind === 'delivery' && pick !== 'second') add(ITEMS[st.lots[hit.lot].item].supplier, 'Email', `Thanks for telling us. We planned around it, but ${at(st.lots[hit.lot].wall)} has to hold.`);
  if (hit.kind === 'scrap') add(ITEMS[1].supplier, 'Email', `${plural(hit.qty, 'pump')} failed our pressure test. We’re checking the castings and will send photos.`);

  // People on the floor, whose next job is not the one they expected.
  const next = (s, seat) => { let b = -1; s.st.ops.forEach((_, i) => { if (s.plan.seat[i] === seat && s.plan.start[i] >= after.st.t && (b < 0 || s.plan.start[i] < s.plan.start[b])) b = i; }); return b; };
  const moved = SEATS.map((_, s) => [next(before, s), next(after, s), s]).filter(([a, b]) => b >= 0 && a !== b && plan.start[b] < st.t + DAY / 2);
  if (moved.length) {
    const [, i, s] = moved.sort((a, b) => plan.start[a[1]] - plan.start[b[1]])[0], o = st.ops[i], w = st.cal.wall(plan.start[i]);
    add(moved.length > 1 ? `${first(personAt(s, w))} and ${moved.length - 1} more on the floor` : first(personAt(s, w)), 'Screen at the machine', `Change of plan. Next on ${MACHINES[plan.mach[i]].name.toLowerCase()}: ${o.qty} for ${st.orders[o.order].customer}, ${at(w)}.`);
  }
  return out;
}
export const noThanks = (st, hit) => { const k = asked(st, hit), o = st.orders[k]; return [{ to: o.customer, how: 'Email', text: hit.kind === 'sooner' ? `We can’t move your ${what(o)} forward this time. They will be ready ${soon(o.was, st.cal.wall(st.t)).replace(':00', '')}, as promised.` : `Thanks for asking. We can’t take on ${what(o)} by ${soon(hit.due, st.cal.wall(st.t)).replace(':00', '')}, and we’d rather say so now than be late.` }]; };
