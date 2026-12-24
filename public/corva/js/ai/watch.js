// Two watchers that sit on pages the company already had: which unit is about
// to fail (Equipment) and which customer is about to leave (Customers).

import { db, fmtMoney, esc, svcByName } from '../data.js';
import { ic, toast } from '../ui.js';
import { failures, churn, FACTS } from './predict.js';
import { propose } from './team.js';
import { ready } from './actions.js';

const pct = (p) => `${Math.round(p * 100)}%`, ring = (p, hot) => `<svg class="pring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" fill="none" stroke="#ececee" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" stroke="${hot ? '#e0433b' : '#d98a00'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(p * 113).toFixed(1)} 114" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle" font-size="11.5" font-weight="600" fill="#0b0b0c">${pct(p)}</text></svg>`;
const said = (r, X) => toast(r.status === 'paused' ? 'This assistant is paused' : r.status === 'waiting' ? 'Waiting for a yes on the AI team page' : 'Done', r.status === 'waiting' && { label: 'Open', run: () => X.route('ai') });
const busy = (kind, ok) => db.acts.some((a) => a.kind === kind && a.status !== 'declined' && ok(a.data));

let fm = null;
const fails = () => { const k = db.jobs.length + ':' + db.log.length; return fm?.k === k ? fm.v : (fm = { k, v: failures() }).v; };
export function failCard(X) {
  ready(); const all = fails(), top = all.filter((f) => !f.planned).slice(0, 5), exp = all.reduce((s, f) => s + f.risk, 0), money = X.role().money;
  return `<div class="card" id="fcast"><h3>${ic('eye')}Most likely to fail in the next 90 days<span class="sp"></span><span class="muted" style="font-weight:400">${all.length} units scored</span></h3>${top.map((f, i) => { const s = svcByName(f.svc), done = busy('offer_visit', (d) => d.asset === f.a.id); return `<div class="li wrap">${ring(f.p, f.p > 0.45)}<div class="grow"><b style="font-weight:500">${esc(f.a.type)}</b> <span class="muted">${esc(f.a.customer.name)}, ${esc(f.a.site.name)}</span><div class="whys" style="margin-top:4px">${f.why.map((w) => `<span>${esc(w.t)}</span>`).join('')}</div></div>${money ? `<span class="muted num">about ${fmtMoney(f.cost)} if it breaks, ${fmtMoney(s.price[0])} to check</span>` : ''}<button class="btn sm ${done ? '' : 'pri'}" data-fv="${i}" ${done ? 'disabled' : ''}>${done ? 'Offered' : 'Offer a visit'}</button></div>`; }).join('')}<p class="muted note-r">${money ? `Together, breakdowns would cost customers about ${fmtMoney(exp)} in 90 days. ` : ''}The model learned from ${FACTS.fail.trained?.toLocaleString('en-US') || 'thousands of'} simulated units and orders two units correctly ${Math.round(FACTS.fail.auc * 100)} times out of 100. A client's own records would replace the simulated ones.</p></div>`;
}
export function wireFail(X, again) {
  const top = fails().filter((f) => !f.planned).slice(0, 5);
  X.mb().querySelectorAll('[data-fv]').forEach((b) => (b.onclick = () => { const f = top[+b.dataset.fv], a = f.a; said(propose('unit', { kind: 'offer_visit', tool: 'offer_visit', what: `Offer ${a.customer.name} a ${f.svc.toLowerCase()} before it fails`, why: `${a.type}: ${pct(f.p)} chance to fail in 90 days. ${f.why.map((w) => w.t).join(', ')}`, conf: f.p, ref: a.id.slice(0, 40), data: { who: a.customer.id, site: a.site.id, svc: f.svc, asset: a.id, note: `${a.type}, ${f.why.map((w) => w.t).join(', ')}. A visit now costs less than a breakdown.` } }), X); again(); }));
}

export function churnCard(X) {
  ready(); const c = churn(), risk = c.rows.filter((r) => r.gone > 0.15 || r.quiet > r.pace * 2.5).slice(0, 4), money = X.role().money;
  return `<div class="card" id="ccast"><h3>${ic('eye')}Who may be leaving<span class="sp"></span><span class="muted" style="font-weight:400">${c.rows.length} customers scored in ${Math.round(c.ms)} ms</span></h3>${risk.map((r) => { const done = busy('win_back', (d) => d.who === r.c.id); return `<div class="li wrap">${ring(r.gone, r.gone > 0.4)}<div class="grow"><b style="font-weight:500">${esc(r.c.name)}</b> <span class="muted">${esc(r.c.contact)}</span><div class="whys" style="margin-top:4px">${r.why.map((w) => `<span>${esc(w)}</span>`).join('')}</div></div>${money ? `<span class="muted num">${fmtMoney(r.year)} a year</span>` : ''}<button class="btn sm ${done ? '' : 'pri'}" data-wb="${r.c.id}" ${done ? 'disabled' : ''}>${done ? 'Call planned' : 'Plan a call'}</button></div>`; }).join('') || '<div class="li muted">Everyone comes as often as usual.</div>'}<p class="muted note-r">Every customer has their own rhythm. The model (BG/NBD, used by retailers) learns it from ${db.jobs.length.toLocaleString('en-US')} visits here on your device, so ten quiet days can be normal for one and a warning for another.</p></div>`;
}
export function wireChurn(X, again) {
  X.mb().querySelectorAll('[data-wb]').forEach((b) => (b.onclick = () => { const r = churn().rows.find((x) => x.c.id === b.dataset.wb); said(propose('keep', { kind: 'win_back', tool: 'plan_call', what: `Call ${r.c.contact} at ${r.c.name}`, why: r.why.join(', '), conf: r.gone, value: 0, data: { who: r.c.id } }), X); again(); }));
}
export const top = () => ({ fail: fails().find((f) => !f.planned), gone: churn().rows[0] });
