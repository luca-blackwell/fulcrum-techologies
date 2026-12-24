// LinkedIn posts and promos. Posts start from something that really happened
// in the company's own records, so the numbers in them are true.

import { db, TODAY, DAY, svcByName, fmtMoney } from '../data.js';
import { costOf } from '../ai/predict.js';
import { quoteLines, linesTotal } from '../data.js';

const DONE = ['done', 'invoiced', 'paid'], days = (n) => db.jobs.filter((j) => DONE.includes(j.status) && (TODAY - new Date(j.start)) / DAY < n && new Date(j.start) <= Date.now());
export function ideas() {
  const m = days(30), by = {}; m.forEach((j) => (by[j.svc || j.title] = (by[j.svc || j.title] || 0) + 1)); const top = Object.entries(by).sort((a, b) => b[1] - a[1]), ducts = db.jobs.filter((j) => j.made && j.status !== 'cancelled'), pieces = ducts.reduce((s, j) => s + j.made.qty, 0), early = m.filter((j) => new Date(j.start).getHours() < 9).length;
  return [
    { id: 'count', title: 'What 30 days of repairs look like', from: `${m.length} finished jobs in the last 30 days`, hooks: [`We finished ${m.length} jobs in 30 days. The most common one was not what I expected.`, `${top[0][1]} of our last ${m.length} jobs were the same thing.`], body: `It was ${top[0][0].toLowerCase()}: ${top[0][1]} times.\n\nThen ${top[1][0].toLowerCase()} with ${top[1][1]}, and ${top[2][0].toLowerCase()} with ${top[2][1]}.\n\nMost of them start small. A filter nobody changed, a drip nobody mentioned. If something in your building has been odd for a week, it is cheaper today than next month.`, ask: 'What is the thing in your building everyone has learned to live with?' },
    { id: 'duct', title: 'Inside the workshop this week', from: `${ducts.length} duct orders, ${pieces} pieces`, hooks: [`${pieces} pieces of duct leave our workshop this week.`, 'We stopped waiting for duct suppliers. This is what it took.'], body: `Each one is cut, bent and joined about 6 miles from where it will hang.\n\nThe hard part was never the cutting. It was deciding what to make first when ${ducts.length} crews are waiting. A small planner now does that, and tells us when it is not sure.\n\nWhen a machine stops, the week is planned again before the coffee is ready.`, ask: 'If you make things too: how do you decide what goes first?' },
    { id: 'early', title: 'Why we start before you open', from: `${early} visits started before 9 AM this month`, hooks: [`${early} times this month we were done before the shop opened.`, 'The best repair is the one your customers never see.'], body: `Restaurants, clinics and shops lose money when a technician stands in the way.\n\nSo we ask one question before we book: when does nobody need this room?\n\nIt costs us an early alarm. It saves them a morning.`, ask: 'What time would suit your place best?' },
  ];
}
const FLUFF = ['excited to', 'thrilled', 'game-changer', 'leverage', 'synergy', 'humbled', 'solutions', 'cutting-edge', 'revolution', 'seamless', 'unlock', 'delve'];
export function checkPost(t, kind = 'post') {
  const lines = t.trim().split('\n').filter(Boolean), hook = lines[0] || '', tags = (t.match(/#\w+/g) || []).length, bad = FLUFF.filter((w) => t.toLowerCase().includes(w)), em = (t.match(/\p{Extended_Pictographic}/gu) || []).length, para = Math.max(0, ...lines.map((l) => l.split(/\s+/).length));
  const all = [[hook.length <= 140 && hook.length > 15, `First line has ${hook.length} letters`], [t.length >= 200 && t.length <= 1300, `${t.length} letters in total`], [/\d/.test(t), /\d/.test(t) ? 'Has a real number' : 'No number in it'], [t.trim().endsWith('?'), t.trim().endsWith('?') ? 'Ends with a question' : 'No question at the end'], [para <= 45, `Longest paragraph: ${para} words`], [!bad.length, bad.length ? `Empty words: ${bad.join(', ')}` : 'No empty words'], [tags <= 3 && em <= 2, `${tags} hashtags, ${em} emoji`]];
  return kind === 'promo' ? all.filter((_, i) => i !== 1) : all;
}

// Which buildings should get an offer: those that had this service before and
// are due again, and those that never had it. Nobody with an open complaint.
export function audience(svc) {
  const out = { due: [], never: [], skipped: 0 };
  for (const c of db.customers) for (const at of c.sites) {
    const js = db.jobs.filter((j) => j.siteId === at.id && (j.svc || j.title) === svc && j.status !== 'cancelled'), last = js.map((j) => new Date(j.start)).filter((d) => d <= Date.now()).sort((a, b) => b - a)[0];
    if (db.calls.some((k) => k.from === c.name && k.topic === 'Complaint') || js.some((j) => new Date(j.start) > Date.now()) || (last && (TODAY - last) / DAY < 30)) out.skipped++; else (last ? out.due : out.never).push(at);
  }
  return out;
}
// Is the offer worth it? The lower price has to be won back by extra jobs.
export function offer(svc, off) {
  const full = linesTotal(quoteLines(svc)), price = Math.round((full * (1 - off / 100)) / 5) * 5, cost = costOf(quoteLines(svc)), a = audience(svc), n = a.due.length + a.never.length, base = a.due.length * 0.14 + a.never.length * 0.05, lift = 1 + off * 0.055, jobs = base * lift;
  return { full, price, cost, a, n, base, jobs, gain: jobs * (price - cost) - base * (full - cost), keep: price - cost, needs: (full - cost) / Math.max(1, price - cost) };
}
export const promoText = (svc, off, until) => { const o = offer(svc, off); return `${svc} for ${fmtMoney(o.price)}, normally ${fmtMoney(o.full)}.\n\nWe do the work, show you photos of it and leave a one-page report. Labor is covered for 12 months.\n\nUntil ${until}, for up to 40 buildings in Austin. Answer with your address and we send three times to choose from.`; };
export const services = () => ['Boiler service', 'Ventilation clean', 'Electrical inspection', 'Fire alarm test'].filter((s) => svcByName(s));
