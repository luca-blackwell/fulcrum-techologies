// Office pages for the rest of the business: quotes, recurring contracts,
// stock and purchase orders, timesheets and payroll, profit and cash, and the
// live map. They share the office shell from office.js through `X`.

import { db, TODAY, DAY, IND, SERVICES, CATALOG, LABOR_RATE, quoteLines, linesTotal, svcByName, createRec, updateRec, nextId, createJob, logSync, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, rec } from './data.js';
import { safeImg } from './guard.js';
import { jobCost, marginBy, timesheet, techs, weekStart, weekKey, cashForecast, OPENING_CASH, part, spot, whereIs, YARD, BURDEN } from './biz.js';
import { ic, avatar, toast, openOverlay, closeOverlay } from './ui.js';
import { downloadBlob } from './pdf.js';
import { trace } from './trace.js';
import { LIMITS } from './smart.js';

let X; // { header, mb, role, me, openJob, route, pill }
export const bind = (ctx) => (X = ctx);
const pct = (v) => (v * 100).toFixed(0) + '%';
const money = () => X.role().money;

// ---------- quotes ----------
const Q_PILL = { requested: ['st-new', 'Requested'], draft: ['st-scheduled', 'Draft'], sent: ['st-invoiced', 'Sent'], accepted: ['st-paid', 'Accepted'], declined: ['st-cancelled', 'Declined'], expired: ['st-cancelled', 'Expired'] };
const qpill = (s) => `<span class="pill ${Q_PILL[s][0]}"><i></i>${Q_PILL[s][1]}</span>`;
export const Q = { f: 'open', wk: -1 };

export function quotes() {
  X.header('Quotes', '<span class="muted">From the first request to a signed job</span>');
  const all = db.quotes.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = all.filter((q) => ['requested', 'draft', 'sent'].includes(q.status));
  const decided = all.filter((q) => ['accepted', 'declined', 'expired'].includes(q.status));
  const won = decided.filter((q) => q.status === 'accepted');
  const rows = Q.f === 'open' ? open : Q.f === 'won' ? won : all;
  X.mb().innerHTML = `<div class="dash"><div class="kpis">
    <div class="kpi"><span>New requests</span><b>${all.filter((q) => q.status === 'requested').length}</b><small class="${all.some((q) => q.status === 'requested') ? 'dn' : ''}">${all.some((q) => q.status === 'requested') ? 'Waiting for a quote' : 'All answered'}</small></div>
    <div class="kpi"><span>Open quotes</span><b>${money() ? fmtMoney(open.reduce((s, q) => s + q.total, 0)) : open.length}</b><small>${open.length} waiting on clients</small></div>
    <div class="kpi"><span>Win rate, 30 days</span><b>${decided.length ? pct(won.length / decided.length) : '—'}</b><small>${won.length} of ${decided.length} decided</small></div>
    ${(() => { const l = all.filter((q) => q.sentAt && q.createdAt); const h = l.length ? l.reduce((s, q) => s + (new Date(q.sentAt) - new Date(q.createdAt)), 0) / l.length / 3600000 : 0; return `<div class="kpi"><span>Average time to answer</span><b>${h < 48 ? h.toFixed(1) + ' h' : (h / 24).toFixed(1) + ' days'}</b><small>from request to quote sent, ${l.length} quotes</small></div>`; })()}</div>
    <div class="card"><h3><div class="chips">${[['open', 'Open'], ['won', 'Won'], ['all', 'All']].map(([k, l]) => `<button class="chip ${Q.f === k ? 'on' : ''}" data-qf="${k}">${l}</button>`).join('')}</div><span class="sp"></span>${X.role().assign ? `<button class="btn sm" id="nq">${ic('plus')}New quote</button>` : ''}</h3>
    ${rows.map((q) => `<div class="li" data-q="${q.id}" style="cursor:pointer"><span class="mono muted" style="width:62px;white-space:nowrap">${q.id}</span><div style="min-width:0"><b style="font-weight:500">${esc(q.title)}</b> <span class="muted">· ${esc(customer(q.customerId).name)}</span>${q.request ? `<div class="muted" style="font-size:12px;max-width:520px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">“${esc(q.request)}”</div>` : ''}</div><span class="sp"></span><span class="muted">${ago(q.sentAt || q.createdAt)}</span>${qpill(q.status)}${money() ? `<b style="width:76px;text-align:right;font-weight:500">${q.status === 'requested' ? '' : fmtMoney(q.total)}</b>` : ''}</div>`).join('') || '<div class="li muted">Nothing here.</div>'}</div></div>`;
  X.mb().querySelectorAll('[data-qf]').forEach((b) => (b.onclick = () => { Q.f = b.dataset.qf; quotes(); }));
  X.mb().querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => openQuote(b.dataset.q)));
  const nq = X.mb().querySelector('#nq'); if (nq) nq.onclick = () => newQuote();
}

function newQuote() {
  const o = openOverlay(`<form class="modal" id="nqf"><h2>New quote</h2>
    <label>${IND.customersLabel.replace(/s$/, '')}<select name="c">${db.customers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
    <label>Work<select name="s">${SERVICES.map((s) => `<option>${s.name}</option>`).join('')}</select></label>
    <div class="acts"><button type="button" class="btn" id="cx">Cancel</button><button class="btn pri">Start quote</button></div></form>`);
  o.querySelector('#cx').onclick = closeOverlay;
  const f = o.querySelector('#nqf');
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const c = customer(f.c.value), lines = quoteLines(f.s.value), id = nextId('quotes', 'Q-');
    createRec('quotes', id, { customerId: c.id, siteId: c.sites[0].id, title: f.s.value, svc: f.s.value, status: 'draft', lines, total: linesTotal(lines), request: '', createdAt: new Date().toISOString(), sentAt: null, acceptedAt: null, signature: null, signedBy: null, jobId: null, by: X.me().id }, X.me().id, `started quote ${id}`);
    closeOverlay(); openQuote(id);
  };
}

export function openQuote(id) {
  const q = rec('quotes', id); if (!q) return;
  const c = customer(q.customerId);
  const edit = ['requested', 'draft'].includes(q.status) && X.role().assign;
  const lines = q.lines.length ? q.lines.map((l) => ({ ...l })) : quoteLines(q.svc);
  const o = openOverlay(`<form class="modal wide" id="qf"><div style="display:flex;align-items:center;gap:10px"><h2 style="flex:1">${q.id} · ${esc(q.title)}</h2>${qpill(q.status)}</div>
    <p class="muted" style="margin:0">${esc(c.name)} · ${esc(c.contact)} · ${esc(c.sites.find((s) => s.id === q.siteId)?.address || '')}</p>
    ${q.request ? `<div class="note"><b>${esc(c.contact.split(' ')[0])} wrote:</b> ${esc(q.request)}</div>` : ''}${q.photo ? `<img class="qphoto" src="${safeImg(q.photo)}" alt="Photo from the client">` : ''}
    <table class="qt"><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody id="ql">${lines.map((l, i) => `<tr><td>${edit ? `<input data-i="${i}" data-k="d" value="${esc(l.d)}">` : esc(l.d)}</td><td>${edit ? `<input data-i="${i}" data-k="q" type="number" step="0.5" min="0" value="${l.q}">` : l.q}</td><td>${edit ? `<input data-i="${i}" data-k="p" type="number" min="0" value="${l.p}">` : fmtMoney(l.p)}</td><td class="num">${fmtMoney(l.q * l.p)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3">Total${edit ? ` <button type="button" class="lnk" id="al">+ Add line</button>` : ''}</td><td class="num" id="qtot">${fmtMoney(linesTotal(lines))}</td></tr></tfoot></table>
    ${edit ? `<p class="muted" style="margin:0;font-size:12px">Prefilled from the price list: labor at ${fmtMoney(LABOR_RATE)}/h and parts at cost plus 60%. Change anything.</p><div id="advice"></div>` : ''}
    ${q.status === 'accepted' ? `<div class="note">${ic('check')} Signed by ${esc(q.signedBy || c.contact)}${q.acceptedAt ? ' ' + ago(q.acceptedAt) : ''}${q.signature ? `<br><img src="${safeImg(q.signature)}" alt="Signature" style="max-height:44px">` : ''}${q.jobId ? `<br>Became job <a href="#" id="qj">${q.jobId}</a>` : ''}</div>` : ''}
    ${q.status === 'sent' ? `<p class="muted" style="margin:0">Sent ${ago(q.sentAt)}. ${esc(c.contact.split(' ')[0])} can read and sign it in the client portal.</p>` : ''}
    <div class="acts"><button type="button" class="btn" id="cx">Close</button>${edit ? `<button type="button" class="btn" id="qs">Save draft</button><button class="btn pri">Send to ${esc(c.contact.split(' ')[0])}</button>` : ''}</div></form>`);
  const f = o.querySelector('#qf');
  if (edit && money()) advice(o.querySelector('#advice'), q, lines, (k) => { lines.forEach((l) => (l.p = Math.round(l.p * k))); f.querySelectorAll('#ql input[data-k=p]').forEach((i) => (i.value = lines[+i.dataset.i].p)); f.oninput(); });
  const read = () => f.querySelectorAll('#ql input').forEach((inp) => { const l = lines[+inp.dataset.i]; l[inp.dataset.k] = inp.dataset.k === 'd' ? inp.value : +inp.value || 0; });
  f.oninput = () => { read(); f.advise?.(); f.querySelectorAll('#ql tr').forEach((tr, i) => (tr.lastChild.textContent = fmtMoney(lines[i].q * lines[i].p))); f.querySelector('#qtot').textContent = fmtMoney(linesTotal(lines)); };
  o.querySelector('#cx').onclick = closeOverlay;
  const qj = o.querySelector('#qj'); if (qj) qj.onclick = (e) => { e.preventDefault(); closeOverlay(); X.openJob(q.jobId); };
  const al = o.querySelector('#al'); if (al) al.onclick = () => { read(); lines.push({ d: 'Extra item', q: 1, p: 50 }); closeOverlay(); updateRec('quotes', q.id, { lines, total: linesTotal(lines), status: 'draft' }, X.me().id, 'edited the quote'); openQuote(q.id); };
  const qs = o.querySelector('#qs'); if (qs) qs.onclick = () => { read(); updateRec('quotes', q.id, { lines, total: linesTotal(lines), status: 'draft' }, X.me().id, 'saved the quote'); closeOverlay(); toast('Draft saved'); };
  f.onsubmit = (ev) => { ev.preventDefault(); read(); sendQuote(q.id, lines); closeOverlay(); };
}

// The price advisor, loaded when a quote is opened. It suggests, it never
// changes the price by itself.
async function advice(box, q, lines, scale) {
  const m = await import('./ai/price.js'); if (!box?.isConnected) return;
  box.closest('form').advise = () => m.priceCard(box, q, lines, scale); m.priceCard(box, q, lines, scale);
}

export function sendQuote(id, lines) {
  const q = rec('quotes', id);
  lines ||= q.lines.length ? q.lines : quoteLines(q.svc);
  updateRec('quotes', id, { lines, total: linesTotal(lines), status: 'sent', sentAt: new Date().toISOString(), validUntil: new Date(Date.now() + 30 * DAY).toISOString(), by: X?.me().id || 'u2' }, X?.me().id || 'u2', `sent quote ${id} for ${fmtMoney(linesTotal(lines))}`);
  toast(`${id} sent to ${esc(customer(q.customerId).contact)}. They can sign it in their portal.`);
}

// ---------- contracts ----------
export function contracts() {
  X.header('Contracts', '<span class="muted">Recurring work that books itself</span>');
  const act = db.contracts.filter((c) => c.active);
  const mrr = act.reduce((s, c) => s + c.monthly, 0);
  const soon = act.filter((c) => new Date(c.next) - Date.now() < 14 * DAY && c.lastGen !== c.next);
  const every = { weekly: 'Every week', monthly: 'Every month', quarterly: 'Every 3 months' };
  X.mb().innerHTML = `<div class="dash"><div class="kpis">
    <div class="kpi"><span>Active contracts</span><b>${act.length}</b><small>${db.contracts.length - act.length} paused</small></div>
    ${money() ? `<div class="kpi"><span>Recurring revenue</span><b>${fmtMoney(mrr)}/mo</b><small>${fmtMoney(mrr * 12)} a year</small></div>` : `<div class="kpi"><span>Visits next 30 days</span><b>${act.filter((c) => new Date(c.next) - Date.now() < 30 * DAY).length}</b><small>booked automatically</small></div>`}
    <div class="kpi"><span>Visits to book, next 14 days</span><b>${soon.length}</b><small class="${soon.length ? 'dn' : ''}">${soon.length ? 'Booked tonight at 2 AM' : 'All booked'}</small></div>
    <div class="kpi"><span>Renewal rate</span><b>91%</b><small>last 12 months</small></div></div>
    <div class="card"><h3>All contracts<span class="sp"></span>${X.role().assign ? `<button class="btn sm" id="gen" ${soon.length ? '' : 'disabled'}>${ic('bolt')}Book the next 14 days now</button><button class="btn sm" id="nc">${ic('plus')}New contract</button>` : ''}</h3>
    ${db.contracts.slice().sort((a, b) => a.next.localeCompare(b.next)).map((c) => `<div class="li">${avatar(customer(c.customerId).name)}<div><b style="font-weight:500">${esc(c.name)}</b> <span class="muted">· ${esc(customer(c.customerId).name)}</span><div class="muted" style="font-size:12px">${every[c.every]} · ${c.visits} visits so far · since ${fmtDate(c.start)}</div></div><span class="sp"></span>${c.active ? `<span class="muted">Next ${fmtDate(c.next)}</span>${c.lastJob && c.lastGen === c.next ? `<span class="pill st-scheduled"><i></i>Booked</span>` : ''}` : '<span class="pill"><i></i>Paused</span>'}${money() ? `<b style="width:90px;text-align:right;font-weight:500">${fmtMoney(c.monthly)}/mo</b>` : ''}</div>`).join('')}</div></div>`;
  const g = X.mb().querySelector('#gen'); if (g) g.onclick = () => bookDue(X.me().id);
  const n = X.mb().querySelector('#nc'); if (n) n.onclick = newContract;
}

export function bookDue(actor = 'system') {
  const due = db.contracts.filter((c) => c.active && new Date(c.next) - Date.now() < 14 * DAY && c.lastGen !== c.next);
  for (const c of due) {
    const svc = svcByName(c.svc) || SERVICES[0];
    const e = createJob({ customerId: c.customerId, siteId: c.siteId, title: c.name.length < 34 ? c.name : c.svc, svc: c.svc, techId: null, status: 'new', start: c.next, hours: svc.hrs, price: c.price, notes: `Booked from contract ${c.id}.`, photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, contractId: c.id }, actor);
    updateRec('contracts', c.id, { lastGen: c.next, lastJob: e.jobId }, actor, `booked ${e.jobId} for ${fmtDate(c.next)}`);
  }
  trace('event', `Contracts: booked ${due.length} visit${due.length === 1 ? '' : 's'} due in the next 14 days.`);
  toast(`${due.length} visit${due.length === 1 ? '' : 's'} booked. They're in Jobs, waiting for a ${IND.worker}.`);
  return due.length;
}

function newContract() {
  const o = openOverlay(`<form class="modal" id="ncf"><h2>New contract</h2>
    <label>${IND.customersLabel.replace(/s$/, '')}<select name="c">${db.customers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
    <label>Work<select name="s">${SERVICES.map((s) => `<option>${s.name}</option>`).join('')}</select></label>
    <label>How often<select name="e"><option value="weekly">Every week</option><option value="monthly" selected>Every month</option><option value="quarterly">Every 3 months</option></select></label>
    <label>Price per visit<input name="p" type="number" min="0" value="${Math.round(((SERVICES[0].price[0] + SERVICES[0].price[1]) / 2) * 0.9)}"></label>
    <div class="acts"><button type="button" class="btn" id="cx">Cancel</button><button class="btn pri">Create and book first visit</button></div></form>`);
  o.querySelector('#cx').onclick = closeOverlay;
  const f = o.querySelector('#ncf');
  f.s.onchange = () => { const s = svcByName(f.s.value); f.p.value = Math.round(((s.price[0] + s.price[1]) / 2) * 0.9); };
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const c = customer(f.c.value), id = 'CT-' + (Math.max(...db.contracts.map((x) => +x.id.slice(3))) + 1);
    const next = new Date(TODAY.getTime() + 3 * DAY + 9 * 3600000).toISOString();
    const per = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3 }[f.e.value];
    createRec('contracts', id, { customerId: c.id, siteId: c.sites[0].id, name: `${f.e.value[0].toUpperCase() + f.e.value.slice(1)} ${f.s.value.toLowerCase()}`, svc: f.s.value, every: f.e.value, price: +f.p.value, monthly: Math.round(+f.p.value * per), start: new Date().toISOString(), next, active: true, visits: 0 }, X.me().id, `signed contract ${id} with ${c.name}`);
    closeOverlay(); bookDue(X.me().id); contracts();
  };
}

// ---------- stock ----------
const limit = () => LIMITS[X.role().label.toLowerCase()] ?? 0;
export function stock() {
  X.header('Stock', '<span class="muted">Parts come off stock as the field app logs them</span>');
  const low = CATALOG.filter((p) => (db.stock[p.sku] ?? 0) <= p.reorder);
  const open = db.pos.filter((o) => o.status !== 'received');
  const val = CATALOG.reduce((s, p) => s + Math.max(0, db.stock[p.sku] ?? 0) * p.cost, 0);
  const poTotal = (o) => o.lines.reduce((s, l) => s + (part(l.sku)?.cost || 0) * l.qty, 0);
  const PO = { draft: ['st-scheduled', 'Draft'], sent: ['st-invoiced', 'Sent to supplier'], received: ['st-paid', 'Received'] };
  X.mb().innerHTML = `<div class="dash"><div class="kpis">
    <div class="kpi"><span>Items at or below reorder point</span><b>${low.length}</b><small class="${low.length ? 'dn' : ''}">${low.length ? low.map((p) => p.name).slice(0, 2).join(', ') : 'All stocked'}</small></div>
    <div class="kpi"><span>Open purchase orders</span><b>${open.length}</b><small>${open.filter((o) => o.status === 'draft').length} drafts to approve</small></div>
    ${money() ? `<div class="kpi"><span>Stock value</span><b>${fmtMoney(val)}</b><small>at cost</small></div>` : '<div class="kpi"><span>Suppliers</span><b>' + new Set(CATALOG.map((p) => p.supplier)).size + '</b><small>on file</small></div>'}
    ${(() => { const out = CATALOG.filter((p) => (db.stock[p.sku] ?? 0) <= 0); return `<div class="kpi"><span>Out of stock now</span><b>${out.length}</b><small class="${out.length ? 'dn' : ''}">${out.length ? out.map((p) => p.name).slice(0, 2).join(', ') : 'low items get a draft order'}</small></div>`; })()}</div>
    <div class="grid2"><div class="card"><h3>Parts and supplies</h3><table class="qt flat"><thead><tr><th>Item</th><th>On hand</th><th>Reorder at</th><th>Supplier</th>${money() ? '<th>Unit cost</th>' : ''}</tr></thead><tbody>${CATALOG.map((p) => { const n = db.stock[p.sku] ?? 0; return `<tr class="${n <= p.reorder ? 'low' : ''}"><td><b style="font-weight:500">${esc(p.name)}</b><div class="mono muted" style="font-size:11px">${p.sku}</div></td><td class="num"><b style="font-weight:600">${n}</b>${n <= p.reorder ? ' <span class="pill st-cancelled"><i></i>Low</span>' : ''}</td><td class="num muted">${p.reorder}</td><td class="muted">${esc(p.supplier)}</td>${money() ? `<td class="num">${fmtMoney(p.cost)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>
    <div class="card"><h3>Purchase orders</h3>${db.pos.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((o) => `<div class="po"><div class="r"><span class="mono">${o.id}</span><b style="font-weight:500">${esc(o.supplier)}</b><span class="sp"></span><span class="pill ${PO[o.status][0]}"><i></i>${PO[o.status][1]}</span></div>
      <div class="muted" style="font-size:12px">${o.lines.map((l) => `${l.qty} × ${esc(part(l.sku)?.name || l.sku)}`).join('<br>')}</div>
      <div class="r"><span class="muted" style="font-size:11.5px">${o.auto ? 'Drafted automatically' : 'Created by ' + esc(person(o.by)?.name || 'the office')} · ${ago(o.createdAt)}</span><span class="sp"></span>${money() ? `<b style="font-weight:500">${fmtMoney(poTotal(o))}</b>` : ''}</div>
      ${o.status === 'draft' ? (poTotal(o) > limit() ? `<div class="lim">${ic('lock')}${money() ? fmtMoney(poTotal(o)) + ' is over' : 'Over'} your ${fmtMoney(limit())} approval limit. ${esc(person('u1').name)} (owner) has to approve this one.</div>` : `<button class="btn pri sm" data-po="${o.id}" data-to="sent">Approve and send to ${esc(o.supplier)}</button>${limit() < Infinity ? `<span class="muted" style="font-size:11px">Within your ${fmtMoney(limit())} limit</span>` : ''}`) : o.status === 'sent' ? `<button class="btn sm" data-po="${o.id}" data-to="received">${ic('check')}Mark as received</button>` : ''}</div>`).join('')}</div></div></div>`;
  X.mb().querySelectorAll('[data-po]').forEach((b) => (b.onclick = () => {
    const o = rec('pos', b.dataset.po);
    if (b.dataset.to === 'sent' && poTotal(o) > limit()) return toast('Over your approval limit');
    if (b.dataset.to === 'sent') { updateRec('pos', o.id, { status: 'sent', sentAt: new Date().toISOString() }, X.me().id, `approved ${o.id} and sent it to ${o.supplier}`); toast(`${o.id} emailed to ${esc(o.supplier)} as a PDF (demo: not actually sent)`); setTimeout(() => logSync('QuickBooks', `Purchase order ${o.id} to ${o.supplier}, ${fmtMoney(poTotal(o))}`), 600); }
    else { updateRec('pos', o.id, { status: 'received', receivedAt: new Date().toISOString() }, X.me().id, `received ${o.id} from ${o.supplier}`); toast('Stock updated'); }
  }));
}

// ---------- timesheets and payroll ----------
export function timesheets() {
  const ws = new Date(weekStart().getTime() + Q.wk * 7 * DAY);
  X.header('Timesheets & payroll', `<button class="btn sm" id="wp">‹</button><button class="btn sm" id="wn" ${Q.wk >= 0 ? 'disabled' : ''}>›</button><span class="muted">${Q.wk === 0 ? 'This week' : 'Week of ' + ws.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}${Q.wk === -1 ? ' · paid this Friday' : ''}</span>`);
  document.getElementById('wp').onclick = () => { Q.wk--; timesheets(); };
  document.getElementById('wn').onclick = () => { Q.wk = Math.min(0, Q.wk + 1); timesheets(); };
  const all = techs().map((t) => timesheet(t.id, ws));
  const tot = all.reduce((s, x) => s + x.total, 0), ot = all.reduce((s, x) => s + x.ot, 0), pay = all.reduce((s, x) => s + x.pay, 0);
  const days = Array.from({ length: 7 }, (_, i) => new Date(ws.getTime() + i * DAY));
  const h = (v) => (v ? v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') : '');
  const approvedN = all.filter((x) => x.approved).length;
  X.mb().innerHTML = `<div class="dash"><div class="kpis">
    <div class="kpi"><span>Hours ${Q.wk === 0 ? 'so far this week' : 'that week'}</span><b>${Math.round(tot).toLocaleString('en-US')}</b><small>from check-ins and job times</small></div>
    <div class="kpi"><span>Overtime</span><b>${h(Math.round(ot * 4) / 4) || '0'} h</b><small class="${ot ? 'dn' : ''}">${all.filter((x) => x.ot).length} ${IND.workers} over 40 h</small></div>
    ${money() ? `<div class="kpi"><span>Gross payroll</span><b>${fmtMoney(pay)}</b><small>${fmtMoney(pay * BURDEN)} with taxes and benefits</small></div>` : `<div class="kpi"><span>GPS-verified days</span><b>${all.reduce((s, x) => s + x.days.filter((d) => d?.gps).length, 0)}</b><small>matched to check-ins</small></div>`}
    <div class="kpi"><span>Approved</span><b>${approvedN} / ${all.length}</b><small class="${approvedN < all.length ? 'dn' : ''}">${approvedN < all.length ? (Q.wk === -1 ? 'Payroll runs Friday' : 'Waiting for approval') : 'Ready for payroll'}</small></div></div>
    <div class="card"><h3>${IND.Workers}<span class="sp"></span>${X.role().assign || money() ? `<button class="btn sm" id="apall" ${approvedN === all.length ? 'disabled' : ''}>${ic('check')}Approve all</button>` : ''}${money() ? `<button class="btn pri sm" id="exp" ${approvedN ? '' : 'disabled'}>${ic('down')}Send ${approvedN} to Gusto</button>` : ''}</h3>
    <div style="overflow:auto"><table class="qt flat ts"><thead><tr><th></th>${days.map((d) => `<th class="${d.toDateString() === TODAY.toDateString() ? 'today' : ''}">${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}</th>`).join('')}<th>Total</th><th>OT</th>${money() ? '<th>Pay</th>' : ''}<th></th></tr></thead>
    <tbody>${all.map((x) => `<tr><td><span style="display:flex;align-items:center;gap:8px">${avatar(x.tech.name)}${esc(x.tech.name)}</span></td>${x.days.map((d) => `<td class="num ${d?.open ? 'open' : ''}" title="${d ? `${fmtTime(d.tin.toISOString())} to ${d.open ? 'now' : fmtTime(d.tout.toISOString())} · ${d.jobs} job${d.jobs > 1 ? 's' : ''}${d.gps ? ' · GPS check-in' : ''}` : ''}">${d ? h(d.hrs) + (d.gps ? '<i class="gps"></i>' : '') : '<span class="faint">–</span>'}</td>`).join('')}<td class="num"><b style="font-weight:600">${h(x.total)}</b></td><td class="num ${x.ot ? 'ot' : 'faint'}">${x.ot ? h(x.ot) : '–'}</td>${money() ? `<td class="num">${fmtMoney(x.pay)}</td>` : ''}<td>${x.approved ? '<span class="pill st-done"><i></i>Approved</span>' : X.role().assign || money() ? `<button class="btn sm" data-ap="${x.tech.id}">Approve</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted" style="padding:10px 14px;margin:0;font-size:12px">Hours come from the field app: the first check-in, the last job finished and the drive back. Overtime is anything over 40 hours, paid at 1.5×. Days with a dot were matched to a GPS check-in.</p></div></div>`;
  const approve = (ids) => ids.forEach((tid) => createRec('tsok', `${tid}-${weekKey(ws)}`, { techId: tid, week: weekKey(ws), at: new Date().toISOString() }, X.me().id, `approved ${person(tid).name}'s timesheet`));
  X.mb().querySelectorAll('[data-ap]').forEach((b) => (b.onclick = () => approve([b.dataset.ap])));
  const ap = X.mb().querySelector('#apall'); if (ap) ap.onclick = () => { approve(all.filter((x) => !x.approved).map((x) => x.tech.id)); toast(`Approved ${all.length - approvedN} timesheets`); };
  const ex = X.mb().querySelector('#exp'); if (ex) ex.onclick = () => exportPayroll(all.filter((x) => x.approved), ws);
}

function exportPayroll(rows, ws) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const lines = [['Employee', 'Employee ID', 'Pay period start', 'Pay period end', 'Regular hours', 'Overtime hours', 'Hourly rate', 'Gross pay'].join(',')];
  const end = new Date(ws.getTime() + 6 * DAY);
  rows.forEach((x) => lines.push([x.tech.name, x.tech.id.toUpperCase(), ws.toLocaleDateString('en-US'), end.toLocaleDateString('en-US'), x.reg.toFixed(2), x.ot.toFixed(2), x.tech.rate.toFixed(2), x.pay.toFixed(2)].map(q).join(',')));
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/csv' }), `payroll-${weekKey(ws)}.csv`);
  logSync('Gusto', `Payroll for week of ${fmtDate(ws.toISOString())}: ${rows.length} employees, ${fmtMoney(rows.reduce((s, x) => s + x.pay, 0))} gross`);
  toast(`Payroll file for ${rows.length} ${IND.workers} downloaded and sent to Gusto (demo mode)`);
}

// ---------- profit and cash ----------
export function profit() {
  X.header('Profit & cash');
  const svc = marginBy(90, (j) => j.svc || j.title).sort((a, b) => a.pct - b.pct);
  const cust = marginBy(90, (j) => j.customerId).filter((x) => x.n >= 4).sort((a, b) => b.margin - a.margin);
  const all = svc.reduce((s, x) => ({ rev: s.rev + x.rev, cost: s.cost + x.cost, losing: s.losing + x.losing, n: s.n + x.n }), { rev: 0, cost: 0, losing: 0, n: 0 });
  const fc = cashForecast(8);
  const low = fc.reduce((m, r) => (r.bal < m.bal ? r : m), fc[0]);
  const worst = svc[0];
  const recent = db.jobs.filter((j) => ['done', 'invoiced', 'paid'].includes(j.status) && new Date(j.start) <= Date.now() && (TODAY - new Date(j.start)) / DAY < 2).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 8);
  X.mb().innerHTML = `<div class="dash"><div class="kpis">
    <div class="kpi"><span>Cash today</span><b>${fmtMoney(OPENING_CASH)}</b><small>across operating accounts</small></div>
    ${low.bal < OPENING_CASH ? `<div class="kpi"><span>Lowest point, next 8 weeks</span><b>${fmtMoney(low.bal)}</b><small class="dn">week of ${fmtDate(low.week.toISOString())}, when payroll and rent land together</small></div>` : `<div class="kpi"><span>Cash in 8 weeks</span><b>${fmtMoney(fc[fc.length - 1].bal)}</b><small>${fmtMoney(fc[fc.length - 1].bal - OPENING_CASH)} more than today</small></div>`}
    <div class="kpi"><span>Gross margin, 90 days</span><b>${pct((all.rev - all.cost) / all.rev)}</b><small>${fmtMoney(all.rev - all.cost)} on ${fmtMoney(all.rev)}</small></div>
    <div class="kpi"><span>Jobs that lost money</span><b>${all.losing}</b><small class="dn">of ${all.n.toLocaleString('en-US')} in 90 days</small></div></div>
    <div class="card"><h3>Cash forecast, next 8 weeks<span class="sp"></span><span class="muted" style="font-weight:400">Unpaid invoices, booked jobs and contracts in. Payroll, suppliers and fixed costs out.</span></h3><div class="chart">${cashChart(fc)}</div></div>
    ${worst && worst.pct < 0.36 ? `<div class="insight">${ic('bolt')}<div><b>${esc(worst.k)} is your weakest service.</b> It made ${pct(worst.pct)} over 90 days and ${worst.losing} of ${worst.n} jobs lost money, mostly on parts and longer hours than quoted. Raising the price by ${fmtMoney(Math.max(20, Math.round(((worst.cost / worst.n) * 1.35 - worst.rev / worst.n) / 5) * 5))} would bring it to 35%.</div></div>` : ''}
    <div class="grid2"><div class="card"><h3>Margin by service, 90 days</h3><table class="qt flat"><thead><tr><th>Service</th><th>Jobs</th><th>Revenue</th><th>Cost</th><th>Margin</th></tr></thead><tbody>${svc.map((x) => `<tr><td>${esc(x.k)}</td><td class="num muted">${x.n}</td><td class="num">${fmtMoney(x.rev)}</td><td class="num muted">${fmtMoney(x.cost)}</td><td class="num"><span class="mbar"><i style="width:${Math.max(0, Math.min(100, x.pct * 100 / 0.7))}%;background:${x.pct < 0.2 ? 'var(--red)' : x.pct < 0.35 ? 'var(--amber)' : 'var(--green)'}"></i></span><b style="font-weight:600;color:${x.pct < 0.2 ? 'var(--red)' : 'inherit'}">${pct(x.pct)}</b></td></tr>`).join('')}</tbody></table></div>
    <div class="card"><h3>Most profitable ${IND.customersLabel.toLowerCase()}, 90 days</h3>${cust.slice(0, 7).map((x) => `<div class="li">${avatar(customer(x.k).name)}<span>${esc(customer(x.k).name)}</span><span class="sp"></span><span class="muted">${pct(x.pct)}</span><b style="font-weight:500;width:80px;text-align:right">${fmtMoney(x.margin)}</b></div>`).join('')}</div></div>
    <div class="card"><h3>Latest jobs, real cost<span class="sp"></span><span class="muted" style="font-weight:400">Labor from check-in to finish, parts from the field app</span></h3>${recent.map((j) => { const c = jobCost(j); return `<div class="li" data-job="${j.id}" style="cursor:pointer"><span class="mono muted" style="width:62px">${j.id}</span><div><b style="font-weight:500">${esc(j.title)}</b> <span class="muted">· ${esc(customer(j.customerId).name)}</span><div class="muted" style="font-size:12px">${c.hours.toFixed(1)} h labor ${fmtMoney(c.labor)} · parts ${fmtMoney(c.partsTotal)} · ${IND.key === 'logistics' ? 'fuel' : 'van'} ${fmtMoney(c.travel)}</div></div><span class="sp"></span><span class="muted">${fmtMoney(j.price)}</span><b style="width:90px;text-align:right;font-weight:600;color:${c.margin < 0 ? 'var(--red)' : 'var(--green)'}">${c.margin < 0 ? '−' : '+'}${fmtMoney(Math.abs(c.margin))}</b></div>`; }).join('')}</div></div>`;
  X.mb().querySelectorAll('[data-job]').forEach((el) => (el.onclick = () => X.openJob(el.dataset.job)));
}

function cashChart(rows) {
  const w = 640, h = 190, pad = 26;
  const vals = rows.map((r) => r.bal), max = Math.max(OPENING_CASH, ...vals) * 1.1, min = Math.min(0, ...vals);
  const y = (v) => h - pad - ((v - min) / (max - min)) * (h - pad - 12);
  const bw = (w - 20) / rows.length;
  const fmax = Math.max(...rows.map((r) => Math.max(r.inflow, r.out))) || 1;
  const pts = [[10, y(OPENING_CASH)], ...rows.map((r, i) => [10 + (i + 1) * bw, y(r.bal)])];
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Cash balance forecast">
    ${rows.map((r, i) => { const x = 10 + i * bw + bw * 0.18, s = (h - pad - 12) * 0.42 / fmax; return `<rect x="${x}" y="${h - pad - r.inflow * s}" width="${bw * 0.3}" height="${r.inflow * s}" fill="#d6f0e0" rx="2"><title>In: ${fmtMoney(r.inflow)}</title></rect><rect x="${x + bw * 0.32}" y="${h - pad - r.out * s}" width="${bw * 0.3}" height="${r.out * s}" fill="#f6d9d6" rx="2"><title>Out: ${fmtMoney(r.out)} (payroll ${fmtMoney(r.payroll)})</title></rect><text x="${10 + i * bw + bw / 2}" y="${h - 8}" text-anchor="middle" font-size="10.5" fill="#7a7a80">${fmtDate(r.week.toISOString())}</text>`; }).join('')}
    <polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#0b0b0c" stroke-width="2.2"/>
    ${pts.slice(1).map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="#0b0b0c"><title>${fmtMoney(rows[i].bal)}</title></circle>`).join('')}
    <text x="${pts[pts.length - 1][0] - 4}" y="${pts[pts.length - 1][1] - 9}" text-anchor="end" font-size="11" font-weight="600">${fmtMoney(rows[rows.length - 1].bal)}</text>
  </svg>`;
}

// The costing block in the job drawer.
export function costing(j) {
  if (!money()) return '';
  const c = jobCost(j);
  const done = ['done', 'invoiced', 'paid'].includes(j.status);
  return `<div><div class="lbl">${done ? 'Job costing' : 'Estimated costing'}</div><div class="cost">
    <div><span>Labor · ${c.hours.toFixed(1)} h × ${fmtMoney(c.rate)}${c.actual ? ' <em>actual, from check-in</em>' : ''}</span><b>${fmtMoney(c.labor)}</b></div>
    ${c.parts.map((p) => `<div><span>${p.qty} × ${esc(p.name)}</span><b>${fmtMoney(p.cost)}</b></div>`).join('')}
    <div><span>Van and travel</span><b>${fmtMoney(c.travel)}</b></div>
    <div class="tot"><span>Price ${fmtMoney(j.price)} − cost ${fmtMoney(c.total)}</span><b style="color:${c.margin < 0 ? 'var(--red)' : 'var(--green)'}">${c.margin < 0 ? '−' : ''}${fmtMoney(Math.abs(c.margin))} · ${pct(c.pct)}</b></div></div></div>`;
}

// ---------- live map ----------
let mapTimer = null, mapSel = null;
export function stopMap() { clearInterval(mapTimer); mapTimer = null; }
export function map(box) {
  const draw = () => {
    if (!box.isConnected) return stopMap();
    const ts = techs();
    const pos = ts.map((t) => ({ t, ...whereIs(t.id, site) }));
    const W = 1000, H = 600, P = (p) => [p.x * W, p.y * H];
    const sel = pos.find((p) => p.t.id === mapSel);
    const jobsToday = db.jobs.filter((j) => j.techId && new Date(j.start).toDateString() === TODAY.toDateString() && j.status !== 'cancelled');
    const label = { site: 'On site', driving: 'Driving', idle: 'Between jobs', yard: 'At the yard', finished: 'Done for the day' };
    box.innerHTML = `<div class="mapwrap"><svg viewBox="0 0 ${W} ${H}" class="map" role="img" aria-label="Map of ${IND.worker}s">
      <rect width="${W}" height="${H}" fill="#f4f4f1"/>
      <g stroke="#e6e6e1" stroke-width="1">${Array.from({ length: 24 }, (_, i) => `<line x1="${i * 44}" y1="0" x2="${i * 44 - 60}" y2="${H}"/>`).join('')}${Array.from({ length: 14 }, (_, i) => `<line x1="0" y1="${i * 46}" x2="${W}" y2="${i * 46 + 30}"/>`).join('')}</g>
      <path d="M-20 395 C 120 360, 240 430, 380 392 S 600 330, 700 372 S 880 440, 1020 400" fill="none" stroke="#cfe0ec" stroke-width="26" stroke-linecap="round"/>
      <text x="300" y="440" font-size="13" fill="#8aa6ba" font-style="italic">Lady Bird Lake</text>
      <path d="M640 -10 C 630 150, 660 300, 640 420 S 600 560, 620 620" fill="none" stroke="#fff" stroke-width="9"/><path d="M640 -10 C 630 150, 660 300, 640 420 S 600 560, 620 620" fill="none" stroke="#e2d9c3" stroke-width="5"/>
      <text x="652" y="70" font-size="11" fill="#9b927d" font-weight="600">I-35</text>
      <path d="M330 -10 C 350 160, 300 300, 330 450 S 360 560, 340 620" fill="none" stroke="#fff" stroke-width="8"/><path d="M330 -10 C 350 160, 300 300, 330 450 S 360 560, 340 620" fill="none" stroke="#e2d9c3" stroke-width="4"/>
      <text x="290" y="120" font-size="11" fill="#9b927d" font-weight="600">MoPac</text>
      <path d="M-10 250 C 200 240, 500 270, 1010 230" fill="none" stroke="#fff" stroke-width="6"/>
      <text x="540" y="345" font-size="12" fill="#a0a0a0" letter-spacing="2">DOWNTOWN</text>
      ${sel ? `<polyline points="${[YARD, ...sel.route.map((j) => spot(site(j)))].map((p) => P(p).join(',')).join(' ')}" fill="none" stroke="#3b5bfd" stroke-width="2.5" stroke-dasharray="6 6" opacity=".7"/>` : ''}
      ${jobsToday.map((j) => { const [x, y] = P(spot(site(j))); return `<g class="jp ${['done', 'invoiced', 'paid'].includes(j.status) ? 'dn' : ''}" data-job="${j.id}"><path d="M${x} ${y} l-6 -11 a7 7 0 1 1 12 0z"/><title>${esc(j.title)} · ${esc(customer(j.customerId).name)} · ${fmtTime(j.start)}</title></g>`; }).join('')}
      <g><rect x="${P(YARD)[0] - 9}" y="${P(YARD)[1] - 9}" width="18" height="18" rx="4" fill="#0b0b0c"/><text x="${P(YARD)[0] + 14}" y="${P(YARD)[1] + 4}" font-size="11" font-weight="600">${esc(YARD.name)}</text></g>
      ${pos.map((p) => { const [x, y] = P(p); return `<g class="tk st-${p.state} ${p.t.id === mapSel ? 'sel' : ''}" data-t="${p.t.id}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="15" class="halo"/><circle r="11"/><text y="4" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">${esc(p.t.name.split(' ').map((s) => s[0]).join(''))}</text><title>${esc(p.t.name)} · ${label[p.state]}</title></g>`; }).join('')}
    </svg>
    <div class="mapside">${pos.sort((a, b) => ['site', 'driving', 'idle', 'yard', 'finished'].indexOf(a.state) - ['site', 'driving', 'idle', 'yard', 'finished'].indexOf(b.state)).map((p) => `<button class="li ${p.t.id === mapSel ? 'on' : ''}" data-t="${p.t.id}">${avatar(p.t.name)}<div><b style="font-weight:500">${esc(p.t.name)}</b><div class="muted" style="font-size:11.5px">${p.state === 'site' ? `At ${esc(customer(p.job.customerId).name)} · ${esc(p.job.title)}` : p.state === 'driving' ? `To ${esc(customer(p.next.customerId).name)} · ETA ${fmtTime(new Date(p.eta).toISOString())}` : p.next ? `Next: ${fmtTime(p.next.start)} · ${esc(customer(p.next.customerId).name)}` : label[p.state]}</div></div><span class="sp"></span><i class="dot st-${p.state}"></i></button>`).join('')}</div></div>`;
    box.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { mapSel = mapSel === b.dataset.t ? null : b.dataset.t; draw(); }));
    box.querySelectorAll('[data-job]').forEach((b) => (b.onclick = () => X.openJob(b.dataset.job)));
  };
  stopMap(); draw();
  mapTimer = setInterval(draw, 4000);
}
