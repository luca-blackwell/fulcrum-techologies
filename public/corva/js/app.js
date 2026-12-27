import { db, load, reset, updateJob, IND, SEED_NOW, ownEvents, clearLocal, esc, CATALOG, rec } from './data.js';
import * as ops from './ops.js';
import { mountOffice, openJob, openPage, route, setRole, S } from './office.js';
import { waiting } from './ai/team.js';
import { helpApi } from './ai/field-help.js';
import { mountField, fieldApi, setOnline, resolve, F } from './field.js';
import { mountPortal, portalApi } from './portal.js';
import { mountHood, toggle as toggleHood } from './hood.js';
import { toast, ic, openOverlay, closeOverlay } from './ui.js';
import * as live from './live.js';
import { createGuide } from '/guide/guide.js';

const CFG = globalThis.CORVA;
load();
document.title = `${IND.company} · Live demo · Built by Fulcrum`;
document.querySelector('.field .cap').textContent = `Field app · ${db.staffById.get('t1').name.split(' ')[0]}, ${IND.worker}`;
document.querySelector('.portal .cap').textContent = `Client portal · ${db.custById.get('c1').contact.split(' ')[0]}${db.custById.get('c1').name !== db.custById.get('c1').contact ? ', ' + db.custById.get('c1').name : ''}`;
document.querySelector('.bbar span').textContent = `portal.${IND.company.split(' ')[0].toLowerCase()}.example · ${db.custById.get('c1').name}`;
mountOffice(document.getElementById('office'));
mountField(document.getElementById('phone'));
mountPortal(document.getElementById('portalview'));
mountHood();
if (CFG.phoneMode) document.body.classList.add('phonemode');
if (CFG.notice) setTimeout(() => toast(esc(CFG.notice)), 400);

// ---------- top bar controls ----------
const hoodB = document.getElementById('hoodb');
hoodB.insertAdjacentHTML('afterbegin', ic('code'));
hoodB.onclick = () => toggleHood();
if (localStorage.getItem('corva-hood') && !CFG.phoneMode && innerWidth > 980) toggleHood(true);
const qrB = document.getElementById('qr');
qrB.insertAdjacentHTML('afterbegin', ic('phone'));
qrB.onclick = openPhone;
// The phone button is only there when it will work: the server has to answer first.
const phoneHint = () => { const p = document.getElementById('hintphone'); if (p) p.hidden = qrB.hidden; sizeHint(); };
const offerPhone = async () => { qrB.hidden = !(live.status().state === 'live' || await live.available()); phoneHint(); };
addEventListener('online', offerPhone);
const phoneStatus = (st) => st.devices.phone ? '<i class="ok"></i>Your phone is connected. Anything you do there shows up here.' : st.state === 'live' ? '<i></i>Waiting for your phone…' : st.state === 'offline' && st.room ? '<i class="bad"></i>Reconnecting…' : '<i></i>Starting a live session…';
live.onStatus((st) => {
  qrB.classList.toggle('live', st.state === 'live' && st.devices.phone > 0);
  qrB.querySelector('span').textContent = st.room && st.devices.phone ? 'Phone connected' : 'On your phone';
  const q = document.getElementById('qstat');
  if (q) q.innerHTML = phoneStatus(st);
  if (st.phoneJoined && !CFG.phoneMode) { toast('Your phone joined. Try checking in on a job there.'); setTimeout(() => document.getElementById('qstat') && closeOverlay(), 1600); }
});

async function qrSvg(text) {
  const { default: qrcode } = await import('./vendor-qrcode.js');
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" width="196" height="196" shape-rendering="crispEdges" aria-label="QR code"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${d}" fill="#0b0b0c"/></svg>`;
}

async function openPhone() {
  const who = db.staffById.get('t1').name.split(' ')[0];
  const o = openOverlay(`<div class="modal qrm" role="dialog" aria-label="Open on your phone"><h2>Run the field app on your phone</h2>
    <p class="muted">Scan this with your phone's camera. You'll be ${who}, the ${IND.worker}. Check in with your real GPS, take a real photo, sign with your finger, and watch it land here. Turn on airplane mode halfway to see it work offline.</p>
    <div class="qrbox" id="qrbox"><div class="qrph"></div></div>
    <div class="qstat" id="qstat"><i></i>Starting a live session…</div>
    <p class="muted small" id="qurl"></p>
    <div class="acts"><button class="btn" id="qend" hidden>End session</button><span style="flex:1"></span><button class="btn" id="qcopy" disabled>Copy link</button><button class="btn pri" id="qdone">Done</button></div></div>`);
  o.querySelector('#qdone').onclick = closeOverlay;
  try {
    if (live.status().state === 'ended') live.leave();
    if (!live.room()) {
      const id = live.newRoomId();
      await live.join(id, { kind: 'desktop', init: { meta: { now: SEED_NOW }, events: ownEvents() }, timeout: 12000, tries: 4 });
      sessionStorage.setItem('corva-room', id);
    }
    if (!o.querySelector('#qrbox')) return; // closed while connecting; the button brings it back
    const url = `${location.origin}/corva/?room=${live.room()}`;
    o.querySelector('#qrbox').innerHTML = await qrSvg(url);
    o.querySelector('#qurl').innerHTML = `Or open <b>${esc(url.replace(/^https?:\/\//, ''))}</b> on your phone. The session is private to you and deleted after 24 hours.`;
    const cp = o.querySelector('#qcopy'); cp.disabled = false; cp.onclick = () => { navigator.clipboard?.writeText(url); toast('Link copied'); };
    const end = o.querySelector('#qend'); end.hidden = false;
    end.onclick = () => { live.leave({ end: true }); closeOverlay(); toast('Live session ended. Your phone has been disconnected.'); };
    o.querySelector('#qstat').innerHTML = phoneStatus(live.status());
  } catch {
    // It didn't work, so it goes away instead of leaving a dead window open.
    live.leave();
    qrB.hidden = true; phoneHint();
    if (o.querySelector('#qrbox')?.isConnected) closeOverlay();
    toast("Your phone can't connect right now. Everything else here works without it.");
  }
}

const stage = document.getElementById('stage');
const views = document.querySelector('.views');
function setView(v) {
  stage.dataset.view = v;
  views.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v !== 'all') history.replaceState(null, '', '#' + v); else history.replaceState(null, '', location.pathname);
}
views.onclick = (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); };

const hint = document.getElementById('hint');
const sizeHint = () => document.documentElement.style.setProperty('--hintH', hint.classList.contains('gone') || getComputedStyle(hint).display === 'none' ? '0px' : hint.offsetHeight + 'px');
if (localStorage.getItem('corva-hint') === 'x') hint.classList.add('gone');
document.getElementById('hintx').onclick = () => { hint.classList.add('gone'); localStorage.setItem('corva-hint', 'x'); sizeHint(); };
new ResizeObserver(sizeHint).observe(hint); sizeHint();

document.getElementById('reset').onclick = () => reset();
document.getElementById('hinttext').innerHTML = `One system running all of ${esc(IND.company)}, a fictional company: the office, the workshop, the field, sales and the clients, with AI that works inside its limits. It's your own private copy, so click and break anything. <span id="hintphone" hidden>Try the field app on your real phone. </span>Read <a href="/corva/how-its-built/">how it's built</a>.`;
offerPhone();

const h = location.hash.slice(1);
if (CFG.phoneMode) setView('field');
else if (['office', 'field', 'portal'].includes(h)) setView(h);
else if (matchMedia('(max-width: 980px)').matches) setView(matchMedia('(pointer:coarse)').matches ? 'field' : 'office');
if (h.startsWith('job=')) openJob(h.slice(4));
if (h === 'monitor') { setView('office'); route('climate'); }

// ---------- the 60-second story ----------
const play = document.getElementById('play');
let running = false, cancel = false, wake = () => {};
const sleep = (ms) => new Promise((ok, no) => {
  const end = () => (cancel ? no(new Error('stop')) : ok()), t = setTimeout(end, ms);
  wake = () => { clearTimeout(t); end(); };
});
const stopStory = () => { cancel = true; wake(); };
// The top bar works during the story too: its buttons stop it first.
document.querySelector('header.top').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (running && b && b !== play) { stopStory(); closeOverlay(); }
}, true);
const wide = () => matchMedia('(min-width: 1281px)').matches;
const STORY_JOB = 'J-20481';

let ringEl, coachEl;
function coach(sel, title, text, where = 'below') {
  const t = typeof sel === 'string' ? document.querySelector(sel) : sel;
  ringEl ||= Object.assign(document.createElement('div'), { className: 'ring' });
  coachEl ||= Object.assign(document.createElement('div'), { className: 'coach' });
  document.body.append(ringEl, coachEl);
  coachEl.innerHTML = `<b>${title}</b>${text}`;
  if (!t) { ringEl.style.display = 'none'; Object.assign(coachEl.style, { left: '50%', top: '40%', transform: 'translateX(-50%)' }); return; }
  const r = t.getBoundingClientRect();
  ringEl.style.display = 'block';
  Object.assign(ringEl.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
  const cw = 300;
  let left = Math.min(Math.max(10, r.left + r.width / 2 - cw / 2), innerWidth - cw - 10);
  let top = where === 'above' ? r.top - 14 : r.bottom + 14;
  Object.assign(coachEl.style, { left: left + 'px', top: top + 'px', transform: where === 'above' ? 'translateY(-100%)' : 'none' });
  if (where === 'left') Object.assign(coachEl.style, { left: Math.max(10, r.left - cw - 16) + 'px', top: r.top + 20 + 'px', transform: 'none' });
  if (where === 'right') Object.assign(coachEl.style, { left: Math.min(innerWidth - cw - 10, r.right + 16) + 'px', top: r.top + 20 + 'px', transform: 'none' });
}
function endCoach() { ringEl?.remove(); coachEl?.remove(); }
const show = (v) => { if (!wide()) setView(v); else if (stage.dataset.view !== 'all') setView('all'); };

async function story() {
  const j = db.byId.get(STORY_JOB);
  if (j.status !== 'scheduled' || j.enRoute || F.outbox.length || !F.online) { sessionStorage.setItem('corva-story', '1'); reset(); return; }
  const T = IND.story, tech = db.staffById.get('t1').name.split(' ')[0], disp = db.staffById.get('u2').name.split(' ')[0], co = IND.company.split(' ')[0];
  running = true; cancel = false;
  document.body.classList.add('storying'); play.classList.add('running'); play.lastChild.textContent = 'Stop the story';
  try {
    show('portal'); setRole('owner'); portalApi.ask(); await sleep(500);
    coach('#askf', '1 · A request comes in', `${T.Client} needs more work done and asks for it in the portal, instead of an email that gets lost.`, 'left');
    await sleep(3600);
    const qid = portalApi.request(); await sleep(500);
    show('office'); route('quotes'); ops.openQuote(qid); await sleep(500);
    coach('.modal.wide', '2 · A quote in two minutes', `${disp} opens the request. The quote is already filled in from the price list, with the labor and parts the job needs.`, 'right');
    await sleep(4400);
    el('#qf')?.requestSubmit(); await sleep(900);
    show('portal'); portalApi.sign(qid); await sleep(600); portalApi.autoSign();
    coach('#signf', '3 · Signed on the spot', `${T.Client} reads the quote and signs it. Accepting turns it straight into a booked job, so nobody types it in again.`, 'left');
    await sleep(3800); portalApi.accept(qid); await sleep(1400);
    show('office'); openJob(STORY_JOB);
    await sleep(500);
    coach('.drawer', '4 · Office', `${co} runs its day here. ${disp} has booked ${tech} on ${T.booking} for ${esc(db.custById.get('c1').name)}.`, 'left');
    await sleep(4200);
    show('field'); fieldApi.open(STORY_JOB); await sleep(400);
    coach('.phone', '5 · Field app', `${tech} taps On my way, which texts ${T.client} an arrival time. Then he ${T.arrive} and checks in. The app records his GPS position and the time.`, 'left');
    await sleep(2200); fieldApi.onMyWay(STORY_JOB); await sleep(1600); fieldApi.checkIn(STORY_JOB); await sleep(1400);
    show('portal'); await sleep(200);
    coach('#plive .pj', '6 · Client portal', `${T.Client} got a text when ${tech} set off, and can see he's on site now. Nobody had to phone anyone.`, 'above');
    await sleep(4200);
    show('field'); await sleep(200);
    coach('.phone', '7 · No signal', `${tech} ${T.lowSignal}. The app keeps working and saves everything on the phone.`, 'left');
    setOnline(false); await sleep(3400);
    fieldApi.tick(STORY_JOB); await sleep(700);
    await fieldApi.photo(STORY_JOB); await sleep(700);
    fieldApi.sign(STORY_JOB); await sleep(800);
    el('#phone .pbody').scrollTop = 9999;
    const note = el('#nt'); if (note) { note.value = T.techNote; fieldApi.draft(STORY_JOB).note = note.value; }
    await sleep(900);
    fieldApi.complete(STORY_JOB); await sleep(1200);
    show('office'); await sleep(200);
    updateJob(STORY_JOB, { notes: T.officeNote }, 'u2', 'edited the notes');
    coach('.drawer', '8 · Meanwhile, in the office', `${disp} updates the same job. ${tech} can't see it yet because he has no signal. This is where most apps lose data.`, 'left');
    await sleep(4600);
    show('field'); await sleep(200);
    coach('.phone', '9 · Signal is back', `The phone syncs what it saved. Two people changed the notes, so it asks ${tech} which to keep instead of overwriting.`, 'left');
    setOnline(true); await sleep(3800);
    if (F.conflict) { resolve('merge'); await sleep(2400); }
    show('office'); openJob(STORY_JOB); await sleep(400);
    coach('.drawer', '10 · Back in the office', 'The finished job arrives with the photo, the signature and both notes. The history shows the work was done offline.', 'left');
    await sleep(4400);
    el('.drawer [data-act="invoice"]')?.click(); await sleep(1400);
    show('portal'); portalApi.pay(STORY_JOB); await sleep(600);
    coach('#portalview .pay', '11 · The client pays', `${T.Client} pays the invoice by card in the portal, using Stripe in test mode.`, 'above');
    await sleep(3000); portalApi.submitPay(STORY_JOB); await sleep(2600);
    show('office'); route('integrations'); await sleep(300);
    coach('.card', '12 · Accounting', 'The payment and invoice sync to QuickBooks on their own. Nobody types anything twice.', 'above');
    await sleep(4000);
    const used = CATALOG.find((p) => (db.stock[p.sku] ?? 0) <= p.reorder);
    show('office'); openJob(STORY_JOB); await sleep(400);
    { const b = el('.drawer .db'), c = el('.drawer .cost'); if (b && c) b.scrollTop += c.getBoundingClientRect().top - b.getBoundingClientRect().top - 90; } await sleep(300);
    coach('.drawer .cost', '13 · What the job really made', `Labor comes from ${tech}'s check-in to finish, and parts from what he logged on the phone. The owner sees the real margin on every job, not a guess.`, 'left');
    await sleep(4800);
    route('stock'); await sleep(400);
    coach('#office .mbody .po', '14 · Stock reorders itself', used ? `${tech} used the last spare ${used.name.toLowerCase()}, so a purchase order to ${used.supplier} was drafted. Finance approves it with one click.` : 'Parts come off stock as the field app logs them, and low items get a purchase order drafted automatically.', 'left');
    await sleep(4800);
    route('audit'); await sleep(300);
    coach('#office .mbody', 'Your turn', 'Every step is in the audit log, with who did it and when. Now try it yourself: ' + (qrB.hidden ? '' : 'open the field app on your real phone, ') + 'turn on Under the hood, or listen to the AI receptionist.', 'right');
    await sleep(6500);
  } catch { /* stopped */ }
  endCoach(); running = false; cancel = false;
  document.body.classList.remove('storying'); play.classList.remove('running'); play.lastChild.textContent = 'Show me around';
}
const el = (s) => document.querySelector(s);

// ---------- the guide ----------
// What happens on screen while the guide talks. Her words are in
// guide/script.json, the box itself in /guide/guide.js. The longer story above
// stays available as "Full story".
const clean = () => { const j = db.byId.get(STORY_JOB); return waiting().length > 0 && !rec('shop', 'SH-1') && !db.calls.some((c) => c.night) && j.status === 'scheduled' && !j.enRoute && !F.outbox.length && F.online; };
const company = () => setView(wide() ? 'all' : 'office');
// Opens an office page, waits until it is loaded and gives back its controls.
const open = async (r) => { closeOverlay(); portalApi.chat.close(); setView('office'); if (S.role !== 'owner') setRole('owner'); if (S.route !== r) route(r); const m = await openPage(r); await new Promise((ok) => setTimeout(ok, 60)); return m; };
const inOffice = (sel) => el(`#office ${sel}`) || el('#office .mbody');
// On a phone the cards are stacked, so bring the one she talks about into view.
const near = (sel) => { if (!wide()) toTop(`#office ${sel}`); };
const wait = async (sel, ms = 3000) => { for (let t = 0; !el(sel) && t < ms; t += 60) await new Promise((r) => setTimeout(r, 60)); return el(sel); };
const toTop = (sel) => { const m = el('#office .mbody'), t = el(sel); if (m && t) m.scrollTop += t.getBoundingClientRect().top - m.getBoundingClientRect().top - 14; };
const story14 = async (sleep) => { // Mike's visit without signal, start to finish
  fieldApi.onMyWay(STORY_JOB); await sleep(500); fieldApi.checkIn(STORY_JOB); await sleep(900);
  setOnline(false); await sleep(500); fieldApi.tick(STORY_JOB); await sleep(350); await fieldApi.photo(STORY_JOB); await sleep(400); fieldApi.sign(STORY_JOB);
  const pb = el('#phone .pbody'); if (pb) pb.scrollTop = 9999;
  const note = el('#nt'); if (note) { note.value = IND.story.techNote; fieldApi.draft(STORY_JOB).note = note.value; }
  await sleep(350); fieldApi.complete(STORY_JOB); await sleep(700); setOnline(true); await syncedJob(); if (F.conflict) resolve('merge');
};
let night;
const stageFor = {
  what: [
    { enter() { closeOverlay(); company(); setRole('owner'); route('dash'); } },
    { async enter() { (await open('shop')).shopApi.play(true); }, point: () => inOffice('.floor') },
    { async enter() { await open('ai'); await wait('#office .agents'); }, point: () => inOffice('.agents') },
  ],
  problem: [
    { async enter({ first }) { night = (await open('desk')).deskApi; if (first) night.reset(); night.tab('night'); await wait('#n-play'); toTop('#office .nightgrid'); }, point: () => inOffice('.callbox') },
    { async enter() { night = (await open('desk')).deskApi; await wait('#n-play'); toTop('#office .nightgrid'); }, point: () => inOffice('#n-play') },
    { async enter() { closeOverlay(); setView('office'); route('jobs'); }, point: () => el('#office .mbody') },
  ],
  does: [
    { async enter({ first }) { night = (await open('desk')).deskApi; night.tab('night'); await wait('#n-play'); if (first) night.start({ muted: true }); toTop('#office .nightgrid'); }, point: () => inOffice('.callbox') },
    { async enter() { night = (await open('desk')).deskApi; night.tab('night'); await wait('#n-play'); if (!el('#n-skip')?.hidden) night.skip(); toTop('#office .nightgrid'); near('#n-side'); }, point: () => inOffice('#n-side') },
    { async enter({ first, sleep }) { closeOverlay(); setView('portal'); portalApi.photo(false); if (first) portalApi.chat.fresh('visitor'); const c = await portalApi.chat.open('visitor'); await sleep(200); if (first) c?.play('have'); }, point: () => portalApi.chat.el() },
    { async enter({ first, sleep }) { portalApi.chat.close(); setView('portal'); portalApi.ask(); await sleep(200); await portalApi.photo(true); await wait('.ph-pick,.ph-res'); if (first) { await sleep(300); el('.ph-pick [data-k]')?.click(); } await sleep(200); el('#phbox')?.scrollIntoView({ block: 'center' }); }, point: () => el('.ph-res') || el('#phbox') },
    { async enter({ first }) { portalApi.chat.close(); portalApi.photo(false); const m = (await open('map')).mapApi; await wait('#om-clock', 6000); if (first) m.show('crash'); }, point: () => inOffice('#om-right') },
    { async enter({ first }) { const m = (await open('map')).mapApi; await wait('#om-clock', 6000); if (first) m.show('urgent'); }, point: () => inOffice('#om-right') },
    { async enter({ first }) { const s = (await open('shop')).shopApi; if (first) s.reset(); s.play(true); toTop('.floor'); }, point: () => inOffice('.floor') },
    { async enter({ first }) { const s = (await open('shop')).shopApi; s.play(false); if (first) { s.at(200); s.tell('The press brake is down for 3 hours'); } await wait('#office .pl3', 800); el('#office .mbody').scrollTop = 0; }, point: () => inOffice('.pl3') },
    { async enter({ first }) { const b = (await open('buy')).buyApi; if (first) b.fresh(); await wait('#office .nlanes'); }, point: () => inOffice('.nlanes') },
    { async enter({ first }) { const l = (await open('leads')).leadsApi; if (first) l.ask('Hotels with more than 50 people'); await wait('#office .ldr'); near('.funnel'); }, point: () => inOffice('.funnel'), async during({ first }) { if (first) (await openPage('leads')).leadsApi.look(); } },
    { async enter() { const o = (await open('outreach')).outreachApi; o.tab('mail'); await wait('#m-check .mcheck'); near('.mform'); }, point: () => inOffice('.mform') },
    { async enter() { const c = (await open('content')).contentApi; c.tab('film'); await wait('#f-cv'); c.quiet(); }, point: () => inOffice('.fbox') },
  ],
  decide: [
    { async enter() { await open('ai'); await wait('#office .agents'); el('#office .mbody').scrollTop = 0; }, point: () => inOffice('#aiq') },
    { async enter({ sleep }) { await open('ai'); await wait('#office .agents'); el('#office .mbody').scrollTop = 0; left = waiting().length; await sleep(50); }, point: () => el('#aiq [data-ok]') || inOffice('#aiq'),
      wait: { done: () => waiting().length < left || !left, press: () => el('#aiq [data-ok]')?.click() } },
  ],
  result: [
    { async enter({ sleep }) { await open('ai'); await sleep(200); const r = [...document.querySelectorAll('#office .li.act')].find((x) => /Approved/.test(x.textContent)); if (r && !r.nextElementSibling?.classList.contains('trace-d')) r.click(); await sleep(60); el('#office .trace-d')?.scrollIntoView({ block: 'center' }); }, point: () => el('#office .trace-d') || inOffice('.agents') },
    { async enter({ sleep }) { closeOverlay(); setView('field'); fieldApi.open(STORY_JOB); helpApi.quiet('There is ice all over the coil. What now?'); fieldApi.redraw(); await sleep(200); }, point: () => el('.hsheet') || el('.phone') },
    { async enter({ sleep }) { closeOverlay(); helpApi.close(); setView('field'); fieldApi.open(STORY_JOB); await sleep(200); }, point: () => el('.phone'), async during({ first, sleep }) { if (first) await story14(sleep); } },
    { async enter() { await open('bills'); await wait('#office .paper'); near('.paper'); }, point: () => inOffice('.paper') },
    { async enter() { await open('chase'); await wait('#office .dayl'); toTop('#office .split'); near('.dayl'); }, point: () => el('#office .bubble') || inOffice('.split') },
    { async enter() { closeOverlay(); setView('office'); route('customers'); }, point: () => inOffice('#ccast') },
    { async enter() { closeOverlay(); setView('office'); route('assets'); near('#fcast'); }, point: () => inOffice('#fcast') },
    { async enter() { closeOverlay(); setView('office'); route('dash'); }, point: () => inOffice('.brief') },
  ],
  yours: [{ enter() { portalApi.photo(false); portalApi.calm(); company(); } }, { enter: company }],
};
let left = 0;
// The phone sends its saved changes one by one. Resolves when it's done.
async function syncedJob() { for (let i = 0; i < 80 && (F.outbox.length || F.syncing) && !F.conflict; i++) await new Promise((r) => setTimeout(r, 100)); }

const guide = createGuide({
  id: 'corva',
  base: '/corva/guide/',
  kicker: 'Live demo · Built by Fulcrum',
  sentence: `<b>${esc(IND.company)}</b> is a made-up company with ${parseInt(IND.size, 10)} people. One system runs all of it, with AI that answers, sells, plans and checks.`,
  length: 'Two and a half minutes, with sound and subtitles',
  stage: stageFor,
  built: '/corva/how-its-built/',
  uncounted: CFG.phoneMode,
  more: [{ key: 'full', label: 'Full story' }, { href: '/corva/how-its-built/', label: "How it's built" }],
  // The newest change in the visitor's own copy, as it is stored.
  live: () => { const e = ownEvents().at(-1); return e ? `// latest change in your copy\n${JSON.stringify(e, (k, v) => (typeof v === 'string' && v.length > 60 ? `${v.slice(0, 40)}…` : v))}` : ''; },
  prepare: async () => {
    if (running) { stopStory(); while (running) await new Promise((r) => setTimeout(r, 50)); }
    if (clean()) return true;
    sessionStorage.setItem('corva-guide', '1'); reset(); return false;
  },
  onStart: () => toggleHood(false),
  onEnd: (how) => {
    if (how === 'full') { sessionStorage.setItem('corva-story', '1'); reset(); return; }
    closeOverlay(); company();
  },
});

play.onclick = () => { if (running) { stopStory(); return; } guide.start(); };
if (sessionStorage.getItem('corva-story')) { sessionStorage.removeItem('corva-story'); setTimeout(story, 600); }
else if (sessionStorage.getItem('corva-guide')) { sessionStorage.removeItem('corva-guide'); setTimeout(() => guide.start({ fromTap: false }), 400); }
else if (!CFG.phoneMode && !live.room() && !h.startsWith('job=') && h !== 'monitor') setTimeout(() => guide.welcome(), 400);
if (CFG.phoneMode) document.body.classList.add('noguide');

window.__corva = { db, S, F, fieldApi, updateJob, live };
