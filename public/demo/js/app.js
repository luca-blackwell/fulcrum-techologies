import { db, load, reset, updateJob } from './data.js';
import { mountOffice, openJob, route, setRole, S } from './office.js';
import { mountField, fieldApi, setOnline, resolve, F } from './field.js';
import { mountPortal, portalApi } from './portal.js';
import { toast } from './ui.js';

load();
mountOffice(document.getElementById('office'));
mountField(document.getElementById('phone'));
mountPortal(document.getElementById('portalview'));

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
sizeHint(); addEventListener('resize', sizeHint);

document.getElementById('reset').onclick = () => { localStorage.removeItem('corva-outbox-v1-' + new Date(new Date().setHours(0,0,0,0)).toISOString().slice(0, 10)); reset(); };

const h = location.hash.slice(1);
if (['office', 'field', 'portal'].includes(h)) setView(h);
else if (matchMedia('(max-width: 980px)').matches) setView(matchMedia('(pointer:coarse)').matches ? 'field' : 'office');
if (h.startsWith('job=')) openJob(h.slice(4));

// ---------- the 60-second story ----------
const play = document.getElementById('play');
let running = false, cancel = false;
const sleep = (ms) => new Promise((r, j) => setTimeout(() => (cancel ? j(new Error('stop')) : r()), ms));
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
  if (j.status !== 'scheduled' || F.outbox.length || !F.online) { sessionStorage.setItem('corva-story', '1'); localStorage.removeItem('corva-outbox-v1-' + new Date(new Date().setHours(0,0,0,0)).toISOString().slice(0, 10)); reset(); return; }
  running = true; cancel = false;
  play.classList.add('running'); play.lastChild.textContent = 'Stop the story';
  try {
    show('office'); setRole('owner'); openJob(STORY_JOB);
    await sleep(500);
    coach('.drawer', '1 · Office', 'Corva runs its day here. Jake has booked Mike on an urgent AC repair at Lakeside Hotels.', 'left');
    await sleep(4200);
    show('field'); fieldApi.open(STORY_JOB); await sleep(400);
    coach('.phone', '2 · Field app', 'Mike arrives at the hotel and checks in. The app records his GPS position and the time.', 'left');
    await sleep(2600); fieldApi.checkIn(STORY_JOB); await sleep(1600);
    show('portal'); await sleep(200);
    coach('#plive .pj', '3 · Client portal', 'At the same moment, the hotel sees that the technician is on site. Nobody had to phone anyone.', 'above');
    await sleep(4200);
    show('field'); await sleep(200);
    coach('.phone', '4 · No signal', 'Mike goes down to the mechanical room and loses signal. The app keeps working and saves everything on the phone.', 'left');
    setOnline(false); await sleep(3400);
    fieldApi.tick(STORY_JOB); await sleep(700);
    fieldApi.photo(STORY_JOB); await sleep(700);
    fieldApi.sign(STORY_JOB); await sleep(800);
    el('#phone .pbody').scrollTop = 9999;
    const note = el('#nt'); if (note) { note.value = 'Replaced the fan capacitor.'; fieldApi.draft(STORY_JOB).note = note.value; }
    await sleep(900);
    fieldApi.complete(STORY_JOB); await sleep(1200);
    show('office'); await sleep(200);
    updateJob(STORY_JOB, { notes: 'Room 412 unit blowing warm air. Guest moved to room 415, unit there needs a check too.' }, 'u2', 'edited the notes');
    coach('.drawer', '5 · Meanwhile, in the office', 'Jake updates the same job. Mike can\'t see it yet because he has no signal. This is where most apps lose data.', 'left');
    await sleep(4600);
    show('field'); await sleep(200);
    coach('.phone', '6 · Signal is back', 'The phone syncs what it saved. Two people changed the notes, so it asks Mike which to keep instead of overwriting.', 'left');
    setOnline(true); await sleep(3800);
    if (F.conflict) { resolve('merge'); await sleep(2400); }
    show('office'); openJob(STORY_JOB); await sleep(400);
    coach('.drawer', '7 · Back in the office', 'The finished job arrives with the photo, the signature and both notes. The history shows the work was done offline.', 'left');
    await sleep(4400);
    el('.drawer [data-act="invoice"]')?.click(); await sleep(1400);
    show('portal'); portalApi.pay(STORY_JOB); await sleep(600);
    coach('#portalview .pay', '8 · The client pays', 'The hotel pays the invoice by card in the portal, using Stripe in test mode.', 'above');
    await sleep(3000); portalApi.submitPay(STORY_JOB); await sleep(2600);
    show('office'); route('integrations'); await sleep(300);
    coach('.card', '9 · Accounting', 'The payment and invoice sync to QuickBooks on their own. Nobody types anything twice.', 'above');
    await sleep(4000);
    route('audit'); await sleep(300);
    coach('#office .mbody', 'Your turn', 'Every step is in the audit log, with who did it and when. Now click around: it\'s your own copy. Try ⌘K, drag jobs on the Schedule, or switch roles in the bottom left.', 'right');
    await sleep(6500);
  } catch { /* stopped */ }
  endCoach(); running = false; cancel = false;
  play.classList.remove('running'); play.lastChild.textContent = 'Play the 60-second story';
}
const el = (s) => document.querySelector(s);

play.onclick = () => { if (running) { cancel = true; return; } story(); };
if (sessionStorage.getItem('corva-story')) { sessionStorage.removeItem('corva-story'); setTimeout(story, 600); }

window.__corva = { db, S, F };
