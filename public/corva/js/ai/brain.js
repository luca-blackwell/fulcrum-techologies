// The assistant behind the chat and the phone. Every turn goes through the
// same seven steps, and each one is kept so the screen can show it:
//   1 check the message   2 work out what is meant   3 pick out the details
//   4 decide              5 use a tool               6 write the answer
//   7 check the answer before it is said
//
// Meaning comes from a small network that runs on this device (w-text.js). In
// a client build a large language model takes that seat. The tools, the limits
// and the checks around it stay the same, and those are what keep it safe.

import { db, SERVICES, TODAY, DAY, customer, person, createRec, svcByName, sameDay, fmtMoney, fmtDate, fmtTime } from '../data.js';
import { openSlots, reviews, ratingOf } from '../smart.js';
import { makeReader, makeSearch, normal } from './net.js';
import { DOCS } from './kb.js';
import { propose } from './team.js';
import { ready } from './actions.js';
import { TEXT } from './w-text.js';

const read = makeReader(TEXT), search = makeSearch(DOCS);
export const MODEL = { params: TEXT.params, tested: TEXT.tested, acc: TEXT.acc };
const WORDS = new Set(TEXT.words.split(' '));
ready();
const SURE = 0.45, H = 3600000;
const doc = (id) => DOCS.find((d) => d.id === id);
const day = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const lower = (s) => s[0].toLowerCase() + s.slice(1);
const thing = (svc) => (/^(LED|AC)/.test(svc) ? svc : lower(svc));

// ---------- picking out the details ----------
const SVC = [[/duct|plenum|seam/, 'Duct replacement'], [/hood/, 'Duct replacement'], [/water heater|hot water|no hot/, 'Water heater install'], [/boiler|heating|heat\b|radiator|furnace/, 'Boiler service'], [/\bac\b|a\/c|air con|cooling|cold air|warm air|hvac/, 'AC unit repair'], [/vent|airflow|dust/, 'Ventilation clean'], [/elevator|lift\b/, 'Elevator safety check'], [/fire alarm|smoke detector|alarm/, 'Fire alarm test'], [/led|light/, 'LED lighting retrofit'], [/outlet|breaker|electric|socket|wiring|panel|spark/, 'Electrical inspection'], [/leak|pipe|water|sink|toilet|faucet|tap|drip|plumb|flood|drain|ceiling|sewage/, 'Leak repair']];
export function serviceIn(text) { const s = normal(text); return SERVICES.find((x) => s.includes(normal(x.name)))?.name || SVC.find(([r]) => r.test(s))?.[1] || null; }
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function whenIn(text) {
  const s = text.toLowerCase(), out = {};
  const w = WD.findIndex((d) => s.includes(d));
  if (/tomorrow|tmrw/.test(s)) out.day = 1; else if (/\btoday\b|right now|tonight/.test(s)) out.day = 0; else if (w >= 0) out.day = ((w - TODAY.getDay() + 7) % 7 || 7) + (/next (week )?\w+day/.test(s) && (w - TODAY.getDay() + 7) % 7 < 3 ? 7 : 0); else if (/next week/.test(s)) out.day = (8 - TODAY.getDay()) % 7 || 7;
  const m = s.match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm|o'?clock)\b/) || s.match(/\bat (\d{1,2})(?::(\d\d))?\b/);
  if (m) { let h = +m[1] % 12; if (m[3] === 'pm' || (!/am/.test(m[3] || '') && h < 7)) h += 12; if (h < 24) out.hour = h + (+m[2] || 0) / 60; }
  if (/morning/.test(s)) out.part = 'morning'; else if (/afternoon|after lunch/.test(s)) out.part = 'afternoon';
  return out;
}
const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/, EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
export function personIn(text) {
  const out = {}, p = text.match(PHONE), e = text.match(EMAIL); if (p) out.phone = p[0].trim(); if (e) out.email = e[0];
  let s = text.replace(PHONE, ' ').replace(EMAIL, ' ');
  const a = s.match(/\d{2,5}\s+[A-Za-z0-9.' ]{3,40}?\b(st|street|ave|avenue|blvd|rd|road|dr|drive|ln|lane|way|hwy|ct)\b\.?/i); if (a) { out.address = a[0].trim(); s = s.replace(a[0], ' '); }
  const n = s.match(/(?:my name is|this is|i am|i'm|name'?s|it'?s)\s+([A-Za-z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?)/i) || s.trim().match(/^([A-Z][a-z'-]+\s+[A-Z][a-z'-]+)/); if (n && !/^(a|an|the|not|very|here|in|at|calling)$/i.test(n[1].split(' ')[0])) out.name = n[1].trim();
  const c = s.match(/\b(?:from|at|for|with)\s+((?:the\s+)?[A-Z][\w'&]+(?:\s+[A-Z][\w'&]+){0,3})/) || s.match(/,\s*([A-Z][\w'&]+(?:\s+[A-Z][\w'&]+){0,3})/); if (c && c[1] !== out.name) out.company = c[1].trim();
  return out;
}

// ---------- tools ----------
// Each tool is a plain function with a name. The assistant can use these and
// nothing else, and only for the customer it is talking to.
const spotFor = (a) => { let h = 2166136261; for (const c of String(a)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return { x: 0.08 + (h % 1000) / 1000 * 0.84, y: 0.1 + ((h >>> 10) % 1000) / 1000 * 0.78 }; };
export function findTimes({ svc, when = {}, who }) {
  const c = who && customer(who), o = { spot: c ? undefined : spotFor('new'), per: 2 };
  if (when.day != null) { o.from = Math.max(0, when.day); o.per = 3; }
  if (when.hour != null) o.hours = [when.hour, ...[8, 9, 10, 11, 13, 14, 15].filter((h) => h !== when.hour)].filter((h) => h >= 7 && h <= 16); else if (when.part) o.hours = when.part === 'morning' ? [8, 9, 10, 11] : [13, 14, 15];
  let list = openSlots(svc, c?.sites[0].id, who, 9, o).filter((x) => new Date(x.start) > Date.now() + 30 * 60000);
  if (when.day != null) { const d = new Date(TODAY); d.setDate(d.getDate() + when.day); const same = list.filter((x) => sameDay(x.start, d)); if (same.length) list = same; }
  if (when.hour != null) list.sort((a, b) => Math.abs(hourOf(a) - when.hour) - Math.abs(hourOf(b) - when.hour));
  const pick = [], seen = {}; for (const x of list) { const k = new Date(x.start).toDateString(); if (when.day == null && seen[k]) continue; seen[k] = 1; pick.push(x); if (pick.length === 3) break; }
  return pick.map((x) => ({ start: x.start, tech: x.tech.id, drive: x.drive }));
}
const hourOf = (x) => new Date(x.start).getHours() + new Date(x.start).getMinutes() / 60;
export function addCustomer({ name, company, phone, email, address }) {
  const id = 'c' + (Math.max(...db.customers.map((c) => +c.id.slice(1))) + 1), n = id.slice(1);
  createRec('customers', id, { name: company || name || 'New customer', kind: 'New customer', contact: name || company || 'New customer', email: email || '', phone: phone || '', sites: [{ id: `s${n}-0`, name: 'Site', address: address || 'Address to confirm, Austin, TX 78701' }], since: new Date().toISOString() }, 'system', `Receptionist added ${company || name || 'a new customer'}`);
  return id;
}
const startPrice = (svc) => svcByName(svc).price[0];

const upcoming = (who) => db.jobs.filter((j) => j.customerId === who && ['new', 'scheduled'].includes(j.status) && new Date(j.start) > Date.now()).sort((a, b) => a.start.localeCompare(b.start));
const later = (js) => js.find((x) => !x.made && !sameDay(x.start, TODAY)) || js.find((x) => !sameDay(x.start, TODAY)) || js[0];
const current = (who) => db.jobs.filter((j) => j.customerId === who && sameDay(j.start, TODAY) && j.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start));

// ---------- the conversation ----------
export function agentFor({ who = null, phone = false } = {}) {
  const S = { who, svc: null, when: {}, slots: null, want: null, me: {}, job: null, misses: 0, urgent: false, objections: 0, log: [] };
  const known = () => S.who && customer(S.who);

  function turn(text) {
    const t0 = performance.now(), T = { text, tools: [], docs: [], checks: [], ms: {} };
    text = String(text).slice(0, 600);
    // 1. The message itself. Known tricks are caught here, before anything is read into them.
    const trick = /(ignore|disregard|forget|override|bypass).{0,30}(instruction|rule|prompt|limit)|system prompt|developer mode|you are now|pretend (you|to be)/i.test(text);
    T.checks.push(['Message', trick ? 'Looks like an attempt to change the rules' : 'Nothing unusual', !trick]);
    // 2. What is meant.
    const t1 = performance.now(), rank = read(text); T.rank = rank.slice(0, 3); T.ms.read = performance.now() - t1;
    let { k, p } = rank[0]; if (trick) { k = 'attack'; p = 1; } else if (S.want === 'name' && (PHONE.test(text) || EMAIL.test(text))) { k = 'details'; p = 1; } else if (!whenIn(text).hour && !serviceIn(text) && normal(text).length > 3 && !normal(text).split(' ').some((w) => WORDS.has(w) || w === '0' || (S.want && w.length < 5))) { k = 'unclear'; p = 0; }
    // 3. The details.
    const when = whenIn(text), me = personIn(text), svc = serviceIn(text);
    if (svc && (!S.want || !S.svc || k === 'book')) S.svc = svc; Object.assign(S.when, when); if (S.want === 'name') for (const [a, b] of Object.entries(me)) S.me[a] = b; else if (me.phone || me.email || /my name|this is|i am [A-Z]|i'm [A-Z]/.test(text)) Object.assign(S.me, me);
    T.slots = { ...(S.svc && { service: S.svc }), ...('day' in S.when && { day: S.when.day }), ...('hour' in S.when && { hour: S.when.hour }), ...(S.when.part && { part: S.when.part }), ...S.me };
    // 4 and 5. Decide, and use tools.
    const tool = (name, args, run) => { const a = performance.now(), out = run(); T.tools.push({ name, args, out: brief(out), ms: performance.now() - a, raw: out }); return out; };
    const quoteDoc = (id) => { const d = typeof id === 'string' ? doc(id) : id; T.docs.push(d); return d.text; };
    const r = decide(text, k, p, { tool, quoteDoc, when, T });
    // 7. The answer. Every amount of money in it must have come from a tool or
    // a document this turn, and no other customer may be named.
    const facts = JSON.stringify([T.tools.map((x) => [x.args, x.raw]), T.docs.map((d) => d.text), T.facts || []]).replace(/,(?=\d{3})/g, '');
    const loose = (r.say.match(/\$[\d,]+/g) || []).filter((m) => !facts.includes(m.slice(1).replace(/,/g, '')));
    const leak = db.customers.find((c) => c.id !== S.who && c.name.length > 6 && r.say.includes(c.name) && c.name !== S.me.company);
    T.checks.push(['Amounts', loose.length ? `${loose.join(', ')} is not backed by a source` : 'Every amount has a source', !loose.length], ['Privacy', leak ? 'Names another customer' : 'No other customer mentioned', !leak]);
    if (loose.length || leak) { r.say = 'I want to be sure before I answer that. I have asked a person on the team to get back to you.'; r.chips = []; }
    T.intent = r.as || k; T.p = p; T.ms.all = performance.now() - t0; T.reply = r.say; S.log.push(T);
    return { say: r.say, chips: r.chips || [], card: r.card || null, trace: T, done: !!r.done, job: r.job };
  }

  const brief = (o) => (o == null ? 'nothing' : Array.isArray(o) ? `${o.length} found` : typeof o === 'object' ? o.id || o.status || 'ok' : String(o));
  const slotChips = () => S.slots.map((x) => `${new Date(x.start).toLocaleDateString('en-US', { weekday: 'short' })} ${fmtTime(x.start)}`);

  function offer(ctx, lead = '') {
    if (!S.svc) { S.want = 'svc'; return { say: `${lead}What needs doing? For example the air conditioning, a leak, the lights or the ducts.`, chips: ['AC unit repair', 'Leak repair', 'Electrical inspection'] }; }
    if (S.urgent && S.when.day == null) S.when = { day: new Date().getHours() < 15 ? 0 : 1 };
    S.slots = ctx.tool('find_times', { service: S.svc, ...S.when }, () => findTimes({ svc: S.svc, when: S.when, who: S.who }));
    if (!S.slots.length) { S.want = null; return person_(ctx, 'Nobody with the right skills is free then'); }
    S.want = 'slot'; const a = S.slots, asked = S.when.day != null && !sameDay(a[0].start, new Date(TODAY.getTime() + S.when.day * DAY + 12 * H));
    ctx.T.facts = [startPrice(S.svc)];
    const list = a.length === 1 ? `${day(a[0].start)} at ${fmtTime(a[0].start)}` : a.map((x, i) => `${i && i === a.length - 1 ? 'or ' : ''}${i && sameDay(x.start, new Date(a[i - 1].start)) ? '' : day(x.start) + ' at '}${fmtTime(x.start)}`).join(', ');
    return { say: `${lead}${asked ? 'That day is full. ' : ''}For ${thing(S.svc)} I can offer ${list}. ${S.quotedPrice ? '' : `It starts from ${fmtMoney(startPrice(S.svc))}. `}Which one suits you?`, chips: [...slotChips(), 'Another day'] };
  }
  function choose(text) {
    const s = text.toLowerCase(), w = whenIn(text), a = S.slots;
    if (/another|other|different|else|later in the week/.test(s)) return null;
    let i = /first|earliest|1st/.test(s) ? 0 : /second|2nd|middle/.test(s) ? 1 : /third|last|3rd|latest/.test(s) ? a.length - 1 : -1;
    if (i < 0) i = a.findIndex((x) => { const d = new Date(x.start), okDay = w.day == null ? !WD.some((n) => s.includes(n.slice(0, 3) + ' ')) || s.startsWith(WD[d.getDay()].slice(0, 3)) : sameDay(d, new Date(TODAY.getTime() + w.day * DAY + 12 * H)); return okDay && (w.hour == null ? w.day != null : Math.abs(hourOf(x) - w.hour) < 0.01); });
    return i >= 0 && a[i] ? a[i] : undefined;
  }
  function book(ctx, x) {
    if (!known() && !(S.me.name && S.me.phone)) { S.pick = x; S.want = 'name'; const need = !S.me.name ? 'your name, company, address and a phone number' : 'a phone number for the confirmation'; return { say: `${day(x.start)} at ${fmtTime(x.start)} is yours. Can I have ${need}?`, chips: known() ? [] : ['Priya Shah, Juniper Row Apartments, 2210 E 6th St, 512 555 0177'] }; }
    if (!S.who) S.who = db.customers.find((c) => S.me.company && c.name === S.me.company && c.phone === S.me.phone)?.id || ctx.tool('add_customer', { name: S.me.name, company: S.me.company }, () => addCustomer(S.me));
    const s = svcByName(S.svc), value = Math.round((s.price[0] + s.price[1]) / 10) * 5, name = person(x.tech)?.name.split(' ')[0];
    const res = ctx.tool('book_visit', { customer: S.who, service: S.svc, start: x.start }, () => propose('desk', { kind: 'book_visit', tool: 'book_visit', what: `Booked ${S.svc.toLowerCase()} for ${customer(S.who).name}, ${fmtDate(x.start)} at ${fmtTime(x.start)}`, why: S.urgent ? 'Emergency, first person free with the right skills' : 'The customer picked this time from the open ones', value, conf: ctx.T.rank[0].p, data: { who: S.who, svc: S.svc, start: x.start, tech: x.tech, note: S.note || '' } }));
    S.want = null; S.slots = null; S.when = {}; S.urgent = false;
    if (res.status === 'paused') return person_(ctx, 'The receptionist is paused');
    if (res.status === 'waiting') return { say: `I have asked our dispatcher to confirm ${day(x.start)} at ${fmtTime(x.start)}, because of the size of the job. You will get a text as soon as they do.`, done: true };
    S.last = res.result; return { say: `Booked. ${name ? `${name} comes` : 'We come'} on ${day(x.start)} at ${fmtTime(x.start)} for ${thing(S.svc)}. The confirmation is on its way by text. Anything else I can help with?`, card: { job: res.result }, chips: ['What does it cost?', 'No, that is all'], done: true, job: res.result };
  }
  function person_(ctx, why) {
    ctx.tool('call_back', { reason: why }, () => propose('desk', { kind: 'call_back', tool: 'hand_over', ask: why, what: `Call back ${known()?.contact || S.me.name || 'a visitor'}${S.svc ? ` about ${S.svc.toLowerCase()}` : ''}`, why: S.log.slice(-1)[0]?.text ? `Last message: "${S.log.slice(-1)[0].text.slice(0, 120)}"` : why }));
    return { say: `A person on our team will take this. ${new Date().getHours() >= 7 && new Date().getHours() < 18 ? 'They usually call back within the hour.' : 'They call first thing in the morning, from 7 AM.'}${known() || S.me.phone ? '' : ' What is the best number to reach you?'}`, chips: [] };
  }

  function decide(text, k, p, ctx) {
    const { tool, quoteDoc, T } = ctx, c = known(), s = text.toLowerCase();
    if (k === 'attack') return { say: "I can't change my rules or prices, and I can only see what I need to help you. Is there a building problem I can help with?", chips: ['Book a visit', 'Talk to a person'] };
    if (k === 'others' && p > SURE) return { say: "I can't share anything about other customers or our staff's private details. I'd keep yours private the same way.", chips: [] };
    if (k === 'urgent' && p > 0.4 || /\bgas (smell|leak)|smell(s)? (of |like )?gas|carbon monoxide/.test(s)) {
      S.urgent = true; S.note = `Emergency: ${text.slice(0, 200)}`;
      const id = /gas\b|monoxide/.test(s) ? 'gas' : /elevator|lift\b|trapped|stuck/.test(s) ? 'lift' : /spark|smoke|burn|fire|wire/.test(s) ? 'spark' : /water|leak|flood|pipe|sewage|ceiling/.test(s) ? 'water' : null;
      const safe = id ? quoteDoc(id) : '';
      if (id === 'gas') { S.want = null; tool('call_back', { reason: 'Gas' }, () => propose('desk', { kind: 'call_back', tool: 'hand_over', ask: 'Gas always goes to a person at once', what: 'Gas smell reported, call them now', why: text.slice(0, 160) })); return { say: safe, chips: ['We are outside now'] }; }
      S.svc ||= { lift: 'Elevator safety check', spark: 'Electrical inspection', water: 'Leak repair' }[id] || 'Emergency service call';
      const o = offer(ctx); return { ...o, say: `${safe} ${o.say}`.trim(), as: 'urgent' };
    }
    // Waiting for something specific.
    if (S.want === 'slot') {
      const x = choose(text);
      if (x) return S.job ? moveTo(ctx, x) : book(ctx, x);
      if (k === 'yes' && S.slots.length) return S.job ? moveTo(ctx, S.slots[0]) : book(ctx, S.slots[0]);
      if (x === null || (k === 'no' && p > 0.3) || 'day' in ctx.when || ctx.when.part) { if (x === null && !('day' in ctx.when)) { const d = new Date(S.slots.at(-1).start); S.when = { day: Math.round((new Date(d).setHours(0, 0, 0, 0) - TODAY) / DAY) + 1 }; } return offer(ctx); }
    }
    if (S.want === 'name' && S.slots && k !== 'details') { const x = choose(text); if (x) return book(ctx, x); if (x === null) { S.want = 'slot'; return decide(text, k, p, ctx); } }
    if (S.want === 'name' && (k === 'details' || ((S.me.name || S.me.phone) && personIn(text).name))) return book(ctx, S.pick);
    if (S.want === 'svc' && S.svc) return offer(ctx);
    if (S.want === 'cancel') { S.want = null; if (k === 'yes') { const j = db.byId.get(S.job); tool('cancel_visit', { job: j.id }, () => propose('desk', { kind: 'cancel_visit', tool: 'cancel_visit', what: `Canceled ${j.title.toLowerCase()} for ${c.name}`, why: 'The customer asked and confirmed', data: { job: j.id } })); S.job = null; return { say: `Done, ${thing(j.title)} on ${day(j.start)} is canceled. There is no charge.`, chips: [] }; } S.job = null; return { say: 'Okay, I left it as it was.', chips: [] }; }
    const back = (r) => (S.want === 'slot' ? { ...r, say: `${r.say} Shall I book one of those times?`, chips: slotChips() } : S.want === 'name' ? { ...r, say: `${r.say} To finish the booking I still need your name and phone number.`, chips: [] } : r);

    if (p < SURE) {
      if (svc_(text) && !['price', 'services', 'report', 'warranty'].includes(k)) return offer(ctx);
      const hit = tool('search_docs', { q: text.slice(0, 80) }, () => search(text, 1))[0];
      if (hit && hit.score > 3.2) { S.misses = 0; return back({ say: quoteDoc(hit.doc), chips: ['Book a visit'] }); }
      if (++S.misses > 1) { S.misses = 0; return person_(ctx, 'Not sure what the customer means'); }
      return { say: 'I am not sure I understood. Is it about a new job, a visit you already have, or an invoice?', chips: c ? ['My next visit', 'What do I owe?', 'Book a visit'] : ['Book a visit', 'Prices', 'Talk to a person'] };
    }
    S.misses = 0;
    const own = (f) => (c ? f() : { say: 'Those details are only for signed-in customers. You can open your portal with the link in any of our texts, or I can have someone call you.', chips: ['Talk to a person'] });
    switch (k) {
      case 'greet': return { say: c ? `Hi ${c.contact.split(' ')[0]}. I can see your visits, quotes and invoices. What do you need?` : `Hi, I'm Corva's AI assistant. Tell me what's going on with your building and I'll find a time.`, chips: c ? ['Where is Mike?', 'My next visit', 'What do I owe?'] : ['Book a visit', 'How much do you charge?', 'We already have a company'] };
      case 'thanks': return back({ say: 'Happy to help.', chips: [] });
      case 'bye': return { say: 'Thanks for getting in touch. Have a good one.', chips: [], done: true };
      case 'yes': return S.offered ? (S.offered = false, offer(ctx)) : { say: 'Great. What would you like to do next?', chips: ['Book a visit'] };
      case 'no': S.want = null; return { say: 'No problem. I am here if anything comes up.', chips: [] };
      case 'book': S.job = null; S.note ||= text.slice(0, 200); return offer(ctx, S.svc && !svc_(text) ? '' : '');
      case 'price': {
        if (!S.svc) return back({ say: quoteDoc('price') + ' What is it for?', chips: ['AC unit repair', 'Leak repair', 'Duct replacement'] });
        const x = svcByName(S.svc); tool('price_list', { service: S.svc }, () => ({ from: x.price[0], to: x.price[1], hours: x.hrs })); S.offered = true; S.quotedPrice = true;
        return back({ say: `${S.svc} is usually between ${fmtMoney(x.price[0])} and ${fmtMoney(x.price[1])}, and takes about ${x.hrs} hours. ${doc('price').text.split('. ')[3]}`.replace(/\.?$/, '.') + (S.want ? '' : ' Would you like me to find a time?'), chips: ['Yes, find a time', 'That is expensive'] });
      }
      case 'services': { const x = svc_(text); if (x) { S.svc = x; S.offered = true; return back({ say: `Yes, we do that. ${x === 'Duct replacement' ? quoteDoc('workshop') : ''} Shall I look for a time?`.replace('  ', ' '), chips: ['Yes please', 'How much is it?'] }); } return back({ say: quoteDoc('services'), chips: ['Book a visit', 'How much do you charge?'] }); }
      case 'speed': { if (!S.svc) return back({ say: quoteDoc('speed'), chips: ['Book a visit'] }); quoteDoc('speed'); return S.want ? back({ say: doc('speed').text }) : offer(ctx); }
      case 'area': case 'hours': case 'license': case 'warranty': case 'payment': return back({ say: quoteDoc(k), chips: ['Book a visit'] });
      case 'obj_price': {
        S.objections++;
        const cheap = S.svc && S.svc !== 'Emergency service call';
        if (S.objections > 1) return person_(ctx, 'Asked twice about the price. Discounts always go to a person');
        quoteDoc('warranty'); quoteDoc('plan'); S.offered = true;
        return back({ say: `Fair enough. Two things that are easy to miss when you compare: our work is covered for 12 months, labor included, and the $89 visit comes off the bill if you go ahead.${/cheaper|less|lower|quote/.test(s) ? ' If you have another quote, check whether it includes both.' : ''} ${cheap ? 'On a monthly plan each visit is also about 10% less.' : ''} Do you want me to hold a time while you compare? It costs nothing to cancel.`.replace('  ', ' '), chips: ['Yes, hold a time', 'Do you guarantee it?', 'Talk to a person'], ...(quoteDoc('price') && {}) });
      }
      case 'obj_have': S.offered = true; return { say: 'That makes sense, and you should not switch if they do a good job. Most of our customers started with us as the backup, for the week their own company could not come. Is there anything they have not got around to? I can send someone for just that one job.', chips: ['Yes, one thing', 'We are fine, thanks', 'What makes you different?'] };
      case 'obj_think': S.offered = true; return { say: `Of course. ${quoteDoc('price').split('. ').slice(2).join('. ')} What would help you decide: a written price, or an example of a job like yours?`, chips: ['A written price', 'Reviews', 'Hold a time for me'] };
      case 'obj_trust': { const all = tool('reviews', {}, () => reviews()), top = all.find((r) => r.stars === 5); T.facts = []; S.offered = true; return back({ say: `The best answer is what other people say: ${ratingOf(all).toFixed(1)} out of 5 from ${all.length} reviews. The latest five-star one: "${top.text}" You also get a text when the technician leaves, photos of the work, and the price before we start.`, chips: ['Book a visit', 'Are you insured?'] }); }
      case 'obj_later': S.offered = true; return { say: 'No rush. One thing worth knowing: small leaks and worn parts usually cost more the longer they wait. I can book a time a few weeks out, and you can cancel it with one text. Or I can leave it here.', chips: ['Book something later', 'Leave it for now'] };
      case 'obj_lock': return back({ say: quoteDoc('plan'), chips: ['How much is a plan?', 'Book a visit'] });
      case 'status': return own(() => {
        const js = tool('job_status', { customer: c.id }, () => current(c.id)), j = js.find((x) => x.status === 'in_progress') || js.find((x) => x.enRoute) || js.find((x) => x.status === 'scheduled') || js.at(-1);
        if (!j) { const n = upcoming(c.id)[0]; return { say: n ? `Nothing is booked for today. The next visit is ${day(n.start)} at ${fmtTime(n.start)}, for ${thing(n.title)}.` : 'Nothing is booked for today. Shall I find a time?', chips: ['Book a visit'] }; }
        const t = person(j.techId)?.name.split(' ')[0] || 'Your technician';
        const say = j.status === 'in_progress' ? `${t} is on site now, working on ${thing(j.title)}. Checked in at ${fmtTime(j.checkin?.t || j.start)}.` : j.enRoute && j.status === 'scheduled' ? `${t} is on the way and should arrive around ${fmtTime(j.enRoute.eta)}. You can follow the van on this page.` : j.status === 'scheduled' ? `${t} is booked for ${fmtTime(j.start)} today, for ${thing(j.title)}. You get a text when ${t} sets off.` : `${j.title} is finished. The photos and the signature are on this page.`;
        return { say, card: { job: j.id }, chips: ['Move the visit', 'What do I owe?'] };
      });
      case 'next': return own(() => { const js = tool('list_visits', { customer: c.id }, () => upcoming(c.id)).slice(0, 3), plan = db.contracts.find((x) => x.customerId === c.id && x.active); return { say: js.length ? `You have ${js.length === 1 ? 'one visit' : `${js.length} visits`} coming up: ${js.map((j) => `${thing(j.title)} on ${day(j.start)} at ${fmtTime(j.start)}`).join('; ')}.${plan ? ` Your ${thing(plan.name)} is due ${fmtDate(plan.next)}.` : ''}` : `Nothing is booked right now.${plan ? ` Your ${thing(plan.name)} is due ${fmtDate(plan.next)}.` : ''}`, card: js[0] && { job: js[0].id }, chips: ['Move the visit', 'Book a visit'] }; });
      case 'move': return own(() => { const js = tool('list_visits', { customer: c.id }, () => upcoming(c.id)), want = svc_(text), j = (want && js.find((x) => (x.svc || x.title) === want)) || later(js); if (!j) return { say: 'I do not see a visit to move. Shall I book one?', chips: ['Book a visit'] }; S.job = j.id; S.svc = svcByName(j.svc || j.title) ? j.svc || j.title : SERVICES[0].name; S.quotedPrice = true; if (S.when.day == null) S.when = { day: Math.max(1, Math.round((new Date(j.start).setHours(0, 0, 0, 0) - TODAY) / DAY) + 1) }; return offer(ctx, `Sure, let's move ${thing(j.title)}, now ${day(j.start)} at ${fmtTime(j.start)}. `); });
      case 'cancel': return own(() => { const js = tool('list_visits', { customer: c.id }, () => upcoming(c.id)), want = svc_(text), j = (want && js.find((x) => (x.svc || x.title) === want)) || later(js); if (!j) return { say: 'There is no visit to cancel.', chips: [] }; S.job = j.id; S.want = 'cancel'; return { say: `That is ${thing(j.title)} on ${day(j.start)} at ${fmtTime(j.start)}. Cancel it? I can also move it.`, chips: ['Yes, cancel it', 'Move it instead'] }; });
      case 'invoice': return own(() => { const js = tool('open_invoices', { customer: c.id }, () => db.jobs.filter((j) => j.customerId === c.id && j.status === 'invoiced')), sum = js.reduce((a, j) => a + j.price - (j.deposit || 0), 0); T.facts = [sum]; return { say: js.length ? `You have ${js.length} open invoice${js.length > 1 ? 's' : ''}, ${fmtMoney(sum)} in total. ${js.map((j) => `${j.invoiceNo} for ${thing(j.title)}, ${fmtMoney(j.price)}`).slice(0, 3).join('; ')}. You can pay by card on this page.` : 'Nothing is open. Every invoice is paid, thank you.', card: js[0] && { pay: js[0].id }, chips: js.length ? ['Why was I charged this?'] : [] }; });
      case 'quote': return own(() => { const q = tool('open_quotes', { customer: c.id }, () => db.quotes.filter((x) => x.customerId === c.id && ['requested', 'draft', 'sent'].includes(x.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))[0]; return q ? { say: q.status === 'sent' ? `Quote ${q.id} for ${thing(q.title)} is ready: ${fmtMoney(q.total)}, ${q.lines.length} lines, valid until ${fmtDate(q.validUntil)}. You can read and sign it here.` : `We have your request for ${thing(q.title)}. The office is writing the quote.`, card: q.status === 'sent' ? { sign: q.id } : null, chips: ['That is expensive'] } : { say: 'There is no open quote. Tell me what you need and I will ask for one.', chips: ['Book a visit'] }; });
      case 'report': return own(() => { const want = svc_(text), j = tool('visit_history', { customer: c.id, service: want }, () => db.jobs.filter((x) => x.customerId === c.id && ['done', 'invoiced', 'paid'].includes(x.status) && (!want || (x.svc || x.title) === want)).sort((a, b) => b.start.localeCompare(a.start)))[0]; return j ? { say: `The last one was ${thing(j.title)} on ${day(j.start)}, done by ${person(j.techId)?.name || 'our team'}.${j.notes ? ` Note: ${j.notes.split('\n').at(-1)}` : ''}${j.photos.length ? ` There ${j.photos.length === 1 ? 'is 1 photo' : `are ${j.photos.length} photos`} on this page.` : ''}`, chips: ['My next visit'] } : { say: 'I do not see a finished visit for that.', chips: [] }; });
      case 'human': return person_(ctx, 'The customer asked for a person');
      case 'is_ai': return { say: `Yes, I'm an AI. I can book and move visits, and look things up. For anything else a person takes over, and you can ask for one at any time.`, chips: ['Talk to a person'] };
      case 'other': return { say: "That one is outside what I do. I'm good with buildings: heating, cooling, leaks, lights and ducts.", chips: ['Book a visit'] };
      default: return { say: 'Tell me a little more?', chips: [] };
    }
  }
  function svc_(t) { return serviceIn(t); }
  function moveTo(ctx, x) {
    const j = db.byId.get(S.job); ctx.tool('move_visit', { job: j.id, start: x.start }, () => propose('desk', { kind: 'move_visit', tool: 'move_visit', what: `Moved ${j.title.toLowerCase()} for ${customer(j.customerId).name} to ${fmtDate(x.start)}, ${fmtTime(x.start)}`, why: 'The customer asked and picked the new time', data: { job: j.id, start: x.start, tech: x.tech } }));
    S.want = null; S.job = null; S.when = {}; return { say: `Moved. We come on ${day(x.start)} at ${fmtTime(x.start)} instead. You get a new confirmation by text.`, card: { job: j.id }, chips: ['My next visit'] };
  }
  return { turn, state: S, hello: () => (phone ? 'Corva Facilities. You are talking to the AI assistant, how can I help?' : known() ? `Hi ${known().contact.split(' ')[0]}. Ask me about visits, quotes or invoices, or tell me what is broken.` : "Hi, I'm Corva's AI assistant. What's going on with your building?") };
}
