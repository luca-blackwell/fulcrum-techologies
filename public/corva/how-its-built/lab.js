// Live labs for "How Corva is built". The validator lab runs the exact rules
// file the demo and the server use (../js/guard.js). The chain lab uses the
// same hashing as the server (SHA-256 of the previous hash + the change). The
// offline lab and the table lab are the demo's algorithms, reduced to one job
// and one list so you can watch each step.

import { check } from '../js/guard.js';
import { order } from '../js/route.js';
import { makeReader, features } from '../js/ai/net.js';
import { intentName } from '../js/ai/names.js';
import { TEXT } from '../js/ai/w-text.js';
import { plan, run, randomWeek, RULES } from '../js/shop/engine.js';
import { SHOP } from '../js/shop/w-shop.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = () => Math.random().toString(36).slice(2, 10);

// ================================================================ 1. VALIDATOR
function guardLab() {
  const root = $('#lab-guard'); if (!root) return;
  const ta = $('textarea', root), out = $('#g-out');
  const P = {
    ok: { type: 'job.update', id: 'k3x9q2m7', jobId: 'J-20481', actor: 't1', label: 'checked in on site', patch: { status: 'in_progress', checkin: { lat: 30.2672, lng: -97.7431, acc: 6 } }, baseV: 3 },
    script: { type: 'job.update', id: 'k3x9q2m8', jobId: 'J-20481', actor: 't1', label: 'note', patch: { notes: 'see link', link: 'javascript:alert(document.cookie)' } },
    proto: '{\n  "type": "job.update",\n  "id": "k3x9q2m9",\n  "jobId": "J-20481",\n  "actor": "t1",\n  "patch": {\n    "__proto__": { "isAdmin": true }\n  }\n}',
    actor: { type: 'job.update', id: 'k3x9q2ma', jobId: 'J-20481', actor: 'admin', label: 'paid', patch: { status: 'paid' } },
    type: { type: 'db.drop', id: 'k3x9q2mb', actor: 'u1' },
    image: { type: 'job.update', id: 'k3x9q2mc', jobId: 'J-20481', actor: 't1', patch: { photos: ['data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+'] } },
    deep: { type: 'job.update', id: 'k3x9q2md', jobId: 'J-20481', actor: 't1', patch: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } },
  };
  // The prototype attack is kept as text: JSON.stringify would drop the "__proto__" key.
  const show = (k) => { const v = P[k]; ta.value = typeof v === 'string' ? v : JSON.stringify(v, null, 2); run(); };
  function run() {
    let e, t0 = performance.now();
    try { e = JSON.parse(ta.value); } catch { out.className = 'verdict no'; out.textContent = 'Refused: not valid JSON'; return; }
    const why = check(e), ms = performance.now() - t0;
    out.className = 'verdict ' + (why ? 'no' : 'ok');
    out.textContent = why ? `Refused: ${why}. Not stored, not shown, not sent on.` : 'Accepted. Stored, hashed into the chain and sent to every device.';
    $('#g-ms').textContent = `checked in ${ms < 0.1 ? 'under 0.1' : ms.toFixed(2)} ms by guard.js, the same file the server imports`;
  }
  root.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => show(b.dataset.g)));
  ta.addEventListener('input', run);
  show('ok');
}

// ================================================================== 2. CHAIN
async function chainLab() {
  const root = $('#lab-chain'); if (!root) return;
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const GEN = '0'.repeat(64);
  const rows = [
    ['u2', 'Jake Turner scheduled J-20481 for Mike, 2:30 PM'],
    ['t1', 'Mike checked in on site'],
    ['t1', 'Mike logged 2 filters, 1 belt'],
    ['c1', 'Sarah Collins signed the work order'],
    ['u4', 'Dan Fischer sent invoice INV-51244, $1,240'],
  ];
  const ev = rows.map(([actor, label], i) => ({ id: 'e' + (i + 1), actor, label }));
  const stored = [];
  let prev = GEN;
  for (const e of ev) { prev = await sha(prev + JSON.stringify(e)); stored.push(prev); }
  const list = $('.chain', root);
  list.innerHTML = ev.map((e, i) => `<div class="blk" data-i="${i}"><span class="n">#${i + 1}</span><input value="${esc(e.label)}" aria-label="Change ${i + 1}"><span class="h">${stored[i].slice(0, 20)}…</span></div>`).join('');
  async function verify() {
    let p = GEN, broken = -1;
    const blks = [...list.children];
    for (let i = 0; i < ev.length; i++) {
      ev[i].label = $('input', blks[i]).value;
      p = await sha(p + JSON.stringify(ev[i]));
      const bad = p !== stored[i];
      if (bad && broken < 0) broken = i;
      blks[i].classList.toggle('broken', bad);
      $('.h', blks[i]).textContent = (bad ? '✗ ' : '✓ ') + p.slice(0, 18) + '…';
    }
    $('#c-out').innerHTML = broken < 0
      ? '<div class="say">Chain intact. Every fingerprint matches what the server stored.</div>'
      : `<div class="say b">Tampering detected at change #${broken + 1}. Every fingerprint after it breaks too, so an edit can't hide.</div>`;
  }
  list.addEventListener('input', verify);
  $('#c-reset').addEventListener('click', () => { [...list.children].forEach((b, i) => ($('input', b).value = rows[i][1])); verify(); });
  verify();
}

// ================================================================ 3. OFFLINE
function offlineLab() {
  const root = $('#lab-off'); if (!root) return;
  // Server truth: the job as a fold over its events. Phone: a copy + an outbox.
  const seed = { status: 'scheduled', notes: 'Gate code 4471. Unit on the roof.', arrival: '2:30 PM', parts: 'none' };
  const S = { log: [], phoneOnline: true, outbox: [], offlineSince: 0, phoneCopy: { ...seed }, conflict: null, clock: 1, view: null };
  const fold = (n = S.log.length) => S.log.slice(0, n).reduce((j, e) => ({ ...j, ...e.patch }), { ...seed });
  const commit = (actor, label, patch, extra = {}) => { const e = { id: id(), t: S.clock++, actor, label, patch, ...extra }; S.log.push(e); return e; };

  function phoneDo(label, patch) {
    if (S.phoneOnline) { commit('Mike (phone)', label, patch); S.phoneCopy = fold(); }
    else { S.outbox.push({ id: id(), t: S.clock++, label, patch }); Object.assign(S.phoneCopy, patch); }
    draw();
  }
  function officeDo(label, patch) {
    commit('Jake (office)', label, patch);
    if (S.phoneOnline) S.phoneCopy = fold();
    draw();
  }
  function reconnect() {
    S.phoneOnline = true;
    flush();
  }
  function flush() {
    while (S.outbox.length) {
      const op = S.outbox[0];
      const theirs = S.log.find((e) => e.actor !== 'Mike (phone)' && e.t > S.offlineSince && Object.keys(e.patch).some((k) => k in op.patch && k !== 'status'));
      if (theirs && !op.resolved) { S.conflict = { op, theirs }; draw(); return; }
      commit('Mike (phone)', op.label, op.patch, { offline: true });
      S.outbox.shift();
    }
    S.phoneCopy = fold(); S.conflict = null; draw();
  }
  function resolve(choice) {
    const { op, theirs } = S.conflict;
    const keys = Object.keys(theirs.patch).filter((k) => k in op.patch && k !== 'status');
    if (choice === 'theirs') keys.forEach((k) => delete op.patch[k]);
    if (choice === 'both') op.patch.notes = theirs.patch.notes + '\nMike: ' + op.patch.notes.split('\n').pop();
    op.label += choice === 'mine' ? ' (kept mine)' : choice === 'theirs' ? " (kept Jake's)" : ' (kept both)';
    op.resolved = true; S.offlineSince = S.clock; S.conflict = null;
    flush();
  }

  const field = (j, k) => esc(j[k]).replace(/\n/g, '<br>');
  function card(title, j, extra) {
    return `<div class="dev"><div class="dh">${title}</div>
      <div class="kv"><span>Status</span><b>${esc(j.status.replace('_', ' '))}</b></div>
      <div class="kv"><span>Arrival</span><b>${esc(j.arrival)}</b></div>
      <div class="kv"><span>Parts</span><b>${esc(j.parts)}</b></div>
      <div class="kv"><span>Notes</span><b>${field(j, 'notes')}</b></div>${extra || ''}</div>`;
  }
  function draw() {
    const server = S.view == null ? fold() : fold(S.view);
    const c = S.conflict;
    $('#o-devs').innerHTML =
      card('Office · server copy', server, `<div class="btns"><button class="lbtn" data-o="notes">Edit notes</button><button class="lbtn" data-o="time">Move to 3:15 PM</button></div>`) +
      card(`Mike's phone · ${S.phoneOnline ? '<span class="good">online</span>' : '<span class="bad">no signal</span>'}`, S.phoneCopy,
        `<div class="btns"><button class="lbtn" data-p="in">Check in</button><button class="lbtn" data-p="note">Add note</button><button class="lbtn" data-p="parts">Log parts</button><button class="lbtn" data-p="done">Complete</button></div>
         ${S.outbox.length ? `<div class="q">${S.outbox.length} change${S.outbox.length === 1 ? '' : 's'} waiting on the phone</div>` : ''}
         ${c ? `<div class="conf"><b>Two people changed the same job.</b><p>Jake changed ${esc(Object.keys(c.theirs.patch).filter((k) => k in c.op.patch).join(', '))} while Mike had no signal. Nothing is lost: choose.</p><div class="btns">${'notes' in c.op.patch ? '<button class="lbtn pri" data-r="both">Keep both</button>' : ''}<button class="lbtn" data-r="mine">Keep Mike's</button><button class="lbtn" data-r="theirs">Keep Jake's</button></div></div>` : ''}`);
    $('#o-net').textContent = S.phoneOnline ? 'Turn off signal on the phone' : 'Bring signal back';
    $('#o-net').classList.toggle('pri', !S.phoneOnline);
    const n = S.log.length, rng = $('#o-rw');
    rng.max = n; if (S.view == null) rng.value = n;
    $('#o-rwv').textContent = S.view == null || S.view === n ? 'now' : `after change ${S.view} of ${n}`;
    $('#o-log').innerHTML = S.log.length ? S.log.map((e, i) => `<div class="le${S.view != null && i >= S.view ? ' fut' : ''}"><span class="n">#${i + 1}</span><span><b>${esc(e.actor)}</b> ${esc(e.label)}${e.offline ? ' <i>made offline</i>' : ''}<small>${esc(Object.keys(e.patch).join(', '))}</small></span></div>`).reverse().join('') : '<p class="ms">No changes yet. Try: turn off signal, check in on the phone, edit notes in the office, then bring signal back.</p>';
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'o-net') { if (S.phoneOnline) { S.phoneOnline = false; S.offlineSince = S.clock; draw(); } else reconnect(); return; }
    if (b.id === 'o-reset') { Object.assign(S, { log: [], phoneOnline: true, outbox: [], phoneCopy: { ...seed }, conflict: null, view: null }); draw(); return; }
    if (b.dataset.r) return resolve(b.dataset.r);
    const p = b.dataset.p, o = b.dataset.o;
    if (p === 'in') phoneDo('checked in on site', { status: 'in_progress' });
    if (p === 'note') phoneDo('added a note', { notes: S.phoneCopy.notes + '\nMike: belt was cracked, replaced it.' });
    if (p === 'parts') phoneDo('logged parts', { parts: '2 filters, 1 belt' });
    if (p === 'done') phoneDo('completed the job', { status: 'done' });
    if (o === 'notes') officeDo('edited notes', { notes: 'Gate code changed to 9032. Unit on the roof.' });
    if (o === 'time') officeDo('moved arrival', { arrival: '3:15 PM' });
  });
  $('#o-rw').addEventListener('input', (e) => { const v = +e.target.value; S.view = v === S.log.length ? null : v; draw(); });
  draw();
}

// ================================================================== 4. TABLE
function tableLab() {
  const root = $('#lab-table'); if (!root) return;
  const box = $('.vbox', root), inner = $('.vin', box), rowsEl = $('.vrows', box);
  const N = 100000, H = 34;
  const ST = ['Scheduled', 'In progress', 'Done', 'Invoiced', 'Paid'], SV = ['HVAC service', 'Plumbing repair', 'Electrical check', 'Roof inspection', 'Boiler service', 'Fire alarm test'];
  const C = ['Lakeside Hotels', 'Hill Country Grocers', 'Riverside Clinic', 'Barton Offices', 'Cedar Park Schools', 'Mopac Storage'];
  let t0 = performance.now();
  const data = new Array(N);
  for (let i = 0; i < N; i++) data[i] = { id: 'J-' + (100000 + i), s: SV[(i * 7) % 6], c: C[(i * 13) % 6], st: ST[(i * 3) % 5], p: 180 + ((i * 7919) % 2400) };
  const built = performance.now() - t0;
  inner.style.height = N * H + 'px';
  let last = -1;
  function render() {
    const t = performance.now();
    const top = Math.max(0, Math.floor(box.scrollTop / H) - 5), n = Math.ceil(box.clientHeight / H) + 10;
    if (top === last) return; last = top;
    rowsEl.style.transform = `translateY(${top * H}px)`;
    let html = '';
    for (let i = top; i < Math.min(N, top + n); i++) { const r = data[i]; html += `<div class="vr"><span>${r.id}</span><span>${r.s}</span><span>${r.c}</span><span>${r.st}</span><span>$${r.p.toLocaleString('en-US')}</span></div>`; }
    rowsEl.innerHTML = html;
    $('#v-out').innerHTML = `<div class="row"><span>Jobs in the list</span><span>${N.toLocaleString('en-US')}</span></div>
      <div class="row"><span>Rows actually on the page</span><span class="good">${rowsEl.children.length}</span></div>
      <div class="row"><span>Generated in</span><span>${built.toFixed(0)} ms</span></div>
      <div class="row"><span>Last redraw</span><span>${(performance.now() - t).toFixed(2)} ms</span></div>
      <div class="row"><span>Showing</span><span>${(top + 1).toLocaleString('en-US')}–${Math.min(N, top + n).toLocaleString('en-US')}</span></div>`;
  }
  box.addEventListener('scroll', () => requestAnimationFrame(render), { passive: true });
  $('#v-jump').addEventListener('click', () => { box.scrollTop = Math.random() * N * H; });
  render();
}

// ================================================================ 5. ROUTES
function routeLab() {
  const svg = $('#r-svg'), out = $('#r-out'); if (!svg) return;
  const mi = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 0.6) * 22 * 1.3;
  const from = { x: 0.62, y: 0.58 };
  let pts = [];
  const rnd = () => ({ x: 0.06 + Math.random() * 0.88, y: 0.08 + Math.random() * 0.84 });
  const line = (r, c, w, dash) => `<polyline points="${[from, ...r].map((p) => `${(p.x * 1000).toFixed(0)},${(p.y * 600).toFixed(0)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" ${dash ? 'stroke-dasharray="10 12"' : ''} stroke-linejoin="round"/>`;
  function run() {
    const t0 = performance.now();
    const asBooked = pts.slice();
    const r = order(from, pts, mi);
    const ms = performance.now() - t0;
    const booked = (() => { let s = 0, p = from; for (const x of asBooked) { s += mi(p, x); p = x; } return s; })();
    svg.innerHTML = `<rect width="1000" height="600" fill="#0b0d12"/>${line(asBooked, '#5b5f6b', 5, true)}${line(r.route, '#3b5bfd', 9)}<circle cx="620" cy="348" r="18" fill="#fff"/>${r.route.map((p, i) => `<circle cx="${p.x * 1000}" cy="${p.y * 600}" r="20" fill="#fff" stroke="#3b5bfd" stroke-width="6"/><text x="${p.x * 1000}" y="${p.y * 600 + 9}" text-anchor="middle" font-size="24" font-weight="600">${i + 1}</text>`).join('')}`;
    out.innerHTML = `<div><b>${pts.length} stops</b> from the yard (white dot)</div><div>In the order they were booked (dashed): <b>${booked.toFixed(1)} mi</b></div><div>Nearest stop first: <b>${r.greedy.toFixed(1)} mi</b></div><div>After ${r.swaps} 2-opt swap${r.swaps === 1 ? '' : 's'}: <b>${r.best.toFixed(1)} mi</b></div><div>Saved <b>${(booked - r.best).toFixed(1)} mi</b>, about ${Math.round(((booked - r.best) / 28) * 60)} minutes of driving</div><div class="muted">Worked out in ${ms.toFixed(2)} ms on your device</div>`;
  }
  $('#r-new').onclick = () => { pts = Array.from({ length: 9 }, rnd); run(); };
  $('#r-more').onclick = () => { if (pts.length < 40) pts.push(rnd()); run(); };
  $('#r-new').onclick();
}

// ================================================================ 6. THE READER
function readLab() {
  const box = $('#rd-in'), out = $('#rd-out'); if (!box) return;
  const read = makeReader(TEXT);
  const show = () => {
    const t0 = performance.now(), r = read(box.value), ms = performance.now() - t0, n = new Set(features(box.value)).size;
    out.innerHTML = `${r.slice(0, 4).map((x) => `<div class="row"><span>${esc(intentName(x.k))}</span><span>${(x.p * 100).toFixed(1)}%</span></div>`).join('')}<p class="ms">${n} features, ${ms.toFixed(1)} ms</p>`;
  };
  box.addEventListener('input', show); document.querySelectorAll('[data-rd]').forEach((b) => (b.onclick = () => { box.value = b.dataset.rd; show(); })); show();
}

// ================================================================ 7. THE WORKSHOP
function shopLab() {
  const out = $('#sh-out'), sum = $('#sh-sum'); if (!out) return;
  const names = { ai: "Corva's planner", atc: 'Best textbook rule (ATC)', edd: 'Earliest due date', spt: 'Shortest job first', fifo: 'First come, first served' }, tot = { ai: 0, atc: 0, edd: 0, spt: 0, fifo: 0 }; let n = 0, seed = Math.floor(Math.random() * 1e6);
  const one = () => {
    const { orders: o, downs } = randomWeek(seed++), c = { ai: plan(o, SHOP.w, { downs }, 60).cost };
    for (const k of ['atc', 'edd', 'spt', 'fifo']) c[k] = run(o, { pick: RULES[k].pick, downs }).cost;
    for (const k in tot) tot[k] += c[k]; n++; return c;
  };
  const usd = (x) => '$' + Math.round(x).toLocaleString('en-US'), rows = (c) => { const m = Math.max(...Object.values(c), 1); return Object.entries(c).map(([k, v]) => `<div style="margin-bottom:12px"><div class="row"><span>${names[k]}</span><span>${usd(v)}</span></div><div style="height:7px;border-radius:4px;background:${k === 'ai' ? '#2dd4bf' : '#5b5f6b'};width:${Math.max(0.8, (v / m) * 100)}%"></div></div>`).join(''); };
  const show = (c) => { out.innerHTML = rows(c); sum.innerHTML = `<div>Average of <b>${n} week${n === 1 ? '' : 's'}</b></div>${Object.entries(tot).map(([k, v]) => `<div class="row"><span>${names[k]}</span><span>${usd(v / n)}</span></div>`).join('')}<p class="ms">Dollars lost to late orders and overtime. In a single week a simple rule can win.</p>`; };
  $('#sh-new').onclick = () => show(one());
  $('#sh-50').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; for (let i = 0; i < 50; i++) { const c = one(); if (i % 5 === 4) { show(c); await new Promise((r) => setTimeout(r)); } } b.disabled = false; };
  show(one());
}

guardLab(); chainLab(); offlineLab(); tableLab(); routeLab(); readLab(); shopLab();
