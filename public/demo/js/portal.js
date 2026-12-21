import { db, TODAY, IND, STATUS_LABEL, updateJob, logSync, on, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, sameDay } from './data.js';
import { ic, toast } from './ui.js';
import { invoicePdf, downloadBlob } from './pdf.js';

const CLIENT = 'c1';
const ACTOR = 'client:c1';
const P = { paying: null, processing: false, open: null };
let el;

export function mountPortal(node) {
  el = node;
  draw();
  on((e) => {
    draw();
    const t = e.type === 'job.update' && db.byId.get(e.jobId)?.customerId === CLIENT && textFor(e);
    if (t) ping(t);
  });
}

// The texts the client gets as the job moves along. In a client build these
// go out through an SMS provider such as Twilio; here they show in the portal.
function textFor(e) {
  const j = db.byId.get(e.jobId), p = e.patch, tech = person(j.techId)?.name.split(' ')[0] || 'Your ' + IND.worker;
  const co = IND.company.split(' ')[0];
  if (p.enRoute) return `${co}: ${tech} is on the way for your ${j.title.toLowerCase()}. Arriving around ${fmtTime(p.enRoute.eta)}.`;
  if (p.status === 'in_progress' && p.checkin) return `${co}: ${tech} has arrived and checked in at ${fmtTime(p.checkin.t)}.`;
  if (p.status === 'done') return `${co}: ${j.title} is done. Photos and sign-off are in your portal.`;
  if (p.status === 'invoiced') return `${co}: Invoice ${j.invoiceNo} for ${fmtMoney(j.price)} is ready. Pay in your portal.`;
  if (p.status === 'paid') return `${co}: Thanks, we received ${fmtMoney(j.price)} for ${j.invoiceNo}.`;
  return null;
}
const texts = () => db.events.filter((e) => e.type === 'job.update' && db.byId.get(e.jobId)?.customerId === CLIENT).map((e) => ({ t: e.t, msg: textFor(e) })).filter((x) => x.msg);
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
  const toPay = mine.filter((j) => j.status === 'invoiced').sort((a, b) => b.start.localeCompare(a.start));
  const doneToday = mine.filter((j) => ['done', 'invoiced', 'paid'].includes(j.status) && j.photos.length).sort((a, b) => b.start.localeCompare(a.start));
  const past = mine.filter((j) => j.status === 'paid' && !j.photos.length).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 4);
  const upcoming = mine.filter((j) => new Date(j.start) > new Date(TODAY.getTime() + 86400000) && j.approved).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);

  el.innerHTML = `<div class="pt"><span class="lg">${esc(c.name[0])}</span><div><b>${esc(c.name)}</b><small>${esc(IND.portalSub)}</small></div><span style="flex:1"></span>${avatarTxt(c.contact)}</div>
  ${P.paying ? payView(db.byId.get(P.paying)) : `
  ${approve.length ? `<div class="psec"><h3>Waiting for your approval</h3>${approve.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p class="muted">${esc(j.notes)}</p><p class="muted">Proposed for ${fmtDate(j.start)} at ${fmtTime(j.start)} · ${esc(site(j).name)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-ap="${j.id}">Approve quote</button><button class="btn" data-q="${j.id}">Ask a question</button></div></div>`).join('')}</div>` : ''}
  ${live.length ? `<div class="psec" id="plive"><h3>Today</h3>${live.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="pill st-${j.status}"><i></i>${j.status === 'in_progress' ? IND.Worker + ' on site' : j.enRoute ? 'On the way · ' + fmtTime(j.enRoute.eta) : 'Booked for ' + fmtTime(j.start)}</span></div>${steps(j)}<p class="muted">${person(j.techId) ? `${esc(person(j.techId).name)}${j.checkin ? ` checked in at ${fmtTime(j.checkin.t)}` : ' is your ' + IND.worker}` : IND.Worker + ' to be confirmed'} · ${esc(site(j).name)}</p>${j.notes ? `<p class="muted" style="font-size:12px">${esc(j.notes.split('\n')[0])}</p>` : ''}</div>`).join('')}</div>` : ''}
  ${toPay.length ? `<div class="psec"><h3>Invoices to pay</h3>${toPay.map((j) => `<div class="pj"><div class="r"><span class="mono muted">${j.invoiceNo}</span><span class="sp"></span><b>${fmtMoney(j.price)}</b></div><p>${esc(j.title)} · ${fmtDate(j.start)}</p><div style="display:flex;gap:8px"><button class="btn pri" data-pay="${j.id}">Pay ${fmtMoney(j.price)} by card</button><button class="btn" data-pdf="${j.id}">${ic('down')}PDF</button></div></div>`).join('')}</div>` : ''}
  ${doneToday.length ? `<div class="psec"><h3>Completed work</h3>${doneToday.slice(0, 4).map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="pill st-${j.status}"><i></i>${j.status === 'done' ? 'Completed' : STATUS_LABEL[j.status]}</span></div>${steps(j)}<p class="muted">Completed by ${esc(person(j.techId)?.name || '')} · ${fmtDate(j.start)}${j.checkin ? ` · on site from ${fmtTime(j.checkin.t)}` : ''}</p><div class="photos">${j.photos.map((p) => `<img src="${p}" alt="Photo of the work">`).join('')}</div>${j.signature ? `<div class="muted" style="font-size:11.5px">Signed off on site<br><img src="${j.signature}" alt="Signature" style="max-height:40px"></div>` : ''}${j.status === 'done' ? '<p class="muted" style="font-size:12px">Invoice on its way</p>' : ''}</div>`).join('')}</div>` : ''}
  ${upcoming.length ? `<div class="psec"><h3>Coming up</h3>${upcoming.map((j) => `<div class="pj"><div class="r"><h4>${esc(j.title)}</h4><span class="sp"></span><span class="muted">${fmtDate(j.start)}, ${fmtTime(j.start)}</span></div></div>`).join('')}</div>` : ''}
  ${texts().length ? `<div class="psec"><h3>Texts to ${esc(c.contact.split(' ')[0])} · ${esc(c.phone)}</h3><div class="pj smslist">${texts().slice(0, 5).map((x) => `<div class="bub">${esc(x.msg)}<small>${ago(x.t)}</small></div>`).join('')}</div></div>` : ''}
  <div class="psec"><h3>History</h3>${past.map((j) => `<div class="pj"><div class="r"><span>${esc(j.title)}</span><span class="sp"></span><span class="muted">${fmtDate(j.start)}</span><button class="lnk" data-pdf="${j.id}" title="Download invoice PDF">${ic('down')}</button><span class="pill st-paid"><i></i>Paid</span></div></div>`).join('')}</div>`}`;
  el.scrollTop = keep;
  el.querySelectorAll('[data-ap]').forEach((b) => (b.onclick = () => approveJob(b.dataset.ap)));
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => toast(`Your question goes to the ${esc(IND.company)} team, who see it next to the job. (Demo: not sent.)`)));
  el.querySelectorAll('[data-pdf]').forEach((b) => (b.onclick = () => { const j = db.byId.get(b.dataset.pdf); downloadBlob(invoicePdf(j), `${j.invoiceNo}.pdf`); }));
  el.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => { P.paying = b.dataset.pay; draw(); }));
  const f = el.querySelector('#payf');
  if (f) {
    el.querySelector('#pback').onclick = () => { P.paying = null; draw(); };
    f.onsubmit = (e) => { e.preventDefault(); pay(P.paying); };
  }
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

export const portalApi = { pay: (id) => { P.paying = id; draw(); }, submitPay: (id) => pay(id), approve: approveJob, root: () => el };
