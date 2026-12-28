import { db, TODAY, DAY, IND, CATALOG, defaultParts, STATUS_LABEL, updateJob, on, fmtTime, esc, customer, site, sameDay, person } from './data.js';
import { safeImg } from './guard.js';
import { ic, toast } from './ui.js';
import { spot } from './biz.js';
import { trace } from './trace.js';
import * as live from './live.js';
import { createRec, nextId } from './data.js';
import { helpBtn, helpSheet, wireHelp } from './ai/field-help.js';
import { driveMin, assetsAt, assetState, FINDINGS } from './smart.js';

const TECH = 't1';
const ME = () => person(TECH).name.split(' ')[0];
const PHONE = !!globalThis.CORVA?.phoneMode;
const OB_KEY = 'corva-outbox-v2-' + (live.room() || TODAY.toISOString().slice(0, 10));
export const F = { online: true, screen: 'home', outbox: [], snapshot: null, offlineSince: null, missed: 0, syncing: false, draft: {}, auto: false, locating: false };
let el, pendingDraw = false;
document.addEventListener('focusout', () => { if (pendingDraw) { pendingDraw = false; setTimeout(draw, 0); } });

const CHECKS = IND.checks;

try { F.outbox = JSON.parse(localStorage.getItem(OB_KEY) || '[]'); } catch { F.outbox = []; }
const saveOutbox = () => localStorage.setItem(OB_KEY, JSON.stringify(F.outbox));

export function mountField(node) {
  el = node;
  if (F.outbox.length) { F.online = false; F.offlineSince = F.outbox[0].t; F.snapshot = snap(); }
  draw();
  on((e) => {
    if (!F.online) { if (e.jobId && e.actor !== TECH && e.type !== 'sync.log') F.missed++; draw(); return; }
    if (e.actor !== TECH && ((e.type === 'job.create' && e.job.techId === TECH) || (e.type === 'job.update' && e.patch.techId === TECH))) notify('New job assigned', `${esc(db.byId.get(e.jobId).title)} · ${esc(customer(db.byId.get(e.jobId).customerId).name)}`, e.jobId);
    else if (e.actor !== TECH && e.type === 'job.update' && db.byId.get(e.jobId)?.techId === TECH && e.patch.notes !== undefined) notify('Notes updated by the office', esc(db.byId.get(e.jobId).title), e.jobId);
    draw();
  });
  setInterval(() => { const c = el.querySelector('.clock'); if (c) c.textContent = clock(); }, 20000);
  // On a real phone in a live session, the real network decides: losing the
  // connection puts the app in offline mode, and getting it back syncs.
  if (PHONE) live.onStatus((st) => {
    if (st.state === 'offline' && F.online) { F.auto = true; setOnline(false); }
    else if (st.state === 'live' && !F.online && F.auto) { F.auto = false; setOnline(true); }
    else if (st.state === 'ended') draw();
  });
}

const clock = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const snap = () => JSON.parse(JSON.stringify(db.jobs.filter((j) => j.techId === TECH)));

// What the phone shows: the server copy when online, or the snapshot taken when
// signal dropped, with the phone's own unsynced changes laid on top.
function myJobs() {
  const base = F.online ? db.jobs.filter((j) => j.techId === TECH) : F.snapshot;
  return base.map((j) => {
    const mine = F.outbox.filter((o) => o.jobId === j.id);
    return mine.length ? Object.assign({}, j, ...mine.map((o) => o.patch), { pending: mine.length }) : j;
  });
}
const job = (id) => myJobs().find((j) => j.id === id);

let lastScreen = null;
function draw() {
  const a = document.activeElement;
  if (a && el.contains(a) && a.tagName === 'TEXTAREA' && lastScreen === F.screen && !F.conflict) { pendingDraw = true; return; }
  const keep = lastScreen === F.screen ? el.querySelector('.pbody')?.scrollTop || 0 : 0;
  lastScreen = F.screen;
  const list = myJobs().filter((j) => (sameDay(j.start, TODAY) || (new Date(j.start) > TODAY && new Date(j.start) - TODAY < 3 * DAY)) && j.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start));
  const net = F.online ? `${ic('wifi')}<span>${PHONE ? 'Live' : '5G'}</span>` : `${ic('off')}<span>No signal</span>`;
  let body;
  if (F.screen === 'home') body = home(list);
  else body = detail(job(F.screen));
  const ended = PHONE && live.status().state === 'ended' ? `<div class="sheet" role="dialog"><h3>This session has ended</h3><p class="muted">The demo on the other screen was reset. Scan the new code to join again.</p><a class="mbtn" href="/corva/">Open the full demo</a></div>` : '';
  el.innerHTML = `${PHONE ? '' : `<div class="sbar"><span class="clock">${clock()}</span><span class="net">${net}</span></div>`}${body}${F.conflict ? conflictSheet() : helpSheet()}${ended}`;
  el.querySelector('.pbody').scrollTop = keep;
  wire();
}

function banner() {
  if (F.syncing) return `<div class="offbar sync">${ic('bolt')}Syncing ${F.outbox.length} change${F.outbox.length === 1 ? '' : 's'}…</div>`;
  if (!F.online) return `<div class="offbar off">${ic('off')}<div>No signal. Keep working, everything is saved on the phone.${F.outbox.length ? `<div class="outbox">${F.outbox.map((o) => `⏳ ${o.jobId} · ${esc(o.label)}`).join('<br>')}</div>` : ''}</div></div>`;
  if (F.justSynced) return `<div class="offbar ok">${ic('check')}All changes synced${F.justSynced > 1 ? ` (${F.justSynced})` : ''}</div>`;
  return '';
}

function home(list) {
  const todayList = list.filter((j) => sameDay(j.start, TODAY));
  const left = todayList.filter((j) => ['scheduled', 'in_progress', 'new'].includes(j.status)).length;
  return `<div class="ph">${PHONE ? `<div class="livebar"><span class="dot ${F.online ? '' : 'off'}"></span>${F.online ? 'Live with your other screen' : 'Offline, saving on this phone'}<span class="sp"></span>${esc(person(TECH).name)}</div>` : ''}<h2>Today</h2><p>${TODAY.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })} · ${left} job${left === 1 ? '' : 's'} left</p></div>
  <div class="pbody">
    <div class="toggle"><span><b style="font-weight:600">Simulate no signal</b><br><span class="muted" style="font-size:11.5px">${PHONE ? 'Or turn on airplane mode for real' : 'Like a basement or an elevator shaft'}</span></span><button class="sw ${F.online ? '' : 'on'}" id="net" aria-label="Toggle signal" role="switch" aria-checked="${!F.online}"></button></div>
    ${banner()}
    ${helpBtn()}
    ${list.map((j) => `<button class="mcard" data-j="${j.id}"><div class="r"><b>${sameDay(j.start, TODAY) ? fmtTime(j.start) : new Date(j.start).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + fmtTime(j.start)}</b><span class="sp"></span><span class="pill st-${j.status}"><i></i>${STATUS_LABEL[j.status]}</span></div><h4>${esc(j.title)}</h4><p>${esc(customer(j.customerId).name)} · ${esc(site(j).address)}</p>${j.pending ? `<p style="color:#8a5800">⏳ ${j.pending} change${j.pending > 1 ? 's' : ''} waiting for signal</p>` : ''}</button>`).join('') || '<div class="mcard"><p>No jobs today.</p></div>'}
  </div>`;
}

function detail(j) {
  if (!j) { F.screen = 'home'; return home(myJobs()); }
  const checks = j.checklist || (CHECKS[j.title] || CHECKS.default).map((t) => ({ t, done: false }));
  const d = F.draft[j.id] || (F.draft[j.id] = { checks, photos: [...j.photos], note: '', parts: (j.need || defaultParts(j.svc || j.title)).map((p) => ({ ...p })) });
  const started = j.status === 'in_progress';
  const finished = ['done', 'invoiced', 'paid'].includes(j.status);
  const ready = d.checks.every((c) => c.done) && d.photos.length && d.sig;
  return `<div class="ph"><button class="back" id="bk">${ic('back')}Today</button><h2 style="font-size:19px">${esc(j.title)}</h2><p>${esc(customer(j.customerId).name)} · ${esc(site(j).name)}</p></div>
  <div class="pbody">
    ${banner()}
    <div class="mcard"><div class="r"><span class="pill st-${j.status}"><i></i>${STATUS_LABEL[j.status]}</span><span class="sp"></span><b>${fmtTime(j.start)}</b></div><p>${ic('pin')} ${esc(site(j).address)}</p>${j.notes ? `<p style="color:var(--ink2)">${esc(j.notes)}</p>` : ''}</div>
    ${helpBtn()}
    ${equip(j)}
    ${j.status === 'scheduled' && !j.enRoute ? `<button class="mbtn sec" id="omw">${ic('car')} On my way</button><p class="muted" style="font-size:11.5px;text-align:center;margin-top:-4px">Texts ${esc(customer(j.customerId).contact.split(' ')[0])} your arrival time</p>` : ''}
    ${j.status === 'scheduled' && j.enRoute ? `<div class="mcard"><p>${ic('car')} On the way since ${fmtTime(j.enRoute.t)} · arriving around ${fmtTime(j.enRoute.eta)}</p></div>` : ''}
    ${j.status === 'scheduled' ? `<button class="mbtn" id="ci" ${F.locating ? 'disabled' : ''}>${ic('pin')} ${F.locating ? 'Getting your location…' : 'Check in on site'}</button><p class="muted" style="font-size:11.5px;text-align:center">${PHONE ? "Uses this phone's real GPS. Only your other screen sees it, and the session is deleted after 24 hours." : 'Records your GPS position and arrival time'}</p>` : ''}
    ${j.checkin ? `<div class="mcard"><p>${ic('check')} Checked in at ${fmtTime(j.checkin.t)} · GPS ${j.checkin.lat.toFixed(4)}, ${j.checkin.lng.toFixed(4)} (±${j.checkin.acc} m)</p></div>` : ''}
    ${started ? `
      <div class="mcard"><h4>Checklist</h4>${d.checks.map((c, i) => `<label class="chk"><input type="checkbox" data-c="${i}" ${c.done ? 'checked' : ''}>${esc(c.t)}</label>`).join('')}</div>
      <div class="mcard"><h4>Parts used</h4>${d.parts.map((p, i) => { const c = CATALOG.find((x) => x.sku === p.sku); return `<div class="prt"><span>${esc(c.name)}<small>${db.stock[p.sku] ?? 0} in stock</small></span><button class="step" data-pm="${i}" aria-label="One less">−</button><b>${p.qty}</b><button class="step" data-pp="${i}" aria-label="One more">+</button></div>`; }).join('') || '<p>None yet.</p>'}
        <select class="addp" id="addp"><option value="">+ Add a part from the van</option>${CATALOG.filter((c) => !d.parts.some((p) => p.sku === c.sku)).map((c) => `<option value="${c.sku}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="mcard"><div class="r"><h4>Photos</h4><span class="sp"></span><button class="btn sm" id="ph">${ic('cam')}Take photo</button><input type="file" accept="image/*" capture="environment" id="file" hidden></div>${d.photos.length ? `<div class="photos">${d.photos.map((p) => `<img src="${safeImg(p)}" alt="Site photo">`).join('')}</div>` : '<p>At least one photo is needed.</p>'}</div>
      <div class="mcard"><h4>Note for the office</h4><textarea class="note" id="nt" rows="2" placeholder="Anything the office should know…">${esc(d.note)}</textarea></div>
      <div class="mcard"><div class="r"><h4>Customer signature</h4><span class="sp"></span><button class="btn sm" id="clr">Clear</button></div><canvas class="pad" id="pad" width="560" height="240"></canvas></div>
      <button class="mbtn" id="done" ${ready ? '' : 'disabled'}>Complete job</button>
      ${ready ? '' : '<p class="muted" style="font-size:11.5px;text-align:center">Tick every step, add a photo and get a signature to finish</p>'}` : ''}
    ${finished ? `<div class="mcard"><h4>${ic('check')} Job completed</h4>${j.photos.length ? `<div class="photos">${j.photos.map((p) => `<img src="${safeImg(p)}" alt="">`).join('')}</div>` : ''}${j.signature ? `<img src="${safeImg(j.signature)}" alt="Signature" style="max-height:50px">` : ''}</div>` : ''}
  </div>`;
}

// The units at this site, with their history, and a way to log a problem the
// office should quote for.
function equip(j) {
  const list = assetsAt(site(j)); if (!list.length) return '';
  return `<div class="mcard"><h4>Equipment here</h4>${list.map((a) => { const s = assetState(a); return `<div class="eq"><div class="r"><b>${esc(a.type)}</b><span class="sp"></span><span class="muted">${esc(a.make)} · ${a.installed}</span></div><p>${s.done.length} visit${s.done.length === 1 ? '' : 's'}${s.last ? `, last ${new Date(s.last.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} by ${esc(person(s.last.techId)?.name.split(' ')[0] || '')}` : ''}${s.finding ? ` · <b style="color:#b42318">finding logged</b>` : ''}</p></div>`; }).join('')}
    ${F.online ? `<div class="fnd"><select id="fa">${list.map((a) => `<option value="${a.id}">${esc(a.type)}</option>`).join('')}</select><select id="fw">${FINDINGS.map((f) => `<option>${esc(f)}</option>`).join('')}</select><button class="btn sm" id="flog">Log a finding</button></div><p style="font-size:11.5px">The office gets a quote request for it, linked to the unit.</p>` : '<p style="font-size:11.5px">Findings can be logged when the phone is back online.</p>'}</div>`;
}
function logFinding(j) {
  const a = assetsAt(site(j)).find((x) => x.id === el.querySelector('#fa').value), what = el.querySelector('#fw').value;
  if (!a) return;
  const svc = (IND.services.find((s) => a.svcs.includes(s.name)) || IND.services[0]).name;
  createRec('quotes', nextId('quotes', 'Q-'), { customerId: j.customerId, siteId: j.siteId, title: `${a.type}: ${what.split(',')[0].toLowerCase()}`, svc, status: 'requested', lines: [], total: 0, request: `${what} (found by ${person(TECH).name} on ${j.id})`, createdAt: new Date().toISOString(), sentAt: null, acceptedAt: null, signature: null, signedBy: null, jobId: null, assetId: a.id, fromJob: j.id }, TECH, `logged a finding on the ${a.type.toLowerCase()}`);
  toast('Finding sent to the office as a quote request');
}

function wire() {
  const $ = (s) => el.querySelector(s);
  if (!F.conflict) wireHelp(el, draw);
  $('#net') && ($('#net').onclick = () => setOnline(!F.online));
  el.querySelectorAll('[data-j]').forEach((b) => (b.onclick = () => { F.screen = b.dataset.j; draw(); }));
  $('#bk') && ($('#bk').onclick = () => { F.screen = 'home'; draw(); });
  const j = F.screen !== 'home' && job(F.screen);
  if (!j) return;
  const d = F.draft[j.id];
  $('#ci') && ($('#ci').onclick = () => checkIn(j));
  $('#omw') && ($('#omw').onclick = () => onMyWay(j));
  $('#flog') && ($('#flog').onclick = () => logFinding(j));
  el.querySelectorAll('[data-c]').forEach((c) => (c.onchange = () => { d.checks[+c.dataset.c].done = c.checked; draw(); }));
  $('#nt') && ($('#nt').oninput = (e) => { d.note = e.target.value; });
  el.querySelectorAll('[data-pm]').forEach((b) => (b.onclick = () => { const p = d.parts[+b.dataset.pm]; p.qty = Math.max(0, p.qty - 1); if (!p.qty) d.parts.splice(+b.dataset.pm, 1); draw(); }));
  el.querySelectorAll('[data-pp]').forEach((b) => (b.onclick = () => { d.parts[+b.dataset.pp].qty++; draw(); }));
  $('#addp') && ($('#addp').onchange = (e) => { if (e.target.value) { d.parts.push({ sku: e.target.value, qty: 1 }); draw(); } });
  if ($('#ph')) {
    const coarse = matchMedia('(pointer:coarse)').matches;
    $('#ph').onclick = () => (coarse ? $('#file').click() : takeSample(j));
    $('#file').onchange = (e) => { const f = e.target.files[0]; if (f) shrink(f).then((p) => addPhoto(j, p)); };
  }
  if ($('#pad')) pad($('#pad'), d);
  $('#done') && ($('#done').onclick = () => complete(j));
}

// ---------- actions ----------
function submit(jobId, patch, label) {
  if (F.online) { updateJob(jobId, patch, TECH, label); return; }
  F.outbox.push({ jobId, patch, label, t: new Date().toISOString() });
  saveOutbox();
  trace('outbox', `No signal: "${label}" on ${jobId} saved on the phone. ${F.outbox.length} change${F.outbox.length === 1 ? '' : 's'} waiting.`);
  draw();
}

function onMyWay(j) {
  // Mike's day starts at another customer; from there it is a real drive across town.
  const eta = new Date(Date.now() + driveMin(spot({ id: 's2-0' }), spot(site(j))) * 60000); eta.setMinutes(Math.ceil(eta.getMinutes() / 5) * 5, 0, 0);
  submit(j.id, { enRoute: { t: new Date().toISOString(), eta: eta.toISOString() } }, 'is on the way');
  if (F.online) toast(`${esc(customer(j.customerId).contact.split(' ')[0])} got a text with your arrival time`);
}

function checkIn(j) {
  const s = site(j);
  let h = 0; for (const ch of s.address) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const fake = () => ({ lat: 30.26 + (h % 400) / 10000, lng: -97.75 + ((h >> 8) % 500) / 10000, acc: 4 + (h % 9) });
  const go = (p, real) => { F.locating = false; submit(j.id, { status: 'in_progress', checkin: { ...p, real, t: new Date().toISOString() } }, 'checked in on site'); };
  if (!PHONE || !navigator.geolocation) return go(fake(), false);
  F.locating = true; draw();
  navigator.geolocation.getCurrentPosition(
    (pos) => go({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy) }, true),
    () => { go(fake(), false); toast('No location permission, so a sample position was used'); },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
  );
}

const takeSample = async (j) => { const p = await samplePhoto(j, F.draft[j.id].photos.length); if (F.draft[j.id]) addPhoto(j, p); };
function addPhoto(j, dataUrl) { F.draft[j.id].photos.push(dataUrl); draw(); }

function complete(j) {
  const d = F.draft[j.id];
  const patch = { status: 'done', checklist: d.checks, photos: d.photos, signature: d.sig, parts: d.parts.filter((p) => p.qty > 0), doneAt: new Date().toISOString() };
  if (d.note.trim()) patch.notes = (j.notes ? j.notes + '\n' : '') + ME() + ': ' + d.note.trim();
  submit(j.id, patch, 'completed the job');
  delete F.draft[j.id];
  F.screen = 'home';
  draw();
  if (F.online) toast('Job completed. The office and the client can see it now.');
}

export function setOnline(on) {
  if (on === F.online || F.syncing) return;
  if (!on) { F.online = false; F.snapshot = snap(); F.offlineSince = new Date().toISOString(); F.missed = 0; F.justSynced = 0; trace('outbox', `Phone went offline. It keeps a copy of its ${F.snapshot.length} jobs and queues every change from now on.`); draw(); return; }
  if (!F.auto && PHONE && live.status().state === 'offline') return;
  F.online = true;
  if (!F.outbox.length) { F.snapshot = null; draw(); if (F.missed) toast(`${F.missed} update${F.missed > 1 ? 's' : ''} from the office arrived`); return; }
  flush();
}

function flush() {
  F.syncing = true; draw();
  if (F.outbox.length) trace('sync', `Replaying ${F.outbox.length} queued change${F.outbox.length === 1 ? '' : 's'} in the order they were made.`);
  const total = F.outbox.length;
  const step = () => {
    if (!F.outbox.length) { F.syncing = false; F.snapshot = null; F.justSynced = total; saveOutbox(); draw(); setTimeout(() => { F.justSynced = 0; draw(); }, 4000); return; }
    const op = F.outbox[0];
    const theirs = db.events.filter((e) => e.jobId === op.jobId && e.actor !== TECH && e.t > F.offlineSince && e.type === 'job.update' && Object.keys(e.patch).some((k) => k in op.patch && k !== 'status'));
    if (theirs.length) { F.syncing = false; F.conflict = { op, theirs: theirs[0] }; trace('conflict', `Conflict on ${op.jobId}: the office changed ${Object.keys(theirs[0].patch).filter((k) => k in op.patch).join(', ')} while the phone was offline. Asking ${ME()} instead of overwriting.`); draw(); return; }
    updateJob(op.jobId, op.patch, TECH, op.label, { offline: true, madeAt: op.t });
    F.outbox.shift(); saveOutbox();
    setTimeout(step, 650);
  };
  setTimeout(step, 700);
}

function conflictSheet() {
  const { op, theirs } = F.conflict;
  const keys = Object.keys(theirs.patch).filter((k) => k in op.patch && k !== 'status');
  const who = person(theirs.actor)?.name.split(' ')[0] || 'The office';
  const show = (v) => (typeof v === 'string' ? esc(v) : v == null ? '—' : esc(JSON.stringify(v)).slice(0, 80));
  const anim = F.conflictSeen ? ' style="animation:none"' : '';
  F.conflictSeen = true;
  return `<div class="sheet"${anim} role="dialog" aria-label="Sync conflict"><h3>Two people changed the same job</h3><p class="muted">${who} edited ${keys.join(', ')} on ${op.jobId} while you had no signal. Nothing is lost: choose what to keep.</p>
  ${keys.map((k) => `<div class="cmp"><div><b>${who}'s version</b>${show(theirs.patch[k])}</div><div><b>Your version</b>${show(op.patch[k])}</div></div>`).join('')}
  ${keys.includes('notes') ? '<button class="mbtn" data-r="merge">Keep both</button>' : ''}
  <button class="mbtn sec" data-r="mine">Keep mine</button><button class="mbtn sec" data-r="theirs">Keep ${who}'s</button></div>`;
}

export function resolve(choice) {
  const { op, theirs } = F.conflict;
  const keys = Object.keys(theirs.patch).filter((k) => k in op.patch && k !== 'status');
  const patch = { ...op.patch };
  if (choice === 'theirs') keys.forEach((k) => delete patch[k]);
  if (choice === 'merge' && keys.includes('notes')) {
    const mine = op.patch.notes.split('\n').filter((l) => l.startsWith(ME() + ':')).join('\n');
    patch.notes = theirs.patch.notes + (mine ? '\n' + mine : '');
  }
  F.conflict = null; F.conflictSeen = false;
  trace('conflict', `Resolved: ${choice === 'merge' ? 'kept both versions of the notes' : choice === 'theirs' ? "kept the office's version" : "kept the phone's version"}. Both edits stay in the audit log.`);
  updateJob(op.jobId, patch, TECH, op.label + (choice === 'merge' ? ' (merged with office edits)' : choice === 'theirs' ? ' (kept office edits)' : ' (kept own edits)'), { offline: true, madeAt: op.t });
  F.outbox.shift(); saveOutbox();
  F.offlineSince = new Date().toISOString();
  flush();
}

document.addEventListener('click', (e) => { const b = e.target.closest('.sheet [data-r]'); if (b) resolve(b.dataset.r); });

// ---------- media ----------
function shrink(file) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); const s = 560 / Math.max(img.width, img.height); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.62)); };
    img.src = URL.createObjectURL(file);
  });
}

// On a computer there is no camera, so "Take photo" uses a sample one that fits the
// job, with the job number, time and place stamped on it like the real app does.
// Which photos fit which job, in the order they are taken.
const SHOTS = [[/duct/i, [1, 2]], [/ventil|vent\b|filter/i, [2, 1]], [/electr|light|panel/i, [3]], [/ac |air|cool|hvac|unit/i, [4, 5]], [/leak|pipe|boiler|water|plumb|valve/i, [5]], [/alarm|fire|smoke/i, [6, 3]]];
export const jobPhoto = (j, n = 0) => { const fit = SHOTS.find(([re]) => re.test(`${j.svc || ''} ${j.title}`))?.[1] || [4, 5]; return `/corva/photos/job-${fit[n % fit.length]}.webp`; };
export async function samplePhoto(j, n) {
  const im = new Image(); im.src = jobPhoto(j, n);
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 480; c.height = 360; g.fillStyle = '#9aa0a8'; g.fillRect(0, 0, 480, 360);
  try { await im.decode(); g.drawImage(im, 0, 0, 480, 360); } catch { /* no signal: the stamp still goes on */ }
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 324, 480, 36); g.fillStyle = '#fff'; g.font = '16px Inter, sans-serif';
  g.fillText(`${j.id} · ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · GPS ✓`, 14, 348);
  return c.toDataURL('image/jpeg', 0.75);
}

function pad(cv, d) {
  const g = cv.getContext('2d');
  g.lineWidth = 3.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b0b0c';
  if (d.sigImg) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0); im.src = d.sigImg; }
  let drawing = false, moved = 0;
  const pt = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * cv.width, ((e.clientY - r.top) / r.height) * cv.height]; };
  cv.onpointerdown = (e) => { drawing = true; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pt(e)); };
  cv.onpointermove = (e) => { if (!drawing) return; g.lineTo(...pt(e)); g.stroke(); moved++; };
  cv.onpointerup = () => { drawing = false; if (moved > 6) { d.sigImg = cv.toDataURL(); d.sig = trimSig(cv); draw(); } };
  el.querySelector('#clr').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); d.sig = null; d.sigImg = null; moved = 0; draw(); };
}
function trimSig(cv) { const c = document.createElement('canvas'); c.width = 280; c.height = 120; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 280, 120); g.drawImage(cv, 0, 0, 280, 120); return c.toDataURL('image/jpeg', 0.85); }

export function autoSign(j) {
  const d = F.draft[j.id]; const cv = el.querySelector('#pad'); if (!cv || !d) return;
  const g = cv.getContext('2d'); g.lineWidth = 3.5; g.lineCap = 'round'; g.strokeStyle = '#0b0b0c'; g.beginPath();
  for (let x = 60; x < 480; x += 4) { const y = 130 + Math.sin(x / 18) * 34 * Math.sin(x / 90) + (x > 300 ? Math.cos(x / 9) * 12 : 0); x === 60 ? g.moveTo(x, y) : g.lineTo(x, y); }
  g.stroke(); d.sigImg = cv.toDataURL(); d.sig = trimSig(cv); draw();
}

function notify(title, body, jobId) {
  const n = document.createElement('div');
  n.className = 'notif';
  n.innerHTML = `<b>${title}</b>${body}`;
  n.onclick = () => { F.screen = jobId; draw(); };
  el.appendChild(n);
  setTimeout(() => n.remove(), 4200);
}

export const fieldApi = { onMyWay: (id) => onMyWay(job(id)), open: (id) => { F.screen = id; draw(); }, home: () => { F.screen = 'home'; draw(); }, job, draft: (id) => F.draft[id], redraw: () => draw(), checkIn: (id) => checkIn(job(id)), photo: (id) => takeSample(job(id)), sign: (id) => autoSign(job(id)), complete: (id) => complete(job(id)), tick: (id) => { F.draft[id].checks.forEach((c) => (c.done = true)); draw(); } };
