// Get paid: who is late, when they will probably pay, and a reminder that a
// person would not mind getting.

import { db, customer, fmtMoney, fmtDate, esc, DAY } from '../data.js';
import { ic, toast } from '../ui.js';
import { propose } from './team.js';
import { ready } from './actions.js';
import { payday } from './predict.js';

let X; const V = { id: null, n: 12 };
export const bind = (c) => { X = c; ready(); };
const first = (n) => n.split(' ')[0], local = () => +new Date().toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Chicago' });

// What to do with one unpaid invoice, and why. The order of the rules matters.
export function plan(j) {
  const c = customer(j.customerId), p = payday(j), age = Math.floor(p.age), n = j.chased || 0, since = j.chasedAt ? (Date.now() - new Date(j.chasedAt)) / DAY : 99, sad = db.calls.some((k) => k.from === c.name && k.topic === 'Complaint') || db.reviews.some((r) => r.customerId === c.id && r.stars <= 2 && Date.now() - new Date(r.at) < 45 * DAY);
  const o = { j, c, p, age, n, tone: 0 };
  if (sad) return { ...o, act: 'person', why: `${first(c.contact)} is unhappy with us. Fix that first, then talk about money` };
  if (since < 7) return { ...o, act: 'wait', why: `Reminded ${since < 1 ? 'today' : `${Math.floor(since)} days ago`}. Never more than once a week` };
  if (n >= 3 || age > 75) return { ...o, act: 'person', why: age > 75 ? `${age} days. Another automatic message would not help` : 'Three reminders without an answer' };
  if (age < 14 || age <= p.typical) return { ...o, act: 'wait', why: `They normally pay on day ${p.typical}. Today is day ${age}` };
  return { ...o, act: 'write', tone: age > p.slow + 12 ? 2 : age > p.slow ? 1 : 0, why: age > p.slow ? `Later than 9 of 10 of their past payments (day ${p.slow})` : `Past their usual day ${p.typical}` };
}
export function note({ j, c, tone }) {
  const hi = `Hi ${first(c.contact)},`, inv = `${j.invoiceNo} for ${fmtMoney(j.price)}`, pay = `You can pay here: corva.example/pay/${j.invoiceNo.toLowerCase()}`;
  return [`${hi} the ${j.title.toLowerCase()} on ${fmtDate(j.start)} is still open, ${inv}. In case it got lost: ${pay.replace('You can pay here: ', '')}. Thanks, Dan at Corva`, `${hi} ${inv} is a little later than usual for you, so I wanted to check. Is something wrong with it, or is it waiting for someone? ${pay}. Dan at Corva`, `${hi} ${inv} is from ${fmtDate(j.start)}. If one payment is difficult right now, I can split it in two. Tell me what works, or ${pay[0].toLowerCase() + pay.slice(1)}. Dan at Corva, (512) 555-0100`][tone];
}
// Money in, day by day: 400 possible futures, drawn from each customer's own past.
export function forecast(jobs) {
  let s = 7; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }, runs = Array.from({ length: 400 }, () => new Float64Array(31)), P = jobs.map((j) => ({ j, p: payday(j) }));
  for (const r of runs) { for (const { j, p } of P) { const day = p.age > p.slow ? 3 + -Math.log(rnd() + 1e-6) * 12 : Math.max(0, p.typical + (rnd() + rnd() + rnd() - 1.5) * (p.slow - p.typical) * 1.6 - p.age); if (day <= 30) r[Math.ceil(day)] += j.price; } for (let d = 1; d <= 30; d++) r[d] += r[d - 1]; }
  return Array.from({ length: 31 }, (_, d) => { const v = runs.map((r) => r[d]).sort((a, b) => a - b); return [v[40], v[200], v[360]]; });
}

export function page() {
  const open = db.jobs.filter((j) => j.status === 'invoiced'), ps = open.map(plan).sort((a, b) => ({ person: 0, write: 1, wait: 2 }[a.act] - { person: 0, write: 1, wait: 2 }[b.act]) || b.age - a.age), by = (k) => ps.filter((x) => x.act === k), late = ps.filter((x) => x.age > 30), sum = (l) => l.reduce((s, x) => s + x.j.price, 0), f = forecast(open), sel = ps.find((x) => x.j.id === V.id) || by('write')[0] || ps[0], h = local(), quiet = h < 8 || h >= 21;
  X.header('Get paid', '<span class="muted">Unpaid invoices, and what to say about them</span>');
  const mx = f[30][2] || 1, pt = (d, v) => `${(34 + (d / 30) * 560).toFixed(1)} ${(130 - (v / mx) * 112).toFixed(1)}`, ACT = { person: ['st-cancelled', 'For a person'], write: ['st-in_progress', 'Write today'], wait: ['', 'Leave alone'] };
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Unpaid</span><b>${fmtMoney(sum(ps))}</b><small>${ps.length} invoices</small></div><div class="kpi"><span>Older than 30 days</span><b>${fmtMoney(sum(late))}</b><small class="${late.length ? 'dn' : ''}">${late.length} invoices</small></div><div class="kpi"><span>Write today</span><b>${by('write').length}</b><small>${by('person').length} are for a person</small></div><div class="kpi"><span>Left alone</span><b>${by('wait').length}</b><small>they normally pay by themselves</small></div></div>
    <div class="grid2"><div class="card"><h3>Money coming in, next 30 days</h3><svg viewBox="0 0 610 160" class="fore" role="img" aria-label="Expected payments"><path d="M${f.map((v, d) => pt(d, v[2])).join('L')}L${f.map((v, d) => pt(30 - d, f[30 - d][0])).join('L')}Z" fill="#0d9488" opacity=".15"/><path d="M${f.map((v, d) => pt(d, v[1])).join('L')}" fill="none" stroke="#0d9488" stroke-width="2.5"/>${[0, 10, 20, 30].map((d) => `<text x="${34 + (d / 30) * 560}" y="152" text-anchor="${d === 30 ? 'end' : 'middle'}" font-size="11" fill="#7a7a80">${d ? `day ${d}` : 'today'}</text>`).join('')}</svg><p class="note-r">In 14 days: <b>${fmtMoney(f[14][1])}</b> is likely, between ${fmtMoney(f[14][0])} and ${fmtMoney(f[14][2])} in 8 of 10 futures. Worked out from how each customer paid before.</p></div>
      <div class="card"><h3>Rules it cannot break</h3>${[['Only between 8 AM and 9 PM', quiet ? 'It is outside those hours in Austin now, so messages leave at 9 AM' : 'It is a normal hour in Austin now'], ['Once a week at most', 'And three times in total'], ['Never to someone with a complaint', 'A person calls instead'], ['No threats, no fees, no pressure', 'It asks if something is wrong and offers to split the payment']].map(([a, b]) => `<div class="li"><span class="tick">${ic('check')}</span><span class="grow"><b style="font-weight:500">${a}</b><span class="muted" style="display:block">${b}</span></span></div>`).join('')}</div></div>
    <div class="split"><div class="card"><h3>Invoices<span class="sp"></span><button class="btn sm pri" id="c-all" ${by('write').length ? '' : 'disabled'}>Send all ${by('write').length}</button></h3>${ps.slice(0, V.n).map((x) => `<button class="li ${x === sel ? 'sel' : ''}" data-c="${x.j.id}"><span class="grow"><b style="font-weight:500">${esc(x.c.name)}</b><small class="muted" style="display:block">${x.j.invoiceNo} · day ${x.age} · ${fmtMoney(x.j.price)}</small></span><span class="pill ${ACT[x.act][0]}"><i></i>${ACT[x.act][1]}</span></button>`).join('')}${ps.length > V.n ? `<div class="mform"><button class="btn" id="c-more" style="justify-content:center">Show ${Math.min(30, ps.length - V.n)} more</button></div>` : ''}</div>
      ${sel ? `<div class="card"><h3>${esc(sel.c.name)}<span class="sp"></span><span class="muted" style="font-weight:400">${sel.j.invoiceNo}</span></h3><div class="mform"><div class="dayl"><i style="left:${Math.min(96, (sel.p.typical / 60) * 100)}%"><span>usual day ${sel.p.typical}</span></i><i class="s" style="left:${Math.min(96, (sel.p.slow / 60) * 100)}%"></i><b style="left:${Math.min(98, (sel.age / 60) * 100)}%"><span>today, day ${sel.age}</span></b></div><p style="margin:0">${esc(sel.why)}.</p>${sel.act === 'write' ? `<div class="bubble">${esc(note(sel))}</div><div class="r"><button class="btn pri" id="c-one">${ic('send')}Send the text</button><span class="muted">${['Friendly', 'Asks if something is wrong', 'Offers to split it'][sel.tone]}</span></div>` : sel.act === 'person' ? `<p class="muted" style="margin:0">Call ${esc(sel.c.contact)}, ${esc(sel.c.phone || '')}. ${sel.n ? `${sel.n} reminders so far.` : ''}</p>` : '<p class="muted" style="margin:0">Nothing to do. Writing now would only annoy them.</p>'}</div></div>` : ''}</div></div>`;
  const $ = (q) => X.mb().querySelector(q), send = (list) => { const small = list.filter((x) => x.j.price <= 1000), big = list.filter((x) => x.j.price > 1000); let s; for (const g of [small, big]) if (g.length) s = propose('cash', { kind: 'remind', tool: 'send_reminder', what: g.length === 1 ? `Remind ${g[0].c.name} about ${g[0].j.invoiceNo}` : `Remind ${g.length} customers about an unpaid invoice`, why: g.length === 1 ? g[0].why : `${fmtMoney(sum(g))} in total, all past their usual day`, value: Math.max(...g.map((x) => x.j.price)), data: { jobs: g.slice(0, 60).map((x) => x.j.id) } }).status; toast(s === 'paused' ? 'Collections is paused' : big.length ? `${small.length} sent. ${big.length} above $1,000 wait for a person` : `${small.length} reminder${small.length === 1 ? '' : 's'} ${quiet ? 'ready for 9 AM' : 'sent'}`, big.length && { label: 'Open', run: () => X.route('ai') }); };
  X.mb().querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { V.id = b.dataset.c; const y = X.mb().scrollTop; page(); X.mb().scrollTop = y; })); const m = $('#c-more'); if (m) m.onclick = () => { V.n += 30; const y = X.mb().scrollTop; page(); X.mb().scrollTop = y; };
  $('#c-all').onclick = () => send(by('write')); const o = $('#c-one'); if (o) o.onclick = () => send([sel]);
}
