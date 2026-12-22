// Reads a message the way people write them and works out what happened:
//   "grinder just made a bang and stopped" -> the grinder is down.
// It knows this factory's machines, people, suppliers, customers and orders,
// and forgives spelling mistakes. When something is missing it asks, and what
// it assumed it says. Nothing it returns is trusted: events.js checks it.
import { GROUPS, G, MACHINES, SEATS, ITEMS, MODELS } from './data.js';
import { clean, tested, personOf, days, MAX_ORDER } from './events.js';
import { personAt } from './trace.js';
import { soon, dayName, plural } from './util.js';

const DAY = 1440, FIVE = 1020;
const NUMS = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const NUM = `\\d+(?:,\\d{3})*|(?:a )?couple(?: of)?|(?:a )?few|(?:a )?dozen|${Object.keys(NUMS).join('|')}`;
const value = (s) => { const w = s.trim().toLowerCase(); if (/^\d/.test(w)) return Number(w.replace(/,/g, '')); return NUMS[w] ?? NUMS[w.split(' ').find((x) => x !== 'a' && NUMS[x])] ?? 0; };

// ---------------------------------------------------------------- words
const KINDS = [
  ['mill5', 'impeller mills?|impeller machine|five[- ]?axis|5[- ]?axis'], ['mill', 'housing mills?|casting mill|body mill'], ['test', 'pressure test(?:er|ing)?(?: (?:rig|stand|bench))?|test (?:rig|stand|bench|cell)|tester|leak test'],
  ['asm', 'assembly(?: (?:bench(?:es)?|station|table))?|bench(?:es)?'], ['paint', 'paint(?:ing)? ?(?:booth|line|shop)|spray booth|booth'], ['pack', 'pack(?:ing|aging)(?: (?:line|station|table))?|crating|conveyor'],
  ['wash', '(?:parts? )?washer|washing machine'], ['lathe', 'lathes?|turning cent(?:er|re)'], ['grind', 'grinder|grinding machine|grinding wheel'], ['drill', 'drill(?: press)?|drilling machine|tapping machine'], ['bal', 'balancer|balancing machine'], ['saw', 'band ?saw|saw'],
];
const GOODS = [
  ['bar', 'steel bars?|bar stock|steel'], ['cast', 'iron castings?|castings?|iron'], ['blank', 'bronze blanks?|bronze|blanks'], ['motor', 'motors?'], ['seal', 'seal kits?|seals'],
];
const DOWN = /\b(down|broke|broken|break(?:s|ing)?|busted|stop(?:s|ped|ping)?|dead|died|dying|smok(?:e|es|ing)|leak(?:s|ing)?|jam(?:s|med)?|stuck|seized|bang|nois(?:e|es|y)|grinding noise|rattl\w*|screech\w*|vibrat\w*|spark\w*|fire|overheat\w*|crash(?:ed)?|shut (?:it )?(?:down|off)|won'?t (?:start|run|turn|move)|not (?:working|running|starting|turning)|isn'?t (?:working|running|starting)|quit|error|fault|alarm|trip(?:s|ped)|fail(?:s|ed|ing)?|kaput|offline|out of (?:order|action|service)|repair|(?:is|'s|went) out|needs? (?:fixing|parts|service|a (?:part|repair))|toast|shot|off)\b/i;
const FIXED = /\b(?:is|are|it'?s|now|all|got|been|'s)\s+(?:fixed|repaired|running again|working again|back (?:up|online|running)|up and running)\b|\b(?:fixed|repaired|running again|working again|back (?:up|online))\s*(?:now)?[.!]*$/i;
const SICK = /\b(sick|ill|flu|fever|covid|a cold|migraine|throwing up|hurt|injured|injury|hospital|doctor|dentist|er|accident|surgery|not (?:coming|going to make it)|won'?t (?:be (?:in|coming|there|able)|make it|come)|will not be in|can'?t (?:come|make it|work|be there)|call(?:ed|ing|s) (?:in|out|off)|no[- ]show|didn'?t show|day off|went home|going home|sent home|staying home|jury duty|quit)\b/i;
const AWAY = /\b(out|off|away|absent|missing|home)\b/i;
const LATE = /\b(late|later|delay(?:ed|s|ing)?|stuck|behind|slip(?:s|ped|ping)?|push(?:ed|ing)? (?:back|out)|held up|holding|snow\w*|storm|breakdown|broke down|won'?t (?:arrive|make it|get there|be there|ship)|not (?:coming|arriving|going to make it)|can'?t (?:deliver|ship|make it)|postpone\w*|miss(?:ed|ing)?|short(?:age)?|lost|customs|accident|strike|closed)\b/i;
const FAILED = /\b(fail(?:ed|s|ing|ure)?|leak(?:s|ed|ing)?|crack(?:s|ed)?|scrap(?:ped)?|reject(?:s|ed)?|defect(?:s|ive)?|bad|broken|burst|porous|no good|didn'?t (?:pass|hold)|not hold(?:ing)?)\b/i;
const WANT = /\b(need|needs|want|wants|order|ordering|buy|purchase|quote|send|sell|make|build|get|have|take|add|extra|more|another|additional|squeeze|fit|rush|looking for|could you|can you|can we|could we|would like|any chance|possible)\b/i;
const EARLY = /\b(earlier|sooner|early|instead(?: of)?|move(?:d)? (?:it |them |that |our order |the order )?up|bring (?:it |them |our order |the order )?forward|pull (?:it |them |our order |the order )?(?:in|forward)|ahead of schedule|ahead|faster|quicker|expedite|speed up|rush)\b/i;
const CANCEL = /\b(cancel(?:s|led|ling|ed)?|don'?t need|no longer need|call off|push(?:ed)? (?:it |our order |the order )?(?:back|out)|(?:no|not in a) (?:rush|hurry)|take your time)\b/i;

// ---------------------------------------------------------------- spelling
const near = (a, b, max) => {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i), back = null;
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (back && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], back[j - 2] + 1); // two letters swapped
    }
    back = row; row = next;
  }
  return row[b.length] <= max;
};
const PLAIN = 'grinder lathe washer balancer impeller housing assembly bench pressure paint booth packing bronze castings motors delivery tomorrow monday tuesday wednesday thursday friday broken stopped delayed earlier failed supplier truck saturday sunday leaking jammed smoking overheating stuck'.split(' ');
// Common words that are one letter away from something else.
const REAL = new Set('later early other their there these those three where which while would could should think thing point plant paint print bring being again right night light sight might after water under order offer never every steel still small smell start state stock store story study stuff style sugar noise booth boost broke woken token taken track trick trunk drunk brush crush batch match catch watch patch bench beach reach teach peach hours house horse worse first burst worst machine making taking waste paste lather bather father rather gather weather leather whether motor rotor voter packed packs stopping driller grinding painted painting pumps bumps jumps'.split(' '));
function mend(text, extra) {
  const vocab = [...PLAIN, ...extra], known = new Set(vocab);
  const fixes = [];
  const out = text.replace(/[A-Za-z][A-Za-z'’]{4,}/g, (w) => {
    const l = w.toLowerCase(); if (known.has(l) || REAL.has(l)) return w;
    const hit = vocab.find((v) => near(l, v, l.length > 7 && v.length > 7 ? 2 : 1) && l[0] === v[0] && l + 's' !== v && l !== v + 's');
    if (!hit) return w;
    fixes.push([w, hit]); return hit;
  });
  return { out, fixes };
}

// ---------------------------------------------------------------- dates
const WEEK = [['mon', 'mondays?|mon'], ['tue', 'tuesdays?|tues|tue'], ['wed', 'wednesdays?|weds?'], ['thu', 'thursdays?|thurs|thur|thu'], ['fri', 'fridays?|fri'], ['sat', 'saturdays?'], ['sun', 'sundays?']];
const HOUR = '(?:\\s*(?:at|by|before|around|,)?\\s*(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)|\\s+(?:at\\s+)?(noon|midday|morning|afternoon|evening|night))?';
function findDates(text, now) {
  const today = Math.floor(now / DAY), out = [];
  const time = (m, k) => {
    if (m[k]) { let h = Number(m[k]) % 12; if (/^p/i.test(m[k + 2])) h += 12; return { min: h * 60 + Number(m[k + 1] || 0), exact: true }; }
    const w = (m[k + 3] || '').toLowerCase();
    return w ? { min: { noon: 720, midday: 720, morning: 660, afternoon: FIVE, evening: 1200, night: 1200 }[w], exact: true } : { min: FIVE, exact: false };
  };
  const add = (re, f, k) => { for (const m of text.matchAll(new RegExp(`\\b(?:${re})${HOUR}\\b`, 'gi'))) { const d = f(m); if (d != null) { const t = time(m, k), early = t.exact ? null : /\b(noon|midday|(\d{1,2})\s*(am|pm))\s*(?:on\s*)?$/i.exec(text.slice(0, m.index)); if (early) { t.exact = true; t.min = early[2] ? (Number(early[2]) % 12 + (/p/i.test(early[3]) ? 12 : 0)) * 60 : 720; } out.push({ day: d, wall: d * DAY + t.min, exact: t.exact, a: m.index, b: m.index + m[0].length }); } } };
  WEEK.forEach(([, re], i) => add(`(next |this |on )?(?:${re})`, (m) => {
    let d = today - (today % 7) + i; if (d <= today) d += 7;
    if (/next/i.test(m[1] || '') && d - today < 7 && i > today % 7) d += 7; // "next Friday", said on a Tuesday
    return d;
  }, 2));
  add('tomorrow', () => today + 1, 1); add('today|tonight|end of (?:the )?day|eod', () => today, 1);
  add('(?:the )?end of (?:the |this )?week|eow|this week|(?:the )?weekend', () => today - (today % 7) + (today % 7 > 4 ? 11 : 4), 1);
  add('next week', () => today - (today % 7) + 7, 1);
  add(`in (${NUM}) days?`, (m) => today + value(m[1]), 2);
  add(`in (${NUM}) weeks?`, (m) => today + 7 * value(m[1]), 2);
  return out.sort((x, y) => x.a - y.a).filter((x, i, l) => !l.some((y, j) => j !== i && y.a <= x.a && y.b >= x.b && (y.b - y.a > x.b - x.a || j < i)));
}
function findSpan(text) {
  const m = new RegExp(`\\b(${NUM})(?:\\s+(?:more|full|whole|extra|business|working))?\\s*(-| )?\\s*(min(?:ute)?s?|h(?:ou)?rs?|h|days?|weeks?)\\b`, 'i').exec(text);
  if (m) { const n = value(m[1]), u = m[3].toLowerCase()[0]; if (n) return { min: n * (u === 'm' ? 1 : u === 'h' ? 60 : u === 'd' ? DAY : 7 * DAY), days: u === 'd' ? n : u === 'w' ? n * 7 : 0, a: m.index, b: m.index + m[0].length }; }
  const w = /\b(?:the )?(?:whole|entire|rest of the|all) week\b/i.exec(text); return w && { week: true, min: 0, days: 0, a: w.index, b: w.index + w[0].length };
}

// ---------------------------------------------------------------- who and what
function findMachine(text) {
  const found = [];
  for (const [id, re] of KINDS) {
    const all = new RegExp(`\\b(?:(first|second|third|1st|2nd|3rd)\\s+)?(?:${re})(?:\\s*(?:number|no\\.?|nr\\.?|#)?\\s*([1-3])\\b(?!\\s*(?:pumps?|units?|hours?|hrs?|days?|h\\b|min)))?`, 'gi');
    for (const m of text.matchAll(all)) if (!found.some((f) => f.a < m.index + m[0].length && f.b > m.index)) found.push({ id, n: Number(m[2]) || { f: 1, 1: 1, s: 2, 2: 2, t: 3, 3: 3 }[(m[1] || '')[0]?.toLowerCase()] || 0, a: m.index, b: m.index + m[0].length });
  }
  if (!found.length) { const m = /\bmill(?:\s*(?:number|no\.?|#)?\s*([1-3])\b)?/i.exec(text); if (m) found.push({ id: 'anymill', n: Number(m[1]) || 0, a: m.index, b: m.index + m[0].length }); }
  return found.sort((x, y) => (y.n > 0) - (x.n > 0) || x.a - y.a)[0] || null;
}
const FIRST = SEATS.flatMap((s) => [[s.day, s.i, false], [s.eve, s.i, true]]);
function findPerson(text) {
  for (const [name, s, eve] of FIRST) { const m = new RegExp(`\\b${name}\\b`, 'i').exec(text); if (m) return { s, eve, name, a: m.index, b: m.index + m[0].length }; }
  let best = null;
  for (const [name, s, eve] of FIRST) { const m = new RegExp(`\\b(?:${name.split(' ')[0]})\\b`).exec(text) || new RegExp(`\\b${name.split(' ')[0]}\\b`, 'i').exec(text); if (m && (!best || m.index < best.a)) best = { s, eve, name, a: m.index, b: m.index + m[0].length }; }
  return best;
}
const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function findCustomer(text, orders) {
  const names = [...new Set(orders.map((o) => o.customer))], first = new Map();
  for (const n of names) { const w = n.split(/\s+/)[0].toLowerCase(); first.set(w, (first.get(w) || 0) + 1); }
  let best = null;
  for (const n of names) {
    const w = n.split(/\s+/), tries = [n, ...(w.length > 1 && w[0].length + w[1].length > 7 ? [`${w[0]} ${w[1]}`] : []), ...(w[0].length > 4 && first.get(w[0].toLowerCase()) === 1 ? [w[0]] : [])];
    for (const t of tries) { const m = new RegExp(`(?<![\\p{L}\\d])${safe(t)}(?![\\p{L}\\d])`, 'iu').exec(text); if (m) { if (!best || m[0].length > best.b - best.a) best = { name: n, a: m.index, b: m.index + m[0].length }; break; } }
  }
  return best;
}
function findGoods(text) {
  for (const [i, it] of ITEMS.entries()) { const m = new RegExp(`\\b(?:${safe(it.supplier)}|${it.supplier.split(' ')[0]})\\b`, 'i').exec(text); if (m && !/^great$/i.test(m[0])) return { item: i, a: m.index, b: m.index + m[0].length }; }
  for (const [id, re] of GOODS) { const m = new RegExp(`\\b(?:${re})\\b`, 'i').exec(text); if (m) return { item: ITEMS.findIndex((x) => x.id === id), a: m.index, b: m.index + m[0].length }; }
  return null;
}
function findModel(text, orders) {
  const m = /\b(?:bw[- ]?)(100|200|400)s?\b/i.exec(text) || /\b(small|standard|heavy|industrial)(?=\s+(?:duty\s+)?(?:water\s+|industrial\s+)?(?:pump|unit|one))/i.exec(text);
  if (m) return { model: { 100: 0, small: 0, 200: 1, standard: 1, 400: 2, heavy: 2, industrial: 2 }[m[1].toLowerCase()], a: m.index, b: m.index + m[0].length };
  for (const o of orders) if (o.product && o.product.length > 3) { const p = new RegExp(`(?<![\\p{L}\\d])${safe(o.product)}(?![\\p{L}\\d])`, 'iu').exec(text); if (p) return { model: o.model, product: o.product, a: p.index, b: p.index + p[0].length }; }
  return null;
}
function findQty(text) {
  const near = new RegExp(`\\b(${NUM})(?=\\s+(?:(?:more|extra|additional|of|the|our|your|new|bad|good|small|heavy|standard|water|other)\\s+){0,3}(?:x\\b|pumps?|units?|pieces?|pcs|castings?|housings?|of them|more|extra))`, 'i').exec(text);
  const any = near && !/^an?$/i.test(near[1]) ? near : /(?<![\w$#.:-])(\d{1,3}(?:,\d{3})*|\d+)(?![\w:%]|\.\d)/.exec(text) || new RegExp(`\\b(couple(?: of)?|dozen|${Object.keys(NUMS).filter((w) => w.length > 2 && w !== 'one' && w !== 'few').join('|')})\\b`, 'i').exec(text);
  return any && value(any[1]) ? { n: value(any[1]), a: any.index, b: any.index + any[1].length } : null;
}

// ---------------------------------------------------------------- the reader
const say = (text) => ({ kind: 'say', say: text });
// Options are extra words: picking one reads the whole message again with it added.
const askFor = (question, options) => ({ kind: 'ask', question, options: options.map((o) => (Array.isArray(o) ? { label: o[0], add: o[1] } : { label: o, add: o })) });

// ctx: { s: the session, t: the open minute it is now }
export function read(raw, { s, t }) {
  const { st, plan } = s, now = st.cal.wall(Math.max(t, st.t)), today = Math.floor(now / DAY);
  const straight = String(raw ?? '').slice(0, 600).replace(/[’‘`]/g, "'");
  if (!/[\p{L}]{2}/u.test(straight)) return say('Write what happened, in your own words.');
  const names = [...FIRST.map(([n]) => n.split(' ')[0].toLowerCase()).filter((n) => n.length > 5), ...new Set(st.orders.map((o) => o.customer.split(/\s+/)[0].toLowerCase()).filter((n) => /^[a-z]{6,}$/.test(n))), ...ITEMS.map((i) => i.supplier.split(' ')[0].toLowerCase()).filter((n) => n.length > 5)];
  const { out: text, fixes } = mend(straight, names);
  const spans = [], chips = [], use = (f) => { if (f) spans.push(f.word ?? text.slice(f.a, f.b)); };
  const chip = (label, val, guess = false) => chips.push({ label, value: val, guess });

  const machine = findMachine(text), who = findPerson(text), cust = findCustomer(text, st.orders), goods = findGoods(text);
  const dates = findDates(text, now), span = findSpan(text), model = findModel(text, st.orders);
  // Numbers that belong to a date, a time or a model name are not quantities.
  let bare = text; for (const f of [...dates, span, model, machine]) if (f) bare = bare.slice(0, f.a) + ' '.repeat(f.b - f.a) + bare.slice(f.b);
  bare = bare.replace(/\b(?:so-?|order\s*#?\s*|#)\d+\b/gi, (m) => ' '.repeat(m.length)).replace(/\b\d{1,2}(?::\d\d)?\s*(?:am|pm)\b/gi, (m) => ' '.repeat(m.length));
  const qty = findQty(bare), so = /\bso-?(\d{4})\b/i.exec(text), byNumber = so ? st.orders.findIndex((o) => o.id.endsWith(so[1])) : -1;
  const customer = cust?.name ?? st.orders[byNumber]?.customer, until = dates.find((d) => d.wall > now);
  const finish = (hit) => {
    const ok = clean(hit, s, t); if (!ok) return say('That doesn’t fit what is happening at the factory right now. Try something else.');
    return { kind: 'hit', hit: ok, chips, spans: [...new Set(spans)].filter(Boolean), fixes };
  };

  if (/\b(?:is|are|all|'s)\s+(?:fine|ok|okay|good|great)\b/i.test(text) && !DOWN.test(text) && !SICK.test(text) && !LATE.test(text)) return say('Good news needs no new plan.');
  // Pumps that failed their test.
  if (FAILED.test(text) && qty && /\b(pumps?|units?|castings?|housings?|of them|pressure|test(?:ed|ing)?|leak\w*|crack\w*)\b/i.test(bare) && !(goods && /\b(truck|deliver\w*|shipment)\b/i.test(text)) && !/\b(machine|down|stopped)\b/i.test(text)) return scrap();
  // A machine.
  if (machine && (DOWN.test(cut(text, machine)) || !(SICK.test(text) || LATE.test(text) || WANT.test(text) || (who && AWAY.test(text))))) {
    if (FIXED.test(text) && !until && !/\b(not|isn'?t|until|when|after|before)\b/i.test(text)) return say('Good news needs no new plan.');
    if (!(machine && SICK.test(text) && who && !DOWN.test(cut(text, machine).replace(SICK, '')))) return broken();
  }
  // Someone who can't work.
  if (SICK.test(text) && !(goods || cust) || (who && AWAY.test(text) && !WANT.test(text)) || (who && SICK.test(text))) return sick();
  // A truck.
  if ((goods || /\b(truck|deliver(?:y|ies)|shipment|supplier|driver|freight)\b/i.test(text)) && LATE.test(text) && !(cust && !goods)) return late();
  // A customer.
  if (CANCEL.test(text) && (cust || byNumber >= 0 || /\border\b/i.test(text))) return say('That only makes the week easier, so there is nothing to solve.');
  if ((EARLY.test(text) || (byNumber >= 0 && until && !qty)) && customer && !/\b(more|extra|another|additional|new)\b/i.test(text)) return sooner();
  if (goods && !cust && !model && !/\bpumps?\b/i.test(text)) return LATE.test(text) ? late() : askFor(`What happened to the ${ITEMS[goods.item].name.toLowerCase()}?`, [['The truck is late', 'the truck is late']]);
  if (WANT.test(text) && (qty || model || cust || /\bpumps?\b/i.test(text))) return order();
  if (who) return askFor(`What happened to ${who.name.split(' ')[0]}?`, [['Is out sick', 'is sick'], ['Won’t be in this week', 'is sick all week']]);
  if (cust) return askFor(`What does ${cust.name} want?`, [['More pumps', 'wants more pumps'], ['Their order sooner', 'needs it sooner']]);
  if (/\b(power|electricity|blackout|flood\w*|tornado|earthquake)\b/i.test(text)) return say('That stops the whole building. Lineshaft plans around single problems here, so try one machine or one person.');
  if (DOWN.test(text) && !LATE.test(text.replace(DOWN, ''))) return askFor('Which machine?', ['Grinder', 'Lathe 1', 'Drill', 'Paint booth']);
  return say('I can’t tell what happened. Name a machine, a person, a delivery or a customer.');

  function cut(x, f) { return x.slice(0, f.a) + ' ' + x.slice(f.b); }

  function broken() {
    const kinds = machine.id === 'anymill' ? ['mill', 'mill5'] : [machine.id], all = MACHINES.map((m, i) => i).filter((i) => kinds.includes(GROUPS[MACHINES[i].g].id));
    const up = all.filter((i) => st.machineUp[i] <= t), pick = machine.n ? all.filter((i) => MACHINES[i].name.endsWith(' ' + machine.n)) : all;
    if (pick.length > 1) return askFor(`Which ${machine.id === 'anymill' ? 'mill' : GROUPS[G[machine.id]].name.toLowerCase()}?`, (up.length ? up : pick).map((i) => MACHINES[i].name));
    const m = pick[0] ?? all[0], g = GROUPS[MACHINES[m].g];
    use(machine); use(grab(DOWN, cut(text, machine)));
    if (st.machineUp[m] > t) return say(`${MACHINES[m].name} is already down until ${soon(st.cal.wall(st.machineUp[m]), now)}.`);
    chip('What', `${MACHINES[m].name} stopped`);
    let hours = null;
    if (until && /\b(until|till|by|back|before|fixed|up)\b/i.test(text)) { hours = Math.round((until.wall - (until.exact ? 0 : FIVE - 420) - now) / 60); use(until); } // "until Friday" means Friday morning
    else if (span?.week) { hours = Math.round(((today - (today % 7) + 7) * DAY + 360 - now) / 60); use(span); }
    else if (span && !/\bago\b/i.test(text)) { hours = Math.round(span.min / 60); use(span); }
    if (hours != null) hours = Math.min(240, Math.max(1, hours));
    chip('Repair', hours ? plural(hours, 'hour') : `${g.repair} hours, the usual for this machine`, !hours);
    return finish({ kind: 'machine', m, ...(hours && hours !== g.repair ? { hours } : {}) });
  }
  function sick() {
    if (!who) {
      const skill = machine && GROUPS[G[machine.id === 'anymill' ? 'mill' : machine.id]].skill;
      const busy = st.ops.map((o, i) => i).filter((i) => plan.start[i] <= t && plan.end[i] > t && plan.seat[i] >= 0 && (!machine || st.ops[i].skill === skill)).map((i) => personAt(plan.seat[i], now));
      return askFor('Who is out?', [...new Set([...busy, ...(machine ? SEATS.filter((x) => x.skill === skill).map((x) => x.i) : [1, 7, 11]).map((k) => personAt(k, now))])].slice(0, 4));
    }
    use(who); use(grab(SICK, text) || grab(AWAY, text));
    if (st.seatUp[who.s] > t) return say(`${who.name}’s station is already empty until ${soon(st.cal.wall(st.seatUp[who.s]), now)}.`);
    let n = 0;
    const back = until && /\b(until|till|back|return\w*|through|before|by)\b/i.test(text);
    if (back) { n = until.day - today + (/\bthrough\b/i.test(text) ? 1 : 0); use(until); }
    else if (span?.week || /\bthis week\b/i.test(text)) { n = 7 - (today % 7); use(span?.week ? span : grab(/\bthis week\b/i, text)); }
    else if (span?.days) { n = span.days; use(span); }
    else if (/\b(today|tonight)\b/i.test(text)) { n = 1; use(grab(/\b(today|tonight)\b/i, text)); }
    const guess = !n; n = Math.min(14, Math.max(1, n || 2));
    const hit = { kind: 'person', s: who.s, days: n, eve: who.eve };
    chip('Who', `${personOf(hit)}, ${['machinist', 'technician', 'assembler'][SEATS[who.s].skill]}`);
    let d = today + n; while (d % 7 > 4) d++;
    chip('Back', `${soon(d * DAY + 360, now)}`, guess);
    return finish(hit);
  }
  function late() {
    const next = st.lots.map((l, i) => i).filter((i) => st.lots[i].wall > now && (!goods || st.lots[i].item === goods.item)).sort((a, b) => st.lots[a].wall - st.lots[b].wall)[0];
    if (next == null) return say(goods ? `No more ${ITEMS[goods.item].name.toLowerCase()} is due this week, so nothing changes.` : 'No more deliveries are due, so nothing changes.');
    const l = st.lots[next]; let n = 0;
    use(goods); use(grab(LATE, text));
    if (span?.days) { n = span.days; use(span); } else if (span?.min >= 60 && !span.days) { n = Math.max(1, Math.round(span.min / DAY)); use(span); }
    else { const d = dates.find((x) => x.day > Math.floor(l.wall / DAY)); if (d) { n = d.day - Math.floor(l.wall / DAY); use(d); } }
    const guess = !n; n = Math.min(14, Math.max(1, n || 2));
    chip('What', `${ITEMS[l.item].name}, due ${soon(l.wall, now)}`, !goods); chip('Late by', days(n), guess);
    return finish({ kind: 'delivery', lot: next, ...(n === 2 ? {} : { days: n }) });
  }
  function scrap() {
    const can = st.orders.map((o, i) => i).filter((i) => tested(st, plan, i, 1, t) && (!customer || st.orders[i].customer === customer) && (byNumber < 0 || i === byNumber)).sort((a, b) => st.orders[a].due - st.orders[b].due);
    use(qty); use(grab(FAILED, text));
    if (!can.length) return say(customer ? `Nothing for ${customer} is on the pressure test right now.` : 'Nothing is on the pressure test right now.');
    if (!customer && can.length > 1) return askFor('Whose pumps?', [...new Set(can.map((i) => st.orders[i].customer))].slice(0, 4).map((n) => [n, `for ${n}`]));
    const o = st.orders[can[0]], n = Math.max(0, ...st.ops.filter((x, i) => x.order === can[0] && x.step === 10 && x.cont == null && plan.start[i] >= t).map((x) => x.qty - 1));
    use(cust); const q = Math.min(qty.n, n);
    chip('What', `${plural(q, 'pump')} failed the pressure test`, q !== qty.n); chip('Order', `${o.qty} for ${o.customer}, due ${soon(o.due, now)}`); chip('So', 'Those pumps are made again');
    return finish({ kind: 'scrap', order: can[0], qty: q });
  }
  function when(what) {
    const next = []; for (let d = today + 1; next.length < 4; d++) if (d % 7 < 5) next.push(d);
    return askFor(what, next.map((d) => [soon(d * DAY + FIVE, now).replace(/ 5:00 PM$/, ''), `by ${d - (d % 7) > today - (today % 7) && d % 7 > today % 7 ? 'next ' : ''}${dayName(d * DAY)}`]));
  }
  function sooner() {
    const open = st.orders.map((o, i) => i).filter((i) => st.orders[i].customer === customer && st.cal.end(plan.fin[i]) > now && (byNumber < 0 || i === byNumber)).sort((a, b) => st.orders[a].due - st.orders[b].due);
    use(cust); use(grab(EARLY, text));
    if (!open.length) return say(`Everything for ${customer} has already shipped.`);
    // "Monday instead of Thursday": the first date is the one they want.
    let want = dates.find((d) => d.wall > now && !/\b(?:instead of|not|rather than|from)\s*$/i.test(text.slice(0, d.a)));
    if (!want && !span?.days) return when('When do they need it?');
    if (!want) { use(span); want = { wall: st.orders[open[0]].due - span.days * DAY, exact: true }; }
    const oi = open.find((i) => st.orders[i].due > want.wall);
    if (oi == null) return say(`${customer} already gets its pumps by ${soon(st.orders[open[0]].due, now)}.`);
    const o = st.orders[oi]; if (want.b) use(want);
    chip('Who', customer); chip('Order', `${o.asked ?? o.qty} ${o.product || MODELS[o.model].name}, promised ${soon(o.due, now)}`); chip('Wants it', soon(want.wall, now), !want.exact);
    return finish({ kind: 'sooner', order: oi, due: want.wall });
  }
  function order() {
    const mine = st.orders.map((o, i) => i).filter((i) => st.orders[i].customer === customer), last = mine.find((i) => model?.product && st.orders[i].product === model.product) ?? mine.at(-1);
    if (!qty) return askFor('How many pumps?', [10, 20, 40].map((n) => [`${n}`, `${n} pumps`]));
    if (qty.n > MAX_ORDER) return say(`This demo factory takes up to ${MAX_ORDER} pumps in one order. ${qty.n.toLocaleString('en-US')} is too many.`);
    const want = until; if (!want) return when('By when?');
    const mo = model?.model ?? st.orders[last]?.model ?? 1;
    use(cust); use(qty); use(model); use(want);
    chip('Who', customer ?? 'New customer', !customer); chip('Wants', `${qty.n} ${model?.product ?? MODELS[mo].name}`, !model); chip('By', soon(want.wall, now), !want.exact);
    return finish({ kind: 'order', who: last ?? -1, model: mo, qty: qty.n, due: want.wall });
  }
}
const grab = (re, text) => { const m = re.exec(text); return m && { word: m[0] }; };
