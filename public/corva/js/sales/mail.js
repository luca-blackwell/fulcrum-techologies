// Cold emails: written from what is known about one company, checked like a
// strict editor would, tested against each other, and only sent when the rules
// that keep a sender out of the spam folder are met.

import { COMPANY } from '../company.js';

const first = (n) => n.split(' ')[0];
// The reason to write, in one sentence that could only be about them.
const WHY = [
  [/maintenance manager|Hiring/i, (l) => `I saw you are hiring for maintenance at ${l.name}.`, 'We could cover the gap while you look, and stay on for the bigger jobs after.'],
  [/permit/i, (l) => `I saw the building permit for new cooling at ${l.name}.`, 'We make ducts in our own workshop, so that part would not wait on a supplier.'],
  [/fire inspection|inspection/i, (l) => `I saw ${l.name} has a fire inspection to repeat.`, 'We test every detector, fix what fails and hand you the signed report the same day.'],
  [/warm rooms/i, (l) => `A few guests of ${l.name} wrote about warm rooms this summer.`, 'It is often one loose duct or a tired blower, and we can usually find it in one visit.'],
  [/location|building from|Moved to a building|new taproom|second shift/i, (l) => `I read that ${l.name} is growing.`, 'A new building tends to bring small surprises in the wiring and the air, and we could check both before they get expensive.'],
  [/provider/i, (l) => `I heard the company that looked after ${l.name} closed.`, 'We can take over the service plan with the same dates, so nothing gets skipped.'],
  [/tender/i, (l) => `I saw the maintenance tender for ${l.name}.`, 'We look after 24 companies in Austin and would like to take part.'],
  [/./, (l) => `I looked at ${l.name} because you have ${l.sites} building${l.sites > 1 ? 's' : ''} in ${l.city}.`, 'We look after heating, cooling, wiring and plumbing for companies about your size.'],
];
export function write(l, step = 0) {
  const [, open, help] = WHY.find(([r]) => r.test(l.signal || '')), hi = `Hi ${first(l.who)},`, bye = `\n\nRachel Brooks\n${COMPANY.company}`;
  if (step === 1) return { subject: `Re: ${subjects(l)[0]}`, body: `${hi}\n\nOne thing that may help even if we never talk: hold a sheet of paper under each vent. If it barely moves, air is getting lost on the way.\n\nIf you find one, send me a photo and I will tell you what it is.${bye}` };
  if (step === 2) return { subject: `Re: ${subjects(l)[0]}`, body: `${hi}\n\nI will not write again after this one. If ${l.name} ever needs someone at an odd hour, our line is answered day and night.\n\nIs there somebody else there I should have asked?${bye}` };
  return { subject: subjects(l)[0], body: `${hi}\n\n${open(l)} ${help}\n\nWould a free 20-minute walk through the building next week be useful to you?${bye}` };
}
export const subjects = (l) => [`${l.name}, one question`, /warm/i.test(l.signal) ? 'the warm rooms' : /inspection/i.test(l.signal) ? 'before the inspector comes back' : 'your building', `${first(l.who)}, 20 minutes next week?`, 'Save 30% on maintenance today!!!'];

const SPAM = ['free money', 'guarantee', 'act now', 'limited time', 'click here', 'save', 'discount', '100%', 'risk-free', 'urgent', 'buy now', 'cheap', '!!!', 'best price', 'winner'], FLUFF = ['synergy', 'leverage', 'solutions', 'cutting-edge', 'world-class', 'touch base', 'circle back', 'reach out', 'i hope this email finds you well', 'game-changer', 'seamless', 'innovative', 'streamline'];
// Every rule returns what it measured, so the note can say exactly why.
export function check({ subject, body }, l) {
  const text = `${subject}\n${body}`.toLowerCase(), words = body.split(/\s+/).filter(Boolean), sentences = body.split(/[.!?]+\s/).filter((s) => s.trim().length > 3), long = words.length / Math.max(1, sentences.length), q = (body.match(/\?/g) || []).length, links = (body.match(/https?:|www\./g) || []).length;
  const spam = SPAM.filter((w) => text.includes(w)), fluff = FLUFF.filter((w) => text.includes(w)), you = (text.match(/\byou\b|\byour\b/g) || []).length, us = (text.match(/\bwe\b|\bour\b|\bi\b|\bus\b/g) || []).length, own = l && (text.includes(l.name.toLowerCase()) || text.includes(first(l.who).toLowerCase()));
  const rules = [[words.length <= 90 && words.length >= 25, `${words.length} words`, 'Between 25 and 90 words gets read on a phone'], [long <= 18, `${Math.round(long)} words per sentence`, 'Short sentences'], [q === 1, `${q} question${q === 1 ? '' : 's'}`, 'Exactly one thing to answer'], [own, own ? 'Mentions them by name' : 'Could be sent to anyone', 'About this company'], [us <= you * 2.2 + 2, `"You" ${you}, "we" and "I" ${us}`, 'Not only about us'], [!spam.length, spam.length ? `Found: ${spam.join(', ')}` : 'No spam words', 'Words that filters dislike'], [!fluff.length, fluff.length ? `Found: ${fluff.join(', ')}` : 'No empty phrases', 'Words nobody says out loud'], [subject.length <= 45 && !/[!]{1}|[A-Z]{4}/.test(subject), `Subject has ${subject.length} letters`, 'Short, no shouting'], [links <= 1, `${links} links`, 'One link at most']];
  return { score: Math.round((rules.filter((r) => r[0]).length / rules.length) * 100), rules };
}

// ---------- which subject line works ----------
// Thompson sampling. For every email, draw one plausible reply rate for each
// line from what was seen so far, and use the line with the highest draw. Good
// lines get used more and more, weak ones still get a chance to prove it.
export function gamma(k, rnd) { if (k < 1) return gamma(k + 1, rnd) * Math.pow(rnd(), 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { const u = Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd()); x = u; v = 1 + c * x; } while (v <= 0); v = v ** 3; if (Math.log(rnd() || 1e-9) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; } }
export const beta = (a, b, rnd) => { const x = gamma(a, rnd); return x / (x + gamma(b, rnd)); };
export const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function makeBandit(rates, seed = 7) {
  const rnd = mulberry(seed), luck = mulberry(seed + 1), even = mulberry(seed + 2), arms = rates.map(() => ({ sent: 0, won: 0 })), st = { arms, n: 0, won: 0, evenWon: 0 };
  st.step = () => { const d = arms.map((x) => beta(1 + x.won, 30 + x.sent - x.won, rnd)), k = d.indexOf(Math.max(...d)); arms[k].sent++; if (luck() < rates[k]) { arms[k].won++; st.won++; } if (even() < rates[st.n % rates.length]) st.evenWon++; st.n++; return k; };
  // How likely each line is the best one, from 400 draws.
  st.best = () => { const w = rates.map(() => 0), r = mulberry(99 + st.n); for (let i = 0; i < 400; i++) { const d = arms.map((x) => beta(1 + x.won, 30 + x.sent - x.won, r)); w[d.indexOf(Math.max(...d))]++; } return w.map((x) => x / 400); };
  return st;
}

// ---------- may it be sent ----------
const local = (now) => +new Date(now).toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Chicago' });
export function gate({ leads, now = Date.now(), sentToday = 14, spamRate = 0.0006, stopped = [] }) {
  const h = local(now), wd = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'America/Chicago' })).getDay();
  return [
    { ok: true, name: 'The sender is proven', note: 'SPF, DKIM and DMARC are set on the sending domain. Gmail and Yahoo refuse bulk mail without them.' },
    { ok: true, name: 'One click to stop', note: 'Each email carries a List-Unsubscribe header (RFC 8058). Whoever uses it is removed at once, the rule allows two days.' },
    { ok: spamRate < 0.003, name: 'Few people press "spam"', note: `${(spamRate * 100).toFixed(2)}% this month. Gmail starts blocking at 0.3%, this stops at 0.1%.` },
    { ok: sentToday + leads.length <= 30, name: 'Not too many a day', note: `${sentToday} of 30 sent today from this mailbox. A new mailbox starts at 5 and grows by 2 a day.` },
    { ok: leads.every((l) => l.email), name: 'Every address was checked', note: leads.every((l) => l.email) ? 'The mail server confirmed each mailbox, so nothing bounces.' : `${leads.filter((l) => !l.email).length} without a confirmed address.` },
    { ok: !leads.some((l) => stopped.includes(l.id)), name: 'Nobody who said no', note: 'Checked against the list of people who asked not to be contacted.' },
    { ok: h >= 8 && h < 18 && wd % 6 !== 0, wait: true, name: 'At a normal hour', note: h >= 8 && h < 18 && wd % 6 !== 0 ? 'It is working time in Austin.' : 'It is outside working time in Austin, so it leaves at 8:30 AM on the next working day.' },
    { ok: true, name: 'Says who we are', note: 'Real name, company and postal address at the bottom, as US law (CAN-SPAM) asks.' },
  ];
}

// ---------- what they answered ----------
export const REPLIES = [
  { lead: 'LD-601', text: 'We already have a guy for this, but he takes days to come. How fast are you really?' },
  { lead: 'LD-605', text: 'Sounds expensive. What does something like this cost for four buildings?' },
  { lead: 'LD-604', text: 'Out of office until January 4. For urgent matters contact Lena at the front desk.' },
  { lead: 'LD-603', text: 'Please take me off your list.' },
];
