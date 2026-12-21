import { db, TODAY, IND, SERVICES, STATUS_LABEL, updateJob, createJob, createRec, updateRec, nextId, rec, svcByName, logSync, on, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, sameDay } from './data.js';
import { safeImg } from './guard.js';
import { ic, toast } from './ui.js';
import { invoicePdf, downloadBlob } from './pdf.js';

const CLIENT = 'c1';
const ACTOR = 'client:c1';
const P = { paying: null, processing: false, open: null, asking: false, signing: null };
let el;

export function mountPortal(node) {
  el = node;
  draw();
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
  <div class="psec"><button class="btn reqb" id="ask">${ic('plus')}Request new work</button></div>
  ${quotes.length ? `<div class="psec" id="pquotes"><h3>Quotes</h3>${quotes.map((q) => q.status === 'requested' ? `<div class="pj"><div class="r"><h4>${esc(q.title)}</h4><span class="sp"></span><span class="pill st-new"><i></i>Requested</span></div><p class="muted">“${esc(q.request)}”</p><p class="muted" style="font-size:12px">Sent ${ago(q.createdAt)}. ${esc(IND.company)} usually quotes within a few hours.</p></div>` : `<div class="pj"><div class="r"><h4>${esc(q.title)}</h4><span class="sp"></span><b>${fmtMoney(q.total)}</b></div><p class="muted">${q.id} · ${q.lines.length} line${q.lines.length > 1 ? 's' : ''}${q.validUntil ? ' · valid until ' + fmtDate(q.validUntil) : ''}</p><div style="display:flex;gap:8px"><button class="btn pri" data-sq="${q.id}">Review and sign</button></div></div>`).join('')}</div>` : ''}
  ${approve.length ? `<div class="psec"><h3>Waiting for your approval</h3>${approve.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p class="muted">${esc(j.notes)}</p><p class="muted">Proposed for ${fmtDate(j.start)} at ${fmtTime(j.start)} · ${esc(site(j).name)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-ap="${j.id}">Approve quote</button><button class="btn" data-q="${j.id}">Ask a question</button></div></div>`).join('')}</div>` : ''}
  ${live.length ? `<div class="psec" id="plive"><h3>Today</h3>${live.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="pill st-${j.status}"><i></i>${j.status === 'in_progress' ? IND.Worker + ' on site' : j.enRoute ? 'On the way · ' + fmtTime(j.enRoute.eta) : 'Booked for ' + fmtTime(j.start)}</span></div>${steps(j)}<p class="muted">${person(j.techId) ? `${esc(person(j.techId).name)}${j.checkin ? ` checked in at ${fmtTime(j.checkin.t)}` : ' is your ' + IND.worker}` : IND.Worker + ' to be confirmed'} · ${esc(site(j).name)}</p>${j.notes ? `<p class="muted" style="font-size:12px">${esc(j.notes.split('\n')[0])}</p>` : ''}</div>`).join('')}</div>` : ''}
  ${toPay.length ? `<div class="psec"><h3>Invoices to pay</h3>${toPay.map((j) => `<div class="pj"><div class="r"><span class="mono muted">${j.invoiceNo}</span><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p>${esc(j.title)} · ${fmtDate(j.start)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-pay="${j.id}">Pay ${fmtMoney(j.price)} by card</button><button class="btn" data-pdf="${j.id}">${ic('down')}PDF</button></div></div>`).join('')}</div>` : ''}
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
  if (af) { el.querySelector('#aback').onclick = () => { P.asking = false; draw(); }; af.onsubmit = (e) => { e.preventDefault(); request(af.s.value, af.d.value, af.w.value, af.site.value); }; }
  const sf = el.querySelector('#signf');
  if (sf) {
    el.querySelector('#sback').onclick = () => { P.signing = null; draw(); };
    el.querySelector('#decl').onclick = () => { updateRec('quotes', P.signing, { status: 'declined' }, ACTOR, 'declined the quote'); P.signing = null; draw(); toast('Quote declined. The team will see your reply.'); };
    padIn(el.querySelector('#qpad'));
    sf.onsubmit = (e) => { e.preventDefault(); accept(P.signing); };
  }
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => toast(`Your question goes to the ${esc(IND.company)} team, who see it next to the job. (Demo: not sent.)`)));
  el.querySelectorAll('[data-pdf]').forEach((b) => (b.onclick = () => { const j = db.byId.get(b.dataset.pdf); downloadBlob(invoicePdf(j), `${j.invoiceNo}.pdf`); }));
  el.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => { P.paying = b.dataset.pay; draw(); }));
  const f = el.querySelector('#payf');
  if (f) {
    el.querySelector('#pback').onclick = () => { P.paying = null; draw(); };
    f.onsubmit = (e) => { e.preventDefault(); pay(P.paying); };
  }
}

function askView(c) {
  return `<div class="psec"><button class="back" id="aback">${ic('back')}Back</button><h3>Request new work</h3>
  <form class="pay" id="askf"><label>What do you need?<select name="s">${SERVICES.map((s) => `<option ${s.name === IND.request.svc ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
  <label>Where<select name="site">${c.sites.map((s) => `<option value="${s.id}">${esc(s.name)} · ${esc(s.address.split(',')[0])}</option>`).join('')}</select></label>
  <label>Tell us more<textarea name="d" rows="3">${esc(IND.request.text)}</textarea></label>
  <label>How soon<select name="w"><option>As soon as possible</option><option selected>This week</option><option>I'm flexible</option></select></label>
  <button class="btn pri" style="justify-content:center;padding:10px">Send request</button>
  <span class="muted" style="font-size:11.5px">You'll get a quote here to review and sign. Nothing is booked until you accept.</span></form></div>`;
}

function signView(q) {
  if (!q) { P.signing = null; return ''; }
  return `<div class="psec"><button class="back" id="sback">${ic('back')}Back</button><h3>Quote ${q.id} · ${esc(q.title)}</h3>
  <form class="pay" id="signf"><table class="qt"><tbody>${q.lines.map((l) => `<tr><td>${esc(l.d)}</td><td class="num muted">${l.q} × ${fmtMoney(l.p)}</td><td class="num">${fmtMoney(l.q * l.p)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total</td><td class="num">${fmtMoney(q.total)}</td></tr></tfoot></table>
  ${q.request ? `<p class="muted" style="font-size:12px;margin:0">${esc(q.request)}</p>` : ''}
  <label>Sign to accept<canvas class="pad" id="qpad" width="560" height="200"></canvas></label>
  <button class="btn pri" id="acc" style="justify-content:center;padding:10px" ${P.sig ? '' : 'disabled'}>Accept and sign · ${fmtMoney(q.total)}</button>
  <button type="button" class="btn" id="decl" style="justify-content:center">Decline</button>
  <span class="muted" style="font-size:11.5px">Signed as ${esc(customer(CLIENT).contact)}. Accepting books the work, and you'll get a confirmation with the date.</span></form></div>`;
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

export function request(svc, text, when, siteId) {
  const id = nextId('quotes', 'Q-'), c = customer(CLIENT);
  createRec('quotes', id, { customerId: CLIENT, siteId: siteId || c.sites[0].id, title: svc, svc, status: 'requested', lines: [], total: 0, request: `${text} (${when.toLowerCase()})`, createdAt: new Date().toISOString(), sentAt: null, acceptedAt: null, signature: null, signedBy: null, jobId: null }, ACTOR, `requested a quote for ${svc.toLowerCase()}`);
  P.asking = false; draw();
  toast(`Request sent. ${esc(IND.company)} will send a quote here.`);
  return id;
}

export function accept(id) {
  const q = rec('quotes', id), s = svcByName(q.svc);
  const start = new Date(TODAY.getTime() + 4 * 86400000 + 9 * 3600000);
  const e = createJob({ customerId: q.customerId, siteId: q.siteId, title: q.title, svc: q.svc, techId: null, status: 'new', start: start.toISOString(), hours: Math.max(s?.hrs || 2, q.lines[0]?.q || 0), price: q.total, notes: q.request ? q.request.replace(/ \(.*\)$/, '') : '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, quoteId: q.id }, ACTOR);
  updateRec('quotes', id, { status: 'accepted', acceptedAt: new Date().toISOString(), signature: P.sig, signedBy: customer(CLIENT).contact, jobId: e.jobId }, ACTOR, `accepted and signed ${id}`);
  P.signing = null; P.sig = null; P.sigImg = null; draw();
  toast(`Signed. ${esc(IND.company)} is booking it for ${fmtDate(start.toISOString())}.`);
  return e.jobId;
}

const avatarTxt = (n) => `<span class="muted" style="font-size:12px">${esc(n)}</span>`;

function payView(j) {
  if (!j) { P.paying = null; return ''; }
  return `<div class="psec"><button class="back" id="pback">${ic('back')}Back</button><h3>Pay invoice ${j.invoiceNo}</h3>
  <form class="pay" id="payf"><div class="r" style="display:flex"><b>${esc(j.title)}</b><span style="flex:1"></span><b>${fmtMoney(j.price)}</b></div>
  <input value="4242 4242 4242 4242" aria-label="Card number" readonly><div class="two"><input value="12 / 34" aria-label="Expiry" readonly><input value="123" aria-label="CVC" readonly></div>
  <button class="btn pri" style="justify-content:center;padding:10px" ${P.processing ? 'disabled' : ''}>${P.processing ? 'Processing…' : 'Pay ' + fmtMoney(j.price)}</button>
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
    P.processing = false; P.paying = null; draw();
    toast(`Payment of ${fmtMoney(j.price)} received. Receipt sent to ${esc(customer(CLIENT).email)}.`);
    setTimeout(() => logSync('Stripe', `Payment ${fmtMoney(j.price)} for ${j.invoiceNo} succeeded (test mode)`), 400);
    setTimeout(() => logSync('QuickBooks', `Invoice ${j.invoiceNo} marked paid, payment matched to Stripe payout`), 1100);
  }, 1300);
}

export const portalApi = { pay: (id) => { P.paying = id; draw(); }, submitPay: (id) => pay(id), approve: approveJob, root: () => el, ask: () => { P.asking = true; draw(); el.scrollTop = 0; }, request: () => { const f = el.querySelector('#askf'); return request(f.s.value, f.d.value, f.w.value, f.site.value); }, sign: (id) => { P.signing = id; draw(); el.scrollTop = 0; }, autoSign: autoSignQuote, accept };
