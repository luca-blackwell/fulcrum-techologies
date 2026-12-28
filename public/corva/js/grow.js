// Office screens for the newer parts of Corva: smart dispatch, route
// optimisation, equipment, automations, reviews, alerts and Ask Corva. The
// logic lives in smart.js; this file only draws it and wires the buttons.

import { db, TODAY, DAY, IND, updateJob, createRec, updateRec, nextId, rec, logSync, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, sameDay } from './data.js';
import { ic, avatar, toast, openOverlay, closeOverlay } from './ui.js';
import { trace } from './trace.js';
import { spot, YARD } from './biz.js';
import * as sm from './smart.js';
import { failCard, wireFail } from './ai/watch.js';

let X;
export function bind(x) { X = x; }
const money = () => X.role().money;

// ---------- smart dispatch ----------
export function suggest(jobId) {
  const j = db.byId.get(jobId); if (!j) return;
  const r = sm.candidates(j);
  trace('event', `Smart dispatch checked ${r.checked} people for ${j.id} in ${r.ms.toFixed(1)} ms: ${r.ranked.length} fit, ${r.excluded.length} ruled out`);
  const sk = sm.skillName(j.svc || j.title);
  const o = openOverlay(`<div class="modal wide"><h2>Who should take ${j.id}?</h2>
    <p class="muted" style="margin:0">${esc(j.title)} for ${esc(customer(j.customerId).name)}, ${new Date(j.start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} at ${fmtTime(j.start)}. ${sk ? `Needs the ${esc(sk)} skill.` : 'Anyone on the team can do it.'}</p>
    <div class="rk">${r.ranked.slice(0, 6).map((c, i) => `<div class="rkr ${i === 0 ? 'top' : ''}">${avatar(c.tech.name, 28)}<div><b>${esc(c.tech.name)}</b>${i === 0 ? ' <span class="pill st-done"><i></i>Best fit</span>' : ''}${c.tech.id === j.techId ? ' <span class="pill"><i></i>Assigned now</span>' : ''}<div class="muted">${c.why.map(esc).join(' · ')}</div></div><span class="sp"></span><span class="sc" title="Score out of 100">${c.score}</span>${X.role().assign && c.tech.id !== j.techId ? `<button class="btn ${i === 0 ? 'pri' : ''} sm" data-as="${c.tech.id}">Assign</button>` : ''}</div>`).join('') || '<div class="li muted">Nobody fits this slot. Try another time.</div>'}</div>
    ${r.excluded.length ? `<details class="exc"><summary>${r.excluded.length} ruled out</summary>${r.excluded.map((x) => `<div>${esc(x.tech.name)}: ${esc(x.why)}</div>`).join('')}</details>` : ''}
    <p class="muted" style="font-size:11.5px;margin:0">Checked ${r.checked} people in ${r.ms.toFixed(1)} ms. Hard rules first (skill, free with 30 minutes either side, can get there in time), then a score for drive time, how full the day is, past work for this customer and overtime.</p>
    <div class="acts"><button class="btn" id="cx">Close</button></div></div>`);
  o.querySelector('#cx').onclick = closeOverlay;
  o.querySelectorAll('[data-as]').forEach((b) => (b.onclick = () => {
    const t = person(b.dataset.as);
    updateJob(j.id, { techId: t.id, status: j.status === 'new' ? 'scheduled' : j.status }, X.me().id, `assigned ${t.name} (smart dispatch)`);
    closeOverlay(); toast(`${j.id} assigned to ${esc(t.name)} and sent to their phone`);
  }));
}

export function autoAssign() {
  const list = db.jobs.filter((j) => j.status === 'new').sort((a, b) => a.start.localeCompare(b.start));
  if (!list.length) return toast('Every job already has someone');
  const t0 = performance.now();
  const done = [], none = [];
  for (const j of list) {
    const r = sm.candidates(j);
    const best = r.ranked[0];
    if (!best) { none.push(j); continue; }
    updateJob(j.id, { techId: best.tech.id, status: 'scheduled' }, X.me().id, `assigned ${best.tech.name} (auto-assign)`);
    done.push({ j, best });
  }
  const ms = performance.now() - t0;
  trace('event', `Auto-assign placed ${done.length} of ${list.length} jobs in ${ms.toFixed(0)} ms`);
  const o = openOverlay(`<div class="modal wide"><h2>Assigned ${done.length} of ${list.length} jobs</h2>
    <div class="rk">${done.map(({ j, best }) => `<div class="rkr">${avatar(best.tech.name, 24)}<div><b>${esc(best.tech.name)}</b> <span class="muted">· ${j.id} ${esc(j.title)}, ${esc(customer(j.customerId).name)}</span><div class="muted">${fmtDate(j.start)} ${fmtTime(j.start)} · ${best.why.slice(0, 2).map(esc).join(' · ')}</div></div></div>`).join('')}
    ${none.map((j) => `<div class="rkr"><div><b>${j.id}</b> <span class="muted">nobody fits ${fmtTime(j.start)} on ${fmtDate(j.start)}</span></div></div>`).join('')}</div>
    <p class="muted" style="font-size:11.5px;margin:0">Done in ${ms.toFixed(0)} ms, one job at a time from the earliest, so each choice sees the ones before it. Every change is in the audit log and can be undone.</p>
    <div class="acts"><button class="btn pri" id="cx">Done</button></div></div>`);
  o.querySelector('#cx').onclick = closeOverlay;
}

// ---------- route optimisation ----------
// The aerial photo of the whole city, as wide as the live map has it (its corners are in tools/corva-map/aerial.py).
const K = 1000 / (22 * 1609.344), PHOTO = { x: 500 - 12320 * K, y: 300 - 15140 * K, w: 24640 * K, h: 30280 * K };
function mini(from, stops, color) {
  const pts = [from, ...stops.map((s) => s.p)].map((p) => [p.x * 1000, p.y * 600]), X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), hold = (v, a, b) => Math.max(a, Math.min(b, v)), n = (v) => v.toFixed(1);
  const w = Math.min(PHOTO.w, Math.max(150, (Math.max(...X) - Math.min(...X)) * 1.35, ((Math.max(...Y) - Math.min(...Y)) * 1.45) / 0.6)), h = w * 0.6, u = w / 1000;
  const x = hold((Math.max(...X) + Math.min(...X) - w) / 2, PHOTO.x, PHOTO.x + PHOTO.w - w), y = hold((Math.max(...Y) + Math.min(...Y) - h) / 2, PHOTO.y, PHOTO.y + PHOTO.h - h), line = pts.map((p) => p.map(n).join()).join(' ');
  return `<svg viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}" class="mini" aria-hidden="true"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#6d7468"/><image href="/corva/map/aerial-small.webp" x="${n(PHOTO.x)}" y="${n(PHOTO.y)}" width="${n(PHOTO.w)}" height="${n(PHOTO.h)}" preserveAspectRatio="none"/>
  <g fill="none" stroke-linejoin="round" stroke-linecap="round"><polyline points="${line}" stroke="#fff" stroke-width="${n(19 * u)}"/><polyline points="${line}" stroke="${color}" stroke-width="${n(11 * u)}"/></g>
  <circle cx="${n(pts[0][0])}" cy="${n(pts[0][1])}" r="${n(22 * u)}" fill="#0b0b0c" stroke="#fff" stroke-width="${n(6 * u)}"/>${pts.slice(1).map(([a, b], i) => `<circle cx="${n(a)}" cy="${n(b)}" r="${n(28 * u)}" fill="#fff" stroke="${color}" stroke-width="${n(8 * u)}"/><text x="${n(a)}" y="${n(b + 12 * u)}" text-anchor="middle" font-size="${n(34 * u)}" font-weight="600" fill="#0b0b0c">${i + 1}</text>`).join('')}</svg>`;
}
export function optimise(dayOffset) {
  const day = new Date(TODAY.getTime() + dayOffset * DAY);
  const r = sm.optimizeAll(day);
  trace('event', `Route optimization: ${r.plans.length} routes improved, ${r.miles.toFixed(1)} miles saved, in ${r.ms.toFixed(1)} ms`);
  if (!r.plans.length) return toast(dayOffset === 0 ? 'Routes for the rest of today are already as short as they can be' : 'Every route that day is already as short as it can be');
  const o = openOverlay(`<div class="modal wide"><h2>Shorter routes for ${dayOffset === 0 ? 'the rest of today' : day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
    <div class="kpis three"><div class="kpi"><span>Miles saved</span><b>${r.miles.toFixed(1)}</b><small>${r.plans.length} route${r.plans.length > 1 ? 's' : ''} changed</small></div><div class="kpi"><span>Driving saved</span><b>${Math.round(r.min)} min</b><small>about ${fmtMoney(r.miles * 0.67)} in fuel and wear</small></div><div class="kpi"><span>Worked out in</span><b>${r.ms.toFixed(0)} ms</b><small>on this device</small></div></div>
    ${r.plans.map((p) => `<div class="opt"><div class="r">${avatar(p.tech.name, 22)}<b>${esc(p.tech.name)}</b><span class="sp"></span><span class="muted">${p.before.miles.toFixed(1)} → <b style="color:var(--ink)">${p.after.miles.toFixed(1)} mi</b> · ${p.before.min} → ${p.after.min} min driving</span></div>
      <div class="two">${mini(p.from, p.before.stops, '#8d9099')}${mini(p.from, p.after.stops, '#3b5bfd')}</div>
      <div class="muted" style="font-size:12px">${p.after.times.map((t) => `${fmtTime(t.start)} ${esc(customer(db.byId.get(t.id).customerId).name)}${t.start !== t.was ? ` <s>${fmtTime(t.was)}</s>` : ''}`).join(' → ')}</div></div>`).join('')}
    <p class="muted" style="font-size:11.5px;margin:0">Gray is the order now, blue the new order. Started, finished and fixed jobs stay put. The rest go nearest first, then 2-opt swaps until no swap is shorter, then start times are worked out again from drive times. In a client build, customer time windows and live traffic go in too.</p>
    <div class="acts"><button class="btn" id="cx">Cancel</button>${X.role().assign ? `<button class="btn pri" id="ap">Apply ${r.plans.length} route${r.plans.length > 1 ? 's' : ''} and text clients</button>` : ''}</div></div>`);
  o.querySelector('#cx').onclick = closeOverlay;
  const ap = o.querySelector('#ap');
  if (ap) ap.onclick = () => {
    let n = 0;
    for (const p of r.plans) for (const t of p.after.times) if (t.start !== t.was) { updateJob(t.id, { start: t.start }, X.me().id, `moved to ${fmtTime(t.start)} (route optimized)`); n++; }
    closeOverlay();
    toast(`${n} jobs moved. Clients got a text with the new time (demo: not sent).`);
    if (n) setTimeout(() => logSync('Twilio', `${n} new arrival times texted to clients`), 500);
  };
}

// ---------- equipment ----------
const ASTATE = { ok: ['st-done', 'OK'], due: ['st-scheduled', 'Service due'], old: ['st-invoiced', 'Near end of life'], finding: ['st-cancelled', 'Finding open'] };
export function assetCard(siteObj, compact) {
  const list = sm.assetsAt(siteObj);
  return `<div><div class="lbl">Equipment at this site</div>${list.map((a) => { const s = sm.assetState(a); return `<div class="asset"><div class="r"><b>${esc(a.type)}</b><span class="muted">${esc(a.make)} · ${a.installed}</span><span class="sp"></span><span class="pill ${ASTATE[s.state][0]}"><i></i>${ASTATE[s.state][1]}</span></div>${compact ? '' : `<div class="muted" style="font-size:12px">${s.done.length} visit${s.done.length === 1 ? '' : 's'} on record${s.last ? `, last ${fmtDate(s.last.start)} (${esc(s.last.title.toLowerCase())})` : ''}${s.finding ? ` · finding: ${esc(s.finding.request.split(' (')[0])}` : ''}</div>`}</div>`; }).join('')}</div>`;
}
const AF = { f: 'all' };
export function assets() {
  const all = sm.allAssets().map((a) => ({ ...a, s: sm.assetState(a) }));
  const rows = AF.f === 'all' ? all : all.filter((a) => a.s.state === AF.f);
  const ct = (k) => all.filter((a) => a.s.state === k).length;
  X.header('Equipment', '<span class="muted">Every unit at every site, with its full service history</span>');
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Units on record</span><b>${all.length}</b><small>at ${db.customers.reduce((s, c) => s + c.sites.length, 0)} sites</small></div><div class="kpi"><span>Service due</span><b>${ct('due')}</b><small class="${ct('due') ? 'dn' : ''}">no visit in 6 months</small></div><div class="kpi"><span>Near end of life</span><b>${ct('old')}</b><small>replacement work to quote</small></div><div class="kpi"><span>Open findings</span><b>${ct('finding')}</b><small>logged from the field app</small></div></div>
  ${failCard(X)}
  <div class="card"><h3><div class="chips">${[['all', 'All'], ['finding', 'Findings'], ['due', 'Service due'], ['old', 'End of life'], ['ok', 'OK']].map(([k, l]) => `<button class="chip ${AF.f === k ? 'on' : ''}" data-af="${k}">${l}</button>`).join('')}</div></h3>
  <div class="tscroll"><table class="qt flat"><thead><tr><th>Unit</th><th>Where</th><th>Installed</th><th>Visits</th><th>Last service</th><th></th></tr></thead><tbody>${rows.slice(0, 200).map((a) => `<tr><td><b style="font-weight:500">${esc(a.type)}</b><div class="mono muted" style="font-size:11px">${a.id} · ${esc(a.make)} · SN ${a.serial}</div></td><td>${esc(a.customer.name)}<div class="muted" style="font-size:11.5px">${esc(a.site.address.split(',')[0])}</div></td><td class="num">${a.installed}<div class="muted" style="font-size:11px">${a.s.age} yrs</div></td><td class="num">${a.s.done.length}</td><td>${a.s.last ? `<a href="#" data-oj="${a.s.last.id}">${fmtDate(a.s.last.start)}</a>` : '<span class="muted">Never</span>'}</td><td><span class="pill ${ASTATE[a.s.state][0]}"><i></i>${ASTATE[a.s.state][1]}</span>${a.s.finding ? `<div class="muted" style="font-size:11px;margin-top:3px"><a href="#" data-oq="${a.s.finding.id}">${a.s.finding.id}</a> ${esc(a.s.finding.request.split(' (')[0])}</div>` : ''}</td></tr>`).join('')}</tbody></table></div></div></div>`;
  wireFail(X, assets);
  X.mb().querySelectorAll('[data-af]').forEach((b) => (b.onclick = () => { AF.f = b.dataset.af; assets(); }));
  X.mb().querySelectorAll('[data-oj]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); X.openJob(a.dataset.oj); }));
  X.mb().querySelectorAll('[data-oq]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); X.route('quotes'); X.openQuote(a.dataset.oq); }));
}

// ---------- automations ----------
export function automations() {
  X.header('Automations', '<span class="muted">Rules that do the follow-ups nobody has time for</span>');
  const runs = db.runs.slice().sort((a, b) => b.at.localeCompare(a.at));
  X.mb().innerHTML = `<div class="dash"><div class="autos">${sm.RULES.map((r) => { const on = sm.ruleOn(r), due = sm.dueFor(r); return `<div class="card auto ${on ? '' : 'off'}"><div class="r"><b>${esc(r.name)}</b><span class="sp"></span><label class="tgl"><input type="checkbox" data-tg="${r.id}" ${on ? 'checked' : ''} ${X.role().assign || money() ? '' : 'disabled'}><span></span></label></div>
    <div class="muted"><b style="font-weight:500;color:var(--ink2)">When</b> ${esc(r.when)}</div><div class="muted"><b style="font-weight:500;color:var(--ink2)">Then</b> ${esc(r.does)}</div>
    <div class="due">${due.length ? `${due.length} waiting now: ${due.slice(0, 3).map((d) => esc(d.text)).join('; ')}${due.length > 3 ? '…' : ''}` : 'Nothing waiting right now'}</div>
    <button class="btn sm" data-run="${r.id}" ${on && due.length ? '' : 'disabled'}>${ic('bolt')}Run now on ${due.length}</button></div>`; }).join('')}</div>
    <div class="card"><h3>Run log</h3>${runs.map((x) => `<div class="li"><span class="pill st-done"><i></i>Ran</span><b style="font-weight:500">${esc(sm.RULES.find((r) => r.id === x.rule)?.name || x.rule)}</b><span class="muted">${x.items.length} item${x.items.length === 1 ? '' : 's'} · ${esc(x.summary)}</span><span class="sp"></span><span class="muted">${ago(x.at)} by ${esc(person(x.by)?.name || 'the schedule')}</span></div>`).join('') || '<div class="li muted">No runs yet. In a client build these run every 15 minutes; here, press Run now.</div>'}</div></div>`;
  X.mb().querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => {
    const r = sm.RULES.find((x) => x.id === c.dataset.tg);
    if (rec('autos', r.id)) updateRec('autos', r.id, { on: c.checked }, X.me().id, `turned ${c.checked ? 'on' : 'off'} "${r.name}"`);
    else createRec('autos', r.id, { on: c.checked }, X.me().id, `turned ${c.checked ? 'on' : 'off'} "${r.name}"`);
  }));
  X.mb().querySelectorAll('[data-run]').forEach((b) => (b.onclick = () => runRule(sm.RULES.find((x) => x.id === b.dataset.run))));
}
function runRule(r) {
  const due = sm.dueFor(r); if (!due.length) return;
  let summary = '';
  if (r.id === 'AU-1') { summary = `${due.length} reminder text${due.length > 1 ? 's' : ''}`; logSync('Twilio', `${due.length} quote reminders texted`); }
  if (r.id === 'AU-2') { summary = `${due.length} reminder email${due.length > 1 ? 's' : ''} with a pay link`; logSync('Stripe', `${due.length} payment links created for overdue invoices (test mode)`); }
  if (r.id === 'AU-3') { summary = `${due.length} rating link${due.length > 1 ? 's' : ''} texted`; logSync('Twilio', `${due.length} review requests texted`); }
  if (r.id === 'AU-4') {
    const by = {};
    for (const d of due) { const c = IND.parts.find((x) => x[0] === d.id); (by[c[5]] ||= []).push({ sku: d.id, qty: Math.max(c[4] * 3 - (db.stock[d.id] ?? 0), 2) }); }
    Object.entries(by).forEach(([supplier, lines]) => createRec('pos', nextId('pos', 'PO-'), { supplier, lines, status: 'draft', createdAt: new Date().toISOString(), sentAt: null, receivedAt: null, auto: true, by: 'system' }, 'system', `drafted a purchase order to ${supplier} (automation)`));
    summary = `${Object.keys(by).length} purchase order${Object.keys(by).length > 1 ? 's' : ''} drafted`;
  }
  createRec('runs', nextId('runs', 'RN-'), { rule: r.id, at: new Date().toISOString(), items: due.map((d) => d.id), summary, by: X.me().id }, X.me().id, `ran "${r.name}" on ${due.length}`);
  toast(`${esc(r.name)}: ${esc(summary)}${r.id === 'AU-4' ? '' : ' (demo: nothing is actually sent)'}`);
}

// ---------- reviews ----------
export function reviewsPage() {
  X.header('Reviews', '<span class="muted">What clients said after each paid job</span>');
  const all = sm.reviews();
  const d90 = all.filter((r) => (Date.now() - new Date(r.at)) / DAY < 90);
  const per = sm.techList().map((t) => { const l = all.filter((r) => r.techId === t.id); return { t, n: l.length, avg: sm.ratingOf(l), low: l.filter((r) => r.stars <= 3).length }; }).filter((x) => x.n).sort((a, b) => b.avg - a.avg);
  const dist = [5, 4, 3, 2, 1].map((s) => [s, all.filter((r) => r.stars === s).length]);
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Average rating</span><b>${sm.ratingOf(all).toFixed(2)} ★</b><small>from ${all.length} reviews</small></div><div class="kpi"><span>Last 90 days</span><b>${sm.ratingOf(d90).toFixed(2)} ★</b><small>${d90.length} reviews</small></div><div class="kpi"><span>5-star share</span><b>${Math.round((dist[0][1] / Math.max(1, all.length)) * 100)}%</b><small>of all reviews</small></div><div class="kpi"><span>Need a call back</span><b>${all.filter((r) => r.stars <= 3 && (Date.now() - new Date(r.at)) / DAY < 30).length}</b><small class="dn">3 stars or less, 30 days</small></div></div>
  <div class="grid2"><div class="card"><h3>By ${IND.worker}</h3>${per.map((x) => `<div class="li">${avatar(x.t.name)}<span>${esc(x.t.name)}</span><span class="sp"></span><span class="muted">${x.n} reviews${x.low ? ` · ${x.low} low` : ''}</span><b style="width:60px;text-align:right;font-weight:600">${x.avg.toFixed(2)} ★</b></div>`).join('')}</div>
  <div class="card"><h3>Latest</h3>${all.slice(0, 14).map((r) => `<div class="li rv"><span class="stars">${'★'.repeat(r.stars)}<i>${'★'.repeat(5 - r.stars)}</i></span><div><span>${esc(r.text)}</span><div class="muted" style="font-size:11.5px">${esc(customer(r.customerId).name)} · ${esc(person(r.techId)?.name || '')} · ${ago(r.at)}${r.mine ? ' · <b>new, from the portal</b>' : ''}</div></div></div>`).join('')}</div></div></div>`;
}

// ---------- alerts ----------
export function alertCount() { return sm.alerts().filter((a) => money() || !a.money).length; }
export function openAlerts() {
  const list = sm.alerts().filter((a) => money() || !a.money);
  const IC = { late: 'clock', unassigned: 'users', request: 'doc', quote: 'doc', overdue: 'inv', stock: 'box', po: 'box', room: 'snow' };
  const o = openOverlay(`<div class="modal wide"><h2>Needs attention (${list.length})</h2>
    <div class="rk">${list.map((a, i) => `<button class="rkr al s${a.sev}" data-al="${i}">${ic(IC[a.kind])}<div><b>${esc(a.text)}</b><div class="muted">${esc(a.sub)}</div></div><span class="sp"></span>${ic('chev')}</button>`).join('') || '<div class="li muted">All clear.</div>'}</div>
    <p class="muted" style="font-size:11.5px;margin:0">Worked out live from the jobs, quotes, invoices and stock. In a client build these can also go out as a text or a Slack message.</p>
    <div class="acts"><button class="btn" id="cx">Close</button></div></div>`);
  o.querySelector('#cx').onclick = closeOverlay;
  o.querySelectorAll('[data-al]').forEach((b) => (b.onclick = () => {
    const a = list[+b.dataset.al]; closeOverlay();
    if (a.job) X.openJob(a.job); else if (a.quote) { X.route('quotes'); X.openQuote(a.quote); } else if (a.route) { X.route(a.route); }
  }));
}

// ---------- Ask Corva ----------
const AQ = { q: '', r: null };
export function askPage() {
  X.header('Ask Corva', '<span class="muted">Plain questions about the business, answered from the live data</span>');
  if (!AQ.r) { AQ.q = money() ? sm.EXAMPLES[0] : sm.EXAMPLES[1]; AQ.r = sm.ask(AQ.q); }
  const r = AQ.r;
  const blocked = r?.money && !money();
  X.mb().innerHTML = `<div class="dash"><div class="card askc"><div class="chips">${sm.EXAMPLES.map((e) => `<button class="chip ${AQ.q === e ? 'on' : ''}" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div>
    <p class="muted" style="font-size:11.5px;margin:0">Each answer is worked out from the live data on this device, with every step shown. It follows the same role rules as the rest of the system.</p></div>
    ${r ? `<div class="card"><h3>${esc(blocked ? `${X.role().label} accounts can't see money` : r.title)}<span class="sp"></span><span class="muted" style="font-weight:400">${r.ms.toFixed(1)} ms</span></h3>
      <ol class="steps2">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${blocked ? `<div class="li muted">Switch to the owner or finance in the bottom left to see this answer.</div>` : r.kind === 'table' ? `<div class="tscroll"><table class="qt flat"><thead><tr>${r.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${r.rows.map((row) => `<tr>${row.map((v, i) => `<td class="${i ? 'num' : ''}">${esc(String(v))}</td>`).join('')}</tr>`).join('') || `<tr><td class="muted" colspan="${r.cols.length}">Nothing matches.</td></tr>`}</tbody></table></div>${r.go ? `<div style="padding:10px 14px"><button class="btn sm" id="ago">Open ${esc(r.go)}</button></div>` : ''}` : `<div class="li muted">${esc(r.hint || '')}</div>`}</div>` : ''}</div>`;
  X.mb().querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => run(b.dataset.ex)));
  const go = X.mb().querySelector('#ago'); if (go) go.onclick = () => X.route(r.go);
}
function run(q) {
  AQ.q = q; AQ.r = sm.ask(q);
  trace('event', `Ask Corva: "${q.slice(0, 60)}" answered in ${AQ.r.ms.toFixed(1)} ms, ${AQ.r.steps.length} steps, no AI model`);
  askPage();
}
export const askApi = { run };
