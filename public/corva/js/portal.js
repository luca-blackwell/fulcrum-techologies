import { db, TODAY, IND, SERVICES, STATUS_LABEL, updateJob, createJob, createRec, updateRec, nextId, rec, svcByName, logSync, on, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, sameDay } from './data.js';
import { safeImg } from './guard.js';
import { ic, toast } from './ui.js';
import { invoicePdf, downloadBlob } from './pdf.js';
import { openSlots, quoteOptions, DEPOSIT } from './smart.js';
import { spot, YARD } from './biz.js';
import { trace } from './trace.js';
import { mountChat, chatApi } from './portal-chat.js';

const CLIENT = 'c1';
const ACTOR = 'client:c1';
const P = { paying: null, processing: false, open: null, asking: false, signing: null, svc: null, site: null, slot: null, opt: 'good', dep: true, rate: null, stars: 0 };
let el;

export function mountPortal(node) {
  el = node;
  draw();
  mountChat(el.parentElement, portalApi);
  setInterval(tick, 1000);
  on((e) => {
    draw();
    const t = ((e.type === 'job.update' && db.byId.get(e.jobId)?.customerId === CLIENT) || (e.coll === 'quotes' && rec('quotes', e.recId)?.customerId === CLIENT)) && e.actor !== ACTOR && textFor(e);
    if (t) ping(t);
  });
}

// The texts the client gets as the job moves along. In a client build these
// go out through an SMS provider such as Twilio; here they show in the portal.
function textFor(e) {
  if (e.coll === 'quotes') { const q = rec('quotes', e.recId); return e.patch?.status === 'sent' ? `${IND.company.split(' ')[0]}: Your quote ${q.id} for ${q.title.toLowerCase()} is ready, ${fmtMoney(q.total)}. Review and sign it in your portal.` : null; }
  if (e.type !== 'job.update') return null;
  const j = db.byId.get(e.jobId), p = e.patch, tech = person(j.techId)?.name.split(' ')[0] || 'Your ' + IND.worker;
  const co = IND.company.split(' ')[0];
  if (p.enRoute) return `${co}: ${tech} is on the way for your ${j.title.toLowerCase()}. Arriving around ${fmtTime(p.enRoute.eta)}.`;
  if (p.status === 'in_progress' && p.checkin) return `${co}: ${tech} has arrived and checked in at ${fmtTime(p.checkin.t)}.`;
  if (p.status === 'done') return `${co}: ${j.title} is done. Photos and sign-off are in your portal.`;
  if (p.status === 'invoiced') return `${co}: Invoice ${j.invoiceNo} for ${fmtMoney(j.price)} is ready. Pay in your portal.`;
  if (p.status === 'paid') return `${co}: Thanks, we received ${fmtMoney(j.price)} for ${j.invoiceNo}.`;
  return null;
}
const texts = () => db.events.filter((e) => (e.type === 'job.update' && db.byId.get(e.jobId)?.customerId === CLIENT) || (e.coll === 'quotes' && rec('quotes', e.recId)?.customerId === CLIENT)).map((e) => ({ t: e.t, msg: textFor(e) })).filter((x) => x.msg);
function ping(msg) {
  const n = document.createElement('div');
  n.className = 'sms';
  n.innerHTML = `<span>${ic('msg')}Messages · now</span>${esc(msg)}`;
  el.appendChild(n);
  setTimeout(() => n.remove(), 4500);
}

const stepIdx = (s) => ({ new: 0, scheduled: 0, in_progress: 1, done: 2, invoiced: 2, paid: 3 }[s] ?? 0);

function steps(j) {
  const i = stepIdx(j.status);
  return `<div class="steps">${[0, 1, 2, 3].map((k) => `<span class="${k < i || (k === i && j.status === 'paid') ? 'on' : k === i ? (j.status === 'in_progress' ? 'now' : 'on') : ''}"></span>`).join('')}</div><div class="slbl"><span>Booked</span><span>On site</span><span>Completed</span><span>Paid</span></div>`;
}

function draw() {
  const keep = el.scrollTop;
  const c = customer(CLIENT);
  const mine = db.jobs.filter((j) => j.customerId === CLIENT && j.status !== 'cancelled');
  const live = mine.filter((j) => j.status === 'in_progress' || (sameDay(j.start, TODAY) && j.status === 'scheduled')).sort((a, b) => a.start.localeCompare(b.start));
  const approve = mine.filter((j) => !j.approved);
  const quotes = db.quotes.filter((q) => q.customerId === CLIENT && ['requested', 'sent'].includes(q.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const plans = db.contracts.filter((k) => k.customerId === CLIENT && k.active);
  const toPay = mine.filter((j) => j.status === 'invoiced').sort((a, b) => b.start.localeCompare(a.start));
  const doneToday = mine.filter((j) => ['done', 'invoiced', 'paid'].includes(j.status) && j.photos.length).sort((a, b) => b.start.localeCompare(a.start));
  const past = mine.filter((j) => j.status === 'paid' && !j.photos.length).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 4);
  const upcoming = mine.filter((j) => new Date(j.start) > new Date(TODAY.getTime() + 86400000) && j.approved).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);

  el.innerHTML = `<div class="pt"><span class="lg">${esc(c.name[0])}</span><div><b>${esc(c.name)}</b><small>${esc(IND.portalSub)}</small></div><span style="flex:1"></span>${avatarTxt(c.contact)}</div>
  ${P.paying ? payView(db.byId.get(P.paying)) : P.asking ? askView(c) : P.signing ? signView(rec('quotes', P.signing)) : `
  ${P.rate ? rateView(db.byId.get(P.rate)) : ''}
  <div class="psec"><button class="btn reqb" id="ask">${ic('plus')}Request new work</button></div>
  ${quotes.length ? `<div class="psec" id="pquotes"><h3>Quotes</h3>${quotes.map((q) => q.status === 'requested' ? `<div class="pj"><div class="r"><h4>${esc(q.title)}</h4><span class="sp"></span><span class="pill st-new"><i></i>Requested</span></div><p class="muted">“${esc(q.request)}”</p><p class="muted" style="font-size:12px">Sent ${ago(q.createdAt)}. ${esc(IND.company)} usually quotes within a few hours.</p></div>` : `<div class="pj"><div class="r"><h4>${esc(q.title)}</h4><span class="sp"></span><b>${fmtMoney(q.total)}</b></div><p class="muted">${q.id} · ${q.lines.length} line${q.lines.length > 1 ? 's' : ''}${q.validUntil ? ' · valid until ' + fmtDate(q.validUntil) : ''}</p><div style="display:flex;gap:8px"><button class="btn pri" data-sq="${q.id}">Review and sign</button></div></div>`).join('')}</div>` : ''}
  ${approve.length ? `<div class="psec"><h3>Waiting for your approval</h3>${approve.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p class="muted">${esc(j.notes)}</p><p class="muted">Proposed for ${fmtDate(j.start)} at ${fmtTime(j.start)} · ${esc(site(j).name)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-ap="${j.id}">Approve quote</button><button class="btn" data-q="${j.id}">Ask a question</button></div></div>`).join('')}</div>` : ''}
  ${live.length ? `<div class="psec" id="plive"><h3>Today</h3>${live.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="pill st-${j.status}"><i></i>${j.status === 'in_progress' ? IND.Worker + ' on site' : j.enRoute ? 'On the way · ' + fmtTime(j.enRoute.eta) : 'Booked for ' + fmtTime(j.start)}</span></div>${steps(j)}${j.enRoute && !j.checkin && j.techId ? track(j) : ''}<p class="muted">${person(j.techId) ? `${esc(person(j.techId).name)}${j.checkin ? ` checked in at ${fmtTime(j.checkin.t)}` : ' is your ' + IND.worker}` : IND.Worker + ' to be confirmed'} · ${esc(site(j).name)}</p>${j.notes ? `<p class="muted" style="font-size:12px">${esc(j.notes.split('\n')[0])}</p>` : ''}</div>`).join('')}</div>` : ''}
  ${toPay.length ? `<div class="psec"><h3>Invoices to pay</h3>${toPay.map((j) => `<div class="pj"><div class="r"><span class="mono muted">${j.invoiceNo}</span><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p>${esc(j.title)} · ${fmtDate(j.start)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-pay="${j.id}">Pay ${fmtMoney(j.price - (j.deposit || 0))} by card</button><button class="btn" data-pdf="${j.id}">${ic('down')}PDF</button></div></div>`).join('')}</div>` : ''}
  ${doneToday.length ? `<div class="psec"><h3>Completed work</h3>${doneToday.slice(0, 4).map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="pill st-${j.status}"><i></i>${j.status === 'done' ? 'Completed' : STATUS_LABEL[j.status]}</span></div>${steps(j)}<p class="muted">Completed by ${esc(person(j.techId)?.name || '')} · ${fmtDate(j.start)}${j.checkin ? ` · on site from ${fmtTime(j.checkin.t)}` : ''}</p><div class="photos">${j.photos.map((p) => `<img src="${safeImg(p)}" alt="Photo of the work">`).join('')}</div>${j.signature ? `<div class="muted" style="font-size:11.5px">Signed off on site<br><img src="${safeImg(j.signature)}" alt="Signature" style="max-height:40px"></div>` : ''}${j.status === 'done' ? '<p class="muted" style="font-size:12px">Invoice on its way</p>' : ''}</div>`).join('')}</div>` : ''}
  ${upcoming.length ? `<div class="psec"><h3>Coming up</h3>${upcoming.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="muted">${fmtDate(j.start)}, ${fmtTime(j.start)}</span></div></div>`).join('')}</div>` : ''}
  ${texts().length ? `<div class="psec"><h3>Texts to ${esc(c.contact.split(' ')[0])} · ${esc(c.phone)}</h3><div class="pj smslist">${texts().slice(0, 5).map((x) => `<div class="bub">${esc(x.msg)}<small>${ago(x.t)}</small></div>`).join('')}</div></div>` : ''}
  ${plans.length ? `<div class="psec"><h3>Your plan</h3>${plans.map((k) => `<div class="pj"><div class="r"><h4>${esc(k.name)}</h4><span class="sp"></span><b>${fmtMoney(k.price)}</b></div><p class="muted">${{ weekly: 'Every week', monthly: 'Every month', quarterly: 'Every 3 months' }[k.every]} · next visit ${fmtDate(k.next)} · ${k.visits} visits so far</p></div>`).join('')}</div>` : ''}
  <div class="psec"><h3>History</h3>${past.map((j) => `<div class="pj"><div class="r"><span>${esc(j.title)}</span><span class="sp"></span><span class="muted">${fmtDate(j.start)}</span><button class="lnk" data-pdf="${j.id}" title="Download invoice PDF">${ic('down')}</button><span class="pill st-paid"><i></i>Paid</span></div></div>`).join('')}</div>`}`;
  el.scrollTop = keep;
  el.querySelectorAll('[data-ap]').forEach((b) => (b.onclick = () => approveJob(b.dataset.ap)));
  el.querySelectorAll('[data-sq]').forEach((b) => (b.onclick = () => { P.signing = b.dataset.sq; P.sig = null; draw(); el.scrollTop = 0; }));
  const ask = el.querySelector('#ask'); if (ask) ask.onclick = () => { P.asking = true; draw(); el.scrollTop = 0; };
  const af = el.querySelector('#askf');
  if (af) {
    el.querySelector('#aback').onclick = () => { P.asking = false; draw(); };
    af.onsubmit = (e) => { e.preventDefault(); request(af.s.value, af.d.value, af.w.value, af.site.value); };
    el.querySelector('#phb').onclick = () => photo(!P.photo);
    if (P.photo && eye) photoInto(el.querySelector('#phbox'));
    af.s.onchange = () => { P.svc = af.s.value; P.slot = null; P.desc = af.d.value; draw(); };
    af.site.onchange = () => { P.site = af.site.value; P.slot = null; P.desc = af.d.value; draw(); };
    el.querySelectorAll('[data-slot]').forEach((b) => (b.onclick = () => { P.slot = +b.dataset.slot; P.desc = af.d.value; draw(); }));
    const bk = el.querySelector('#pbk'); if (bk) bk.onclick = () => book(af.d.value);
  }
  const sf = el.querySelector('#signf');
  if (sf) {
    el.querySelector('#sback').onclick = () => { P.signing = null; draw(); };
    el.querySelector('#decl').onclick = () => { updateRec('quotes', P.signing, { status: 'declined' }, ACTOR, 'declined the quote'); P.signing = null; draw(); toast('Quote declined. The team will see your reply.'); };
    padIn(el.querySelector('#qpad'));
    sf.querySelectorAll('[name=opt]').forEach((r) => (r.onchange = () => { P.opt = r.value; signTotals(); }));
    sf.querySelector('#dep').onchange = (e) => { P.dep = e.target.checked; signTotals(); };
    signTotals();
    sf.onsubmit = (e) => { e.preventDefault(); accept(P.signing); };
  }
  el.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { P.stars = +b.dataset.st; draw(); }));
  const rs = el.querySelector('#rsend'); if (rs) rs.onclick = () => sendReview(el.querySelector('#rtxt').value);
  const rx = el.querySelector('#rskip'); if (rx) rx.onclick = () => { P.rate = null; P.stars = 0; draw(); };
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => toast(`Your question goes to the ${esc(IND.company)} team, who see it next to the job. (Demo: not sent.)`)));
  el.querySelectorAll('[data-pdf]').forEach((b) => (b.onclick = () => { const j = db.byId.get(b.dataset.pdf); downloadBlob(invoicePdf(j), `${j.invoiceNo}.pdf`); }));
  el.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => { P.paying = b.dataset.pay; draw(); }));
  const f = el.querySelector('#payf');
  if (f) {
    el.querySelector('#pback').onclick = () => { P.paying = null; draw(); };
    f.onsubmit = (e) => { e.preventDefault(); pay(P.paying); };
  }
}

let slotCache = { k: '', v: [] };
function slots(svc, siteId) {
  const k = svc + siteId + db.log.length;
  if (slotCache.k !== k) { const t0 = performance.now(); slotCache = { k, v: openSlots(svc, siteId, CLIENT) }; trace('event', `Found ${slotCache.v.length} open times for ${svc.toLowerCase()} in ${Math.round(performance.now() - t0)} ms, from the team's real gaps and drive times`); }
  return slotCache.v;
}
function askView(c) {
  const svc = P.svc || IND.request.svc, siteId = P.site || c.sites[0].id;
  const s = SERVICES.find((x) => x.name === svc) || SERVICES[0];
  const list = slots(svc, siteId);
  const sel = P.slot != null ? list[P.slot] : null;
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="psec"><button class="back" id="aback">${ic('back')}Back</button><h3>Request new work</h3>
  <button type="button" class="btn photob" id="phb" aria-expanded="${!!P.photo}">${ic('cam')}Show us with a photo</button><div id="phbox" ${P.photo ? '' : 'hidden'}></div>
  <form class="pay" id="askf"><label>What do you need?<select name="s">${SERVICES.map((x) => `<option ${x.name === svc ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
  <label>Where<select name="site">${c.sites.map((x) => `<option value="${x.id}" ${x.id === siteId ? 'selected' : ''}>${esc(x.name)} · ${esc(x.address.split(',')[0])}</option>`).join('')}</select></label>
  <label>Tell us more<textarea name="d" rows="3">${esc(P.desc ?? IND.request.text)}</textarea></label>
  <div class="slots"><div class="lbl2">Book a time now <span class="muted">· about ${s.hrs} h · from ${fmtMoney(s.price[0])}</span></div>
    <div class="sl">${list.map((x, i) => `<button type="button" class="slot ${P.slot === i ? 'on' : ''}" data-slot="${i}"><b>${fmtTime(x.start)}</b><small>${day(x.start)}</small></button>`).join('') || '<span class="muted">No open times this week. Send a request instead.</span>'}</div>
    ${sel ? `<p class="muted" style="font-size:12px;margin:6px 0 0">${esc(sel.tech.name)} is the best fit: ${sel.drive} min away from the job before, and has the right skills.</p>` : ''}
    <button type="button" class="btn pri" id="pbk" style="justify-content:center;padding:10px;margin-top:8px" ${sel ? '' : 'disabled'}>${sel ? `Book ${day(sel.start)}, ${fmtTime(sel.start)}` : 'Pick a time to book'}</button></div>
  <div class="or"><span>or</span></div>
  <label>How soon<select name="w"><option>As soon as possible</option><option selected>This week</option><option>I'm flexible</option></select></label>
  <button class="btn" style="justify-content:center;padding:10px">Ask for a quote first</button>
  <span class="muted" style="font-size:11.5px">Times come from the team's real schedule. A quote request is answered here, and nothing is booked until you accept it.</span></form></div>`;
}

function book(text) {
  const c = customer(CLIENT), svc = P.svc || IND.request.svc, siteId = P.site || c.sites[0].id;
  const x = slots(svc, siteId)[P.slot]; if (!x) return;
  const s = SERVICES.find((v) => v.name === svc);
  const e = createJob({ customerId: CLIENT, siteId, title: svc, svc, techId: x.tech.id, status: 'scheduled', start: x.start, hours: s.hrs, price: Math.round((s.price[0] + s.price[1]) / 10) * 5, notes: text || '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, booked: true }, ACTOR);
  P.asking = false; P.slot = null; P.desc = null; draw();
  toast(`Booked for ${fmtDate(x.start)} at ${fmtTime(x.start)} with ${esc(x.tech.name.split(' ')[0])}. A confirmation is on its way.`);
  return e.jobId;
}

// Where the worker is on the way to you, and how long until they arrive.
function trackPos(j) {
  const t0 = new Date(j.enRoute.t).getTime(), t1 = new Date(j.enRoute.eta).getTime();
  const prev = db.jobs.filter((x) => x.techId === j.techId && x.id !== j.id && sameDay(x.start, TODAY) && new Date(x.start).getTime() + x.hours * 3600000 <= t0 + 60000).sort((a, b) => b.start.localeCompare(a.start))[0];
  const a = prev ? spot(site(prev)) : YARD, b = spot(site(j));
  const f = Math.min(1, Math.max(0, (Date.now() - t0) / Math.max(1, t1 - t0)));
  return { a, b, f, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, left: Math.max(0, Math.ceil((t1 - Date.now()) / 60000)) };
}
function track(j) {
  const p = trackPos(j), n = person(j.techId).name.split(' ')[0];
  const X = (v) => (v * 1000).toFixed(0), Y = (v) => (v * 600).toFixed(0);
  return `<div class="track" data-tr="${j.id}"><svg viewBox="0 0 1000 600"><rect width="1000" height="600" fill="#eef0f3"/><path d="M0 200H1000M0 420H1000M300 0V600M700 0V600" stroke="#fff" stroke-width="18"/>
    <line x1="${X(p.a.x)}" y1="${Y(p.a.y)}" x2="${X(p.b.x)}" y2="${Y(p.b.y)}" stroke="#3b5bfd" stroke-width="10" stroke-dasharray="4 22" stroke-linecap="round"/>
    <circle cx="${X(p.b.x)}" cy="${Y(p.b.y)}" r="26" fill="#0b0b0c"/><circle cx="${X(p.b.x)}" cy="${Y(p.b.y)}" r="9" fill="#fff"/>
    <circle class="me" cx="0" cy="0" r="30" fill="#3b5bfd" stroke="#fff" stroke-width="8" style="transform:translate(${X(p.x)}px,${Y(p.y)}px)"/></svg>
    <div class="eta"><b>${p.left ? `${p.left} min` : 'Arriving now'}</b><span>${esc(n)} is on the way · ${fmtTime(j.enRoute.eta)}</span></div></div>`;
}
function tick() {
  el?.querySelectorAll('[data-tr]').forEach((box) => {
    const j = db.byId.get(box.dataset.tr); if (!j?.enRoute) return;
    const p = trackPos(j), c = box.querySelector('.me');
    c.style.transform = `translate(${(p.x * 1000).toFixed(1)}px,${(p.y * 600).toFixed(1)}px)`;
    box.querySelector('.eta b').textContent = p.left ? `${p.left} min` : 'Arriving now';
  });
}

function rateView(j) {
  if (!j) return '';
  const n = person(j.techId)?.name.split(' ')[0] || 'the team';
  return `<div class="psec"><div class="pj rate"><h4>How did ${esc(n)} do?</h4><p class="muted">${esc(j.title)} · ${fmtDate(j.start)}</p>
    <div class="stars5">${[1, 2, 3, 4, 5].map((k) => `<button data-st="${k}" class="${k <= P.stars ? 'on' : ''}" aria-label="${k} stars">★</button>`).join('')}</div>
    ${P.stars ? `<textarea id="rtxt" rows="2" class="note" placeholder="Anything to add? (optional)"></textarea><button class="btn pri" id="rsend" style="justify-content:center">Send review</button>` : ''}
    <button class="btn" id="rskip" style="justify-content:center">Not now</button></div></div>`;
}
function sendReview(text) {
  const j = db.byId.get(P.rate); if (!j || !P.stars) return;
  const words = { 1: 'Not happy with this one.', 2: 'Could have gone better.', 3: 'It was OK.', 4: 'Good work, thanks.', 5: 'Great job, thank you!' };
  createRec('reviews', nextId('reviews', 'RV-'), { jobId: j.id, techId: j.techId, customerId: CLIENT, stars: P.stars, text: (text || '').trim().slice(0, 400) || words[P.stars], at: new Date().toISOString() }, ACTOR, `left a ${P.stars}-star review`);
  P.rate = null; P.stars = 0; draw();
  toast('Thanks for the review. The team sees it right away.');
}

function signView(q) {
  if (!q) { P.signing = null; return ''; }
  return `<div class="psec"><button class="back" id="sback">${ic('back')}Back</button><h3>Quote ${q.id} · ${esc(q.title)}</h3>
  <form class="pay" id="signf"><table class="qt"><tbody>${q.lines.map((l) => `<tr><td>${esc(l.d)}</td><td class="num muted">${l.q} × ${fmtMoney(l.p)}</td><td class="num">${fmtMoney(l.q * l.p)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Quoted work</td><td class="num">${fmtMoney(q.total)}</td></tr></tfoot></table>
  <div class="opts">${quoteOptions(q).map((o) => `<label class="optc"><input type="radio" name="opt" value="${o.key}" ${P.opt === o.key ? 'checked' : ''}><b>${o.name}</b><span class="muted">${esc(o.note)}</span><em>${fmtMoney(o.total)}</em></label>`).join('')}</div>
  <label class="dep"><input type="checkbox" id="dep" ${P.dep ? 'checked' : ''}><span>Pay a ${DEPOSIT * 100}% deposit now, <b id="depv"></b>, with Stripe's test card. The rest is due when the work is done.</span></label>
  ${q.request ? `<p class="muted" style="font-size:12px;margin:0">${esc(q.request)}</p>` : ''}
  <label>Sign to accept<canvas class="pad" id="qpad" width="560" height="200"></canvas></label>
  <button class="btn pri" id="acc" style="justify-content:center;padding:10px" ${P.sig ? '' : 'disabled'}>Accept and sign</button>
  <button type="button" class="btn" id="decl" style="justify-content:center">Decline</button>
  <span class="muted" style="font-size:11.5px">Signed as ${esc(customer(CLIENT).contact)}. Accepting books the work, and you'll get a confirmation with the date.</span></form></div>`;
}

function chosen(q) { const o = quoteOptions(q).find((x) => x.key === P.opt) || quoteOptions(q)[0]; return { ...o, deposit: P.dep ? Math.round(o.total * DEPOSIT) : 0 }; }
function signTotals() {
  const q = rec('quotes', P.signing); if (!q) return;
  const o = chosen(q), b = el.querySelector('#acc'), d = el.querySelector('#depv');
  if (d) d.textContent = fmtMoney(Math.round(o.total * DEPOSIT));
  if (b) b.textContent = `Accept and sign · ${fmtMoney(o.total)}${o.deposit ? ` · pay ${fmtMoney(o.deposit)} now` : ''}`;
}

function padIn(cv) {
  const g = cv.getContext('2d'); g.lineWidth = 3.5; g.lineCap = 'round'; g.strokeStyle = '#0b0b0c';
  if (P.sigImg) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0); im.src = P.sigImg; }
  let on = false, moved = 0;
  const pt = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * cv.width, ((e.clientY - r.top) / r.height) * cv.height]; };
  cv.onpointerdown = (e) => { on = true; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pt(e)); };
  cv.onpointermove = (e) => { if (on) { g.lineTo(...pt(e)); g.stroke(); moved++; } };
  cv.onpointerup = () => { on = false; if (moved > 6) { P.sigImg = cv.toDataURL(); P.sig = cv.toDataURL('image/png'); el.querySelector('#acc').disabled = false; } };
}
function autoSignQuote() {
  const cv = el.querySelector('#qpad'); if (!cv) return;
  const g = cv.getContext('2d'); g.lineWidth = 3.5; g.lineCap = 'round'; g.strokeStyle = '#0b0b0c'; g.beginPath();
  for (let x = 70; x < 470; x += 4) { const y = 110 + Math.sin(x / 16) * 30 * Math.sin(x / 80) + (x > 320 ? Math.cos(x / 8) * 10 : 0); x === 70 ? g.moveTo(x, y) : g.lineTo(x, y); }
  g.stroke(); P.sigImg = cv.toDataURL(); P.sig = P.sigImg; el.querySelector('#acc').disabled = false;
}

// The photo reader is only loaded when someone opens it.
let eye = null;
async function photo(open = true) {
  P.photo = open; if (open) eye ||= await import('./ai/photo.js');
  draw(); return eye;
}
function photoInto(box) { eye.photoView(box, (svc, text, img) => { P.photo = false; request(svc, text, 'This week', P.site, img); }); }
export function request(svc, text, when, siteId, photo = null) {
  const id = nextId('quotes', 'Q-'), c = customer(CLIENT);
  createRec('quotes', id, { customerId: CLIENT, siteId: siteId || c.sites[0].id, title: svc, svc, status: 'requested', lines: [], total: 0, request: `${text} (${when.toLowerCase()})`, ...(photo && { photo }), createdAt: new Date().toISOString(), sentAt: null, acceptedAt: null, signature: null, signedBy: null, jobId: null }, ACTOR, `requested a quote for ${svc.toLowerCase()}`);
  P.asking = false; draw();
  toast(`Request sent. ${esc(IND.company)} will send a quote here.`);
  return id;
}

export function accept(id) {
  const q = rec('quotes', id), s = svcByName(q.svc), o = chosen(q);
  const start = new Date(TODAY.getTime() + 4 * 86400000 + 9 * 3600000);
  const e = createJob({ customerId: q.customerId, siteId: q.siteId, title: q.title, svc: q.svc, techId: null, status: 'new', start: start.toISOString(), hours: Math.max(s?.hrs || 2, q.lines[0]?.q || 0), price: o.total, deposit: o.deposit, option: o.name, notes: q.request ? q.request.replace(/ \(.*\)$/, '') : '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, quoteId: q.id }, ACTOR);
  updateRec('quotes', id, { status: 'accepted', acceptedAt: new Date().toISOString(), signature: P.sig, signedBy: customer(CLIENT).contact, jobId: e.jobId, option: o.key, lines: o.lines, total: o.total, deposit: o.deposit }, ACTOR, `accepted and signed ${id} (${o.name}${o.deposit ? `, ${fmtMoney(o.deposit)} deposit paid` : ''})`);
  P.signing = null; P.sig = null; P.sigImg = null; P.opt = 'good'; P.dep = true; draw();
  if (o.deposit) setTimeout(() => logSync('Stripe', `Deposit ${fmtMoney(o.deposit)} for ${id} succeeded (test mode)`), 400);
  toast(`Signed${o.deposit ? ` and ${fmtMoney(o.deposit)} deposit paid` : ''}. ${esc(IND.company)} is booking it for ${fmtDate(start.toISOString())}.`);
  return e.jobId;
}

const avatarTxt = (n) => `<span class="muted" style="font-size:12px">${esc(n)}</span>`;

function payView(j) {
  if (!j) { P.paying = null; return ''; }
  return `<div class="psec"><button class="back" id="pback">${ic('back')}Back</button><h3>Pay invoice ${j.invoiceNo}</h3>
  <form class="pay" id="payf"><div class="r" style="display:flex"><b>${esc(j.title)}</b><span style="flex:1"></span><b>${fmtMoney(j.price)}</b></div>${j.deposit ? `<div class="r muted" style="display:flex"><span>Deposit paid when you signed</span><span style="flex:1"></span><span>−${fmtMoney(j.deposit)}</span></div>` : ''}
  <input value="4242 4242 4242 4242" aria-label="Card number" readonly><div class="two"><input value="12 / 34" aria-label="Expiry" readonly><input value="123" aria-label="CVC" readonly></div>
  <button class="btn pri" style="justify-content:center;padding:10px" ${P.processing ? 'disabled' : ''}>${P.processing ? 'Processing…' : 'Pay ' + fmtMoney(j.price - (j.deposit || 0))}</button>
  <span class="stripe"><span class="sb">Test mode</span>Stripe's public test card. No real money moves.</span></form></div>`;
}

export function approveJob(id) {
  updateJob(id, { approved: true, status: 'scheduled', techId: db.byId.get(id).techId || 't3' }, ACTOR, 'approved the quote');
  toast(`Quote approved. ${esc(IND.company)} has been notified and the job is booked.`);
}

export function pay(id) {
  P.processing = true; draw();
  setTimeout(() => {
    const j = db.byId.get(id);
    updateJob(id, { status: 'paid', paidAt: new Date().toISOString() }, ACTOR, `paid ${j.invoiceNo} by card`);
    P.processing = false; P.paying = null; P.rate = id; P.stars = 0; draw(); el.scrollTop = 0;
    toast(`Payment of ${fmtMoney(j.price - (j.deposit || 0))} received. Receipt sent to ${esc(customer(CLIENT).email)}.`);
    setTimeout(() => logSync('Stripe', `Payment ${fmtMoney(j.price - (j.deposit || 0))} for ${j.invoiceNo} succeeded (test mode)`), 400);
    setTimeout(() => logSync('QuickBooks', `Invoice ${j.invoiceNo} marked paid, payment matched to Stripe payout`), 1100);
  }, 1300);
}

export const portalApi = { calm: () => { P.asking = false; P.photo = false; draw(); }, chat: chatApi, photo, book, rate: (id, n) => { P.rate = id; P.stars = n; draw(); }, sendReview, pay: (id) => { P.paying = id; draw(); }, submitPay: (id) => pay(id), approve: approveJob, root: () => el, ask: () => { P.asking = true; draw(); el.scrollTop = 0; }, request: () => { const f = el.querySelector('#askf'); return request(f.s.value, f.d.value, f.w.value, f.site.value); }, sign: (id) => { P.signing = id; draw(); el.scrollTop = 0; }, autoSign: autoSignQuote, accept };
