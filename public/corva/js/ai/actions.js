// What happens when an AI's action goes ahead, alone or after a person says
// yes. One place, so approving something on the AI team page does exactly what
// the screen it came from would have done.

import { db, TODAY, DAY, rec, customer, createRec, updateRec, nextId, createJob, updateJob, svcByName, quoteLines, linesTotal, logSync, fmtMoney, fmtDate, fmtTime } from '../data.js';
import { can } from './team.js';

let on = false;
export function ready() {
  if (on) return; on = true;

  can('book_visit', (d, by) => {
    const s = svcByName(d.svc), c = customer(d.who);
    const e = createJob({ customerId: c.id, siteId: c.sites[0].id, title: d.svc, svc: d.svc, techId: d.tech || null, status: d.tech ? 'scheduled' : 'new', start: d.start, hours: s.hrs, price: Math.round((s.price[0] + s.price[1]) / 10) * 5, notes: d.note || '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, booked: true, byAi: true }, by);
    logSync('Twilio', `Confirmation texted to ${c.contact}`);
    return e.jobId;
  });
  can('fix_valve', (d, by) => {
    const e = createJob({ customerId: d.who, siteId: d.site, title: d.svc, svc: d.svc, valve: true, need: d.need, techId: d.tech, status: d.tech ? 'scheduled' : 'new', start: d.start, hours: d.hours, price: d.price, notes: d.note, photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, byAi: true }, by);
    logSync('Twilio', `${customer(d.who).contact} got a text: one repair on the roof fixes all five rooms`);
    return e.jobId;
  });
  can('move_visit', (d, by) => { updateJob(d.job, { start: d.start, techId: d.tech, status: 'scheduled' }, by, `moved the visit to ${fmtDate(d.start)}, ${fmtTime(d.start)}`); return d.job; });
  can('cancel_visit', (d, by) => { updateJob(d.job, { status: 'cancelled' }, by, 'canceled the visit, asked for by the client'); return d.job; });

  can('send_emails', (d, by) => {
    for (const id of d.leads) { const l = rec('leads', id); if (l) updateRec('leads', id, { touches: l.touches + 1, stage: l.stage === 'new' ? 'contacted' : l.stage, at: new Date().toISOString() }, by, `emailed ${l.who} at ${l.name}`); }
    logSync('Gmail', `${d.leads.length} email${d.leads.length > 1 ? 's' : ''} sent from sales@corva.example`);
    return d.leads.length;
  });
  can('publish_post', (d, by) => { updateRec('posts', d.id, { status: 'scheduled' }, by, `scheduled "${rec('posts', d.id).title}"`); logSync('LinkedIn', 'Post scheduled'); return d.id; });

  can('pay_bill', (d, by) => { updateRec('bills', d.id, { status: 'cleared' }, by, `cleared ${rec('bills', d.id).no}`); logSync('QuickBooks', `Bill ${rec('bills', d.id).no} ready to pay`); return d.id; });
  can('dispute_bill', (d, by) => { updateRec('bills', d.id, { status: 'disputed', claim: d.claim }, by, `asked ${rec('bills', d.id).supplier} for ${fmtMoney(d.claim)} back`); logSync('Gmail', `Question about ${rec('bills', d.id).no} sent to ${rec('bills', d.id).supplier}`); return d.id; });
  can('remind', (d, by) => {
    for (const id of d.jobs) { const j = db.byId.get(id); updateJob(id, { chased: (j.chased || 0) + 1, chasedAt: new Date().toISOString() }, by, `sent a payment reminder for ${j.invoiceNo}`); }
    logSync('Twilio', `${d.jobs.length} payment reminder${d.jobs.length > 1 ? 's' : ''} sent with a pay link`);
    return d.jobs.length;
  });

  can('place_order', (d, by) => {
    const id = nextId('pos', 'PO-');
    createRec('pos', id, { supplier: d.supplier, lines: [{ sku: d.sku, qty: d.qty }], agreed: d.total, status: 'sent', createdAt: new Date().toISOString(), sentAt: new Date().toISOString(), receivedAt: null, auto: true, by: 'system', terms: `${d.days} days to deliver, ${d.net} days to pay` }, by, `ordered ${d.qty} × ${d.name} from ${d.supplier} for ${fmtMoney(d.total)}`);
    logSync('QuickBooks', `Purchase order ${id} to ${d.supplier}, ${fmtMoney(d.total)}`);
    return id;
  });

  can('offer_visit', (d, by) => {
    const id = nextId('quotes', 'Q-'), lines = quoteLines(d.svc);
    createRec('quotes', id, { customerId: d.who, siteId: d.site, title: `${d.svc}, before it fails`, svc: d.svc, status: 'sent', lines, total: linesTotal(lines), request: d.note, createdAt: new Date().toISOString(), sentAt: new Date().toISOString(), validUntil: new Date(Date.now() + 30 * DAY).toISOString(), acceptedAt: null, signature: null, signedBy: null, jobId: null, assetId: d.asset, by }, by, `offered ${customer(d.who).name} a visit before the unit fails`);
    return id;
  });
  can('win_back', (d, by) => {
    const c = customer(d.who), start = new Date(TODAY.getTime() + DAY); start.setHours(9, 0, 0, 0);
    createRec('calls', nextId('calls', 'CL-'), { at: start.toISOString(), by: 'u1', who: c.contact, from: c.name, topic: 'Call to win back', planned: true, lines: [], secs: 0 }, by, `planned a call with ${c.contact}`);
    logSync('Google Calendar', `Call with ${c.contact} added for ${fmtDate(start.toISOString())}, 9 AM`);
  });
  can('follow_up', (d, by) => { updateRec('calls', d.id, { followed: true }, by, `sent the follow-up to ${rec('calls', d.id).who}`); logSync('Gmail', `Follow-up sent to ${rec('calls', d.id).who}`); });
  can('move_install', (d, by) => { for (const m of d.moves) updateJob(m.job, { start: m.start }, by, `moved the install to ${fmtDate(m.start)}, ${fmtTime(m.start)}, the ducts are ready later`); });
}
