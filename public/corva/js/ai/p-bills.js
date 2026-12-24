// Supplier bills: the invoice on the left, what was read from it, and whether
// it matches the order, the delivery and the price list.

import { db, fmtDate, esc } from '../data.js';
import { toast } from '../ui.js';
import { trace } from '../trace.js';
import { propose } from './team.js';
import { ready } from './actions.js';
import { paper, read, match, letter, money } from './reader.js';

let X; const V = { id: 'BL-501', scan: null }; const seen = {};
export const bind = (c) => { X = c; ready(); };
const ST = { new: ['st-in_progress', 'New'], cleared: ['st-done', 'Ready to pay'], paid: ['st-paid', 'Paid'], disputed: ['st-invoiced', 'Asked supplier'] };
export const work = (b) => { const p = paper(b), r = (seen[b.id] ||= read(p.words)); return { p, r, m: match(r, b, db) }; };

export function page() {
  const all = db.bills.map((b) => ({ b, ...work(b) })), open = all.filter((x) => x.b.status === 'new'), caught = all.filter((x) => x.b.status !== 'paid').reduce((s, x) => s + x.m.claim, 0), { b, p, r, m } = all.find((x) => x.b.id === V.id) || all[0], wait = db.acts.find((a) => a.ref === b.id && a.status === 'waiting');
  X.header('Supplier bills', '<span class="muted">Read, compared, then paid or questioned</span>');
  const col = { no: '#7c5cff', po: '#7c5cff', head: '#9aa0a8', sku: '#3b5bfd', name: '#3b5bfd', q: '#0d9488', p: '#0d9488', x: '#0d9488', sub: '#d98a00', freight: '#d98a00', tax: '#d98a00', total: '#d98a00' };
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Bills this week</span><b>${all.length}</b><small>${open.length} to check</small></div><div class="kpi"><span>Overcharges found</span><b>$${money(caught)}</b><small>in ${all.filter((x) => x.m.issues.length && x.b.status !== 'paid').length} bills</small></div><div class="kpi"><span>Asked back</span><b>$${money(all.filter((x) => x.b.status === 'disputed').reduce((s, x) => s + (x.b.claim || 0), 0))}</b><small>waiting for the supplier</small></div><div class="kpi"><span>Time to read one</span><b>${Math.max(...all.map((x) => x.r.ms)).toFixed(1)} ms</b><small>on this device</small></div></div>
    <div class="split bl"><div class="card">${all.map((x) => `<button class="li ${x.b.id === b.id ? 'sel' : ''}" data-b="${x.b.id}"><span class="grow"><b style="font-weight:500">${esc(x.b.supplier)}</b><small class="muted" style="display:block">${esc(x.b.no)} · ${fmtDate(x.b.date)} · $${money(x.r.total)}</small></span>${x.b.status === 'new' && x.m.issues.length ? `<span class="pill st-cancelled"><i></i>$${money(x.m.claim)} wrong</span>` : `<span class="pill ${ST[x.b.status][0]}"><i></i>${ST[x.b.status][1]}</span>`}</button>`).join('')}<div class="mform"><button class="btn pri" id="b-all" ${open.length ? '' : 'disabled'} style="justify-content:center">Check all ${open.length}</button></div></div>
      <div class="card"><h3>${esc(b.no)}<span class="sp"></span><span class="muted" style="font-weight:400">${r.boxes.length} words understood, ${Math.round(r.conf * 100)}% sure</span></h3><div class="paper"><svg viewBox="0 0 570 ${p.h}" role="img" aria-label="Invoice ${esc(b.no)} from ${esc(b.supplier)}"><rect width="570" height="${p.h}" fill="#fff"/>${r.boxes.map((w, i) => { const bad = w.line != null ? m.rows[w.line].bad === w.as : w.as === 'freight' && m.issues.some((k) => k.k === 'freight'); return `<rect class="rb" style="animation-delay:${(V.scan === b.id ? i * 0.035 : 0).toFixed(2)}s" x="${w.x - 4}" y="${w.y - w.s - 1}" width="${w.w + 9}" height="${w.s + 7}" rx="3" fill="${bad ? '#e0433b' : col[w.as]}" fill-opacity="${bad ? 0.2 : 0.1}" stroke="${bad ? '#e0433b' : col[w.as]}" stroke-opacity="${bad ? 1 : 0.45}"/>`; }).join('')}${p.words.map((w) => `<text x="${w.x}" y="${w.y}" font-size="${w.s}" font-weight="${w.b ? 600 : 400}" fill="${w.g ? '#7a7a80' : '#0b0b0c'}">${esc(w.t)}</text>`).join('')}<line x1="40" x2="545" y1="158" y2="158" stroke="#0b0b0c22"/></svg></div>
        <div class="whys" style="padding:0 14px 12px">${r.sums.map(([ok, t]) => `<span class="${ok ? 'up' : 'down'}">${esc(t)}</span>`).join('')}${r.fixes.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
        <div class="gwrap" style="padding:0"><table class="mt"><thead><tr><th>Item</th><th>Billed</th><th>Arrived</th><th>Price</th><th>Agreed</th></tr></thead><tbody>${m.rows.map((l) => `<tr><td>${esc(l.name)}</td><td class="${l.bad === 'q' ? 'bad' : ''}">${l.q}</td><td>${l.got}</td><td class="${l.bad === 'p' ? 'bad' : ''}">${money(l.p)}</td><td>${money(l.list)}</td></tr>`).join('')}</tbody></table></div>
        ${m.issues.length && b.status !== 'paid' ? `<div class="mform"><div class="warnb">${m.issues.map((i) => `${esc(i.text)}.`).join('<br>')}</div>${b.status === 'new' ? `<label>Email to ${esc(b.supplier)}<textarea id="b-let" rows="11">${esc(letter(r, m))}</textarea></label>` : ''}</div>` : `<p class="note-r">${b.status === 'paid' ? 'Paid.' : `The order, the delivery and the price list all agree.`}</p>`}
        ${b.status === 'new' ? `<div class="mform" style="padding-top:0"><div class="r"><button class="btn pri" id="b-go" ${wait ? 'disabled' : ''}>${wait ? 'Waiting for a person' : m.issues.length ? `Ask for $${money(m.claim)} back` : 'Clear it for payment'}</button></div></div>` : ''}</div></div></div>`;
  V.scan = null; const $ = (q) => X.mb().querySelector(q);
  X.mb().querySelectorAll('[data-b]').forEach((e) => (e.onclick = () => { V.id = e.dataset.b; V.scan = V.id; page(); }));
  $('#b-all').onclick = () => { let q = 0, ok = 0, w = 0; for (const x of open) { const s = go(x.b); if (s === 'waiting') w++; else x.m.issues.length ? q++ : ok++; } trace('ai', `Bookkeeper read ${open.length} bills`); toast(`${open.length} read. ${q} questioned, ${ok} cleared, ${w} waiting for a person`, w && { label: 'Open', run: () => X.route('ai') }); page(); };
  const g = $('#b-go'); if (g) g.onclick = () => { const s = go(b); toast(s === 'waiting' ? 'Waiting for a yes on the AI team page' : s === 'paused' ? 'The bookkeeper is paused' : m.issues.length ? 'The question is sent' : 'Ready to pay', s === 'waiting' && { label: 'Open', run: () => X.route('ai') }); page(); };
}
export function go(b) {
  if (db.acts.some((a) => a.ref === b.id && a.status === 'waiting')) return 'waiting'; const { r, m } = work(b);
  return (m.issues.length ? propose('bill', { kind: 'dispute_bill', tool: 'draft_dispute', what: `Ask ${b.supplier} for $${money(m.claim)} on ${b.no}`, why: m.issues.map((i) => i.text).join('. '), value: m.claim, conf: r.conf, ms: r.ms, ref: b.id, data: { id: b.id, claim: m.claim } }) : propose('bill', { kind: 'pay_bill', tool: 'match_order', what: `Clear ${b.no} for $${money(r.total)}`, why: `Every line matches ${r.po} and the price list`, value: r.total, conf: r.conf, ms: r.ms, ref: b.id, data: { id: b.id } })).status;
}
