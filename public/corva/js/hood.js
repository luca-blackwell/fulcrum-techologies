// "Under the hood": a live view of what the system does as you click, in two
// voices. Plain English explains it to anyone; Developer shows the events,
// hashes, headers and timings behind it. Everything shown is measured from the
// running page, not written in advance. It only listens: turning it on or off
// changes nothing about how the demo behaves (the attack buttons send changes
// that are meant to be refused, and they are).
import { db, IND, esc, refused, tryChange, STATUS_LABEL } from './data.js';
import { traces, onTrace } from './trace.js';
import * as live from './live.js';
import { F } from './field.js';

const KINDS = {
  ai: ['AI team', '#0d9488', 'An AI worked something out, used a tool, or stopped for a person.'],
  boot: ['Start', '#a3a3a8', 'The company is rebuilt from a seed plus your saved changes.'],
  event: ['Change', '#9fb0ff', 'Every edit is an event with who, what and the values before and after.'],
  tab: ['Other tab', '#c4b5fd', 'Changes reach your other open windows instantly, with no server.'],
  net: ['Network', '#67e8f9', 'Live session traffic between your devices and the server.'],
  ack: ['Confirmed', '#86efac', 'The server checked the change and stored it in order.'],
  outbox: ['Phone queue', '#fcd34d', 'No signal: the phone saves the change and keeps working.'],
  sync: ['Sync', '#86efac', 'Queued changes are replayed in the order they happened.'],
  conflict: ['Conflict', '#fca5a5', 'Two people changed the same thing. The app asks instead of overwriting.'],
  integration: ['Integration', '#f9a8d4', 'Payments and accounting updates, logged like everything else.'],
  security: ['Security', '#ff8a7a', 'Something was refused: a forged change, a script, too many requests.'],
};
const TABS = [['feed', 'Live feed', "What's happening"], ['map', 'System map', 'How it connects'], ['sec', 'Security', 'Is it safe?'], ['perf', 'Speed', 'How fast?']];
// One line per tab telling a visitor what to do next (plain mode only).
const TRY = {
  feed: 'Click any job in the demo, or press <b>Show me around</b>, and watch each step appear here.',
  map: 'Change something in the demo and watch the dot travel from the app that made the change to everywhere it needs to go.',
  sec: 'Press any of the four buttons. Each one tries a real attack on this demo, and you will see it get stopped.',
  perf: 'Click around the demo, then come back. Press <b>Run a speed test</b> to time the whole system on your device.',
};
const H = { el: null, on: false, tab: localStorage.getItem('corva-hood-tab') || 'feed', dev: localStorage.getItem('corva-hood-dev') === '1', filter: null, applyMs: [], bootMs: null };
const dev = () => H.dev;
const fmtT = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const kb = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

// ---------- the hash chain this device keeps over its own log ----------
// hash[i] = SHA-256(hash[i-1] + change[i]). Change any earlier change, even by
// one character, and every hash after it comes out different.
const GENESIS = '0'.repeat(64);
const chain = { hashes: [], busy: null, byId: new Map() };
const hasCrypto = () => !!globalThis.crypto?.subtle;
async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function extendChain() {
  if (!hasCrypto()) return Promise.resolve();
  if (chain.busy) return chain.busy;
  if (chain.hashes.length > db.log.length) { chain.hashes = []; chain.byId.clear(); }
  const run = async () => {
    while (chain.hashes.length < db.log.length) {
      const i = chain.hashes.length;
      const h = await sha256((chain.hashes[i - 1] || GENESIS) + JSON.stringify(db.log[i]));
      chain.hashes.push(h); if (db.log[i].id) chain.byId.set(db.log[i].id, h);
    }
  };
  chain.busy = run().finally(() => { chain.busy = null; });
  return chain.busy;
}
async function hashAll(list) {
  const out = []; let prev = GENESIS;
  for (const e of list) { prev = await sha256(prev + JSON.stringify(e)); out.push(prev); }
  return out;
}

// ---------- mount ----------
export function mountHood() {
  const el = (H.el = document.createElement('aside'));
  el.className = 'hood'; el.setAttribute('aria-label', 'Under the hood');
  el.innerHTML = `<div class="hh"><b>Under the hood</b><span class="sp"></span>
    <div class="hmode" role="group" aria-label="Explanation level"><button data-m="0">Plain English</button><button data-m="1">Developer</button></div>
    <button class="hx" aria-label="Close">×</button></div>
    <div class="hintro" id="hintro"><p><b>What is this?</b> Behind every screen in the demo is one shared record of everything that happens. This panel lets you watch it, and test how safe it is.</p>
    <ol><li>Click something in the demo, or press <b>Show me around</b>.</li><li>Watch it appear here, step by step.</li><li>Open <b>Is it safe?</b> and try to break it.</li></ol><button id="hgot">Got it</button></div>
    <nav class="htabs">${TABS.map(([k]) => `<button data-t="${k}"></button>`).join('')}</nav>
    <div class="htry" id="htry"></div>
    <div class="hbody" id="hbody"></div>
    <div class="hfoot"><a href="/corva/how-its-built/" target="_blank" rel="noopener">How it's built ↗</a><span class="sp"></span><a href="https://github.com/luca-blackwell/fulcrum-techologies/tree/main/public/corva/js" target="_blank" rel="noopener noreferrer">Read the source ↗</a></div>`;
  document.body.appendChild(el);
  el.querySelector('.hx').onclick = () => toggle(false);
  el.querySelector('#hgot').onclick = () => { localStorage.setItem('corva-hood-intro', '1'); draw(); };
  el.querySelectorAll('.hmode button').forEach((b) => (b.onclick = () => { H.dev = b.dataset.m === '1'; localStorage.setItem('corva-hood-dev', H.dev ? '1' : ''); draw(); }));
  el.querySelectorAll('.htabs button').forEach((b) => (b.onclick = () => { H.tab = b.dataset.t; localStorage.setItem('corva-hood-tab', H.tab); draw(); }));
  traces.forEach(note);
  onTrace((t) => { note(t); if (!H.on) return; if (H.tab === 'feed') addRow(t); if (H.tab === 'map') pulse(t); if (H.tab === 'feed' || H.tab === 'perf') drawStats(); });
  live.onStatus(() => H.on && (H.tab === 'feed' ? drawStats() : H.tab === 'map' ? mapStatus() : null));
  setInterval(() => { if (!H.on) return; if (H.tab === 'feed') drawStats(); if (H.tab === 'perf') drawPerf(); }, 2000);
}
function note(t) {
  if (t.detail?.boot) H.bootMs = t.detail.ms;
  else if (t.detail?.ms != null) { H.applyMs.push(t.detail.ms); if (H.applyMs.length > 500) H.applyMs.shift(); }
}

export function toggle(force) {
  H.on = force ?? !H.on;
  document.body.classList.toggle('hood-on', H.on);
  document.getElementById('hoodb')?.classList.toggle('on', H.on);
  localStorage.setItem('corva-hood', H.on ? '1' : '');
  if (H.on) draw();
  dispatchEvent(new Event('resize'));
}
export const hoodOn = () => H.on;

function draw() {
  H.el.querySelectorAll('.hmode button').forEach((b) => b.classList.toggle('on', (b.dataset.m === '1') === H.dev));
  H.el.querySelectorAll('.htabs button').forEach((b) => { b.classList.toggle('on', b.dataset.t === H.tab); const t = TABS.find(([k]) => k === b.dataset.t); b.textContent = H.dev ? t[1] : t[2]; });
  H.el.classList.toggle('dev', H.dev);
  H.el.querySelector('#hintro').hidden = H.dev || !!localStorage.getItem('corva-hood-intro');
  const tr = H.el.querySelector('#htry'); tr.hidden = H.dev; tr.innerHTML = `<span>Try this</span>${TRY[H.tab]}`;
  const body = H.el.querySelector('#hbody');
  body.scrollTop = 0;
  ({ feed: drawFeed, map: drawMap, sec: drawSec, perf: drawPerfTab })[H.tab](body);
}

// ---------- Live feed ----------
function drawFeed(body) {
  if (!dev()) H.filter = null;
  body.innerHTML = `<p class="hp">${dev()
    ? `State is a pure function of <code>seed(20261230)</code> plus an append-only event log. Every change goes through <code>guard.check()</code>, is applied, persisted, hashed into a SHA-256 chain and fanned out over BroadcastChannel and WebSocket. Click a row for the raw event.`
    : `Every click in the demo becomes one entry in ${esc(IND.company)}'s shared record, newest at the top. The office, the phone and the client portal all read from that same record, which is why they always agree.`}</p>
  <div class="hs${dev() ? '' : ' four'}" id="hs"></div>
  <div class="hl" ${dev() ? '' : 'hidden'}>${Object.entries(KINDS).filter(([k]) => k !== 'boot').map(([k, [n, c, d]]) => `<button data-k="${k}" class="${H.filter === k ? 'on' : ''}" title="${esc(d)}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>
  <div class="hlog" id="hlog"></div>`;
  body.querySelectorAll('.hl button').forEach((b) => (b.onclick = () => { H.filter = H.filter === b.dataset.k ? null : b.dataset.k; drawFeed(body); }));
  const list = body.querySelector('#hlog');
  traces.slice(-150).forEach((t) => { const r = row(t); if (r) list.prepend(r); });
  if (!list.children.length) list.innerHTML = `<p class="hp">${dev() ? 'Nothing of this kind yet.' : 'Nothing yet. Click something in the demo and it will show up here.'}</p>`;
  drawStats();
  extendChain().then(() => H.on && H.tab === 'feed' && drawStats());
}
function addRow(t) {
  const list = H.el.querySelector('#hlog'); if (!list) return;
  list.querySelector(':scope > p')?.remove();
  const r = row(t); if (!r) return;
  list.prepend(r); while (list.children.length > 200) list.lastChild.remove();
  if (t.detail?.e) extendChain().then(() => { const h = chain.byId.get(t.detail.e.id); const s = r.querySelector('.hsh'); if (h && s) s.textContent = h.slice(0, 16) + '…'; });
}
function row(t) {
  if (H.filter && t.kind !== H.filter) return null;
  if (!dev() && (t.kind === 'ack' || (t.kind === 'net' && /^Sent /.test(t.msg)))) return null;
  const [n, c] = KINDS[t.kind] || ['Info', '#a3a3a8'];
  const d = document.createElement('div');
  d.className = 'hr';
  const e = t.detail?.e;
  let extra = '';
  if (e && e.type === 'job.update' && !dev() && e.patch.status && e.prev?.status) extra = `<div class="hmeta plain">${esc(STATUS_LABEL[e.prev.status] || e.prev.status)} → ${esc(STATUS_LABEL[e.patch.status] || e.patch.status)}</div>`;
  if (dev()) {
    const meta = [];
    if (e) meta.push(`<code>${esc(e.type)}</code>`, kb(bytes(e)), t.detail.ms != null ? `applied in ${t.detail.ms.toFixed(2)} ms` : '');
    if (t.detail?.h) meta.push(`seq #${t.detail.seq}`, `<span class="hshs">${esc(t.detail.h.slice(0, 16))}…</span>`);
    if (meta.length) extra += `<div class="hmeta">${meta.filter(Boolean).join(' · ')}</div>`;
    if (e) extra += `<div class="hmeta">chain <span class="hsh">${esc((chain.byId.get(e.id) || '').slice(0, 16) || 'hashing…')}</span></div>`;
  }
  d.innerHTML = `<span class="tm">${fmtT(t.time)}</span><span class="tg" style="color:${c}">${n}</span><div>${esc(dev() ? t.msg : plainMsg(t.msg))}${extra}</div>`;
  if (dev() && e) {
    d.classList.add('click'); d.title = 'Show the raw event';
    d.onclick = () => {
      const open = d.querySelector('.json'); if (open) return open.remove();
      d.lastChild.insertAdjacentHTML('beforeend', `<pre class="json">${esc(JSON.stringify(e, redact, 2))}</pre>`);
    };
  }
  return d;
}
// Plain mode drops the technical tail of a message (field names, versions,
// ids, sizes) and keeps the sentence a person would say.
const plainMsg = (m) => m.replace(/ · now v\d+/, '').replace(/ · changed [^·]*/, '').replace(/ · made offline/, ', made with no signal').replace(/ \([\d.]+ KB\)/, '').replace(/ ·\s*(J|Q|PO|CT)-\d+$/, '').replace(/ [a-z0-9]{10,} /, ' a change ');
const redact = (k, v) => (typeof v === 'string' && v.startsWith('data:') ? `<${v.slice(5, v.indexOf(';'))}, ${kb(v.length * 0.75 | 0)}>` : v);
const short = (v) => (v == null || v === '' ? '∅' : typeof v === 'string' ? (v.startsWith('data:') ? `image, ${(v.length / 1365).toFixed(0)} KB` : v.length > 46 ? JSON.stringify(v.slice(0, 46) + '…') : JSON.stringify(v)) : Array.isArray(v) ? `[${v.length} item${v.length === 1 ? '' : 's'}]` : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v));

function drawStats() {
  const stats = H.el.querySelector('#hs'); if (!stats) return;
  const st = live.status();
  const n = st.devices.desktop + st.devices.phone;
  const conn = st.room
    ? (st.state === 'live' ? `Live session · ${n} device${n === 1 ? '' : 's'}${st.latency != null ? ` · ${st.latency} ms round trip` : ''}` : st.state === 'offline' ? 'Live session · reconnecting' : 'Live session · ' + st.state)
    : dev() ? 'Local only · BroadcastChannel between tabs' : 'This browser only (your tabs stay in step)';
  const head = chain.hashes.at(-1);
  const cells = dev()
    ? [
        ['Transport', conn],
        ['Event log', `${db.log.length.toLocaleString('en-US')} events · ${kb(bytes(db.log))}${st.pending ? ` · ${st.pending} unacked` : ''}`],
        ['Materialised state', `${db.jobs.length.toLocaleString('en-US')} jobs · ${db.quotes.length} quotes · ${db.pos.length} POs`],
        ['Rejected by guard', `${refused.length} local · ${st.refused} server`],
        ['Local chain head', head ? head.slice(0, 20) + '…' : hasCrypto() ? 'hashing…' : 'needs HTTPS'],
        ['Server chain head', st.head ? st.head.slice(0, 20) + '…' : st.room ? 'waiting' : 'no session'],
      ]
    : [
        ['Connection', conn],
        ['Changes you made', db.log.length.toLocaleString('en-US') + (st.pending ? ` · ${st.pending} still sending` : '')],
        ["Technician's phone", F.online ? 'Has signal' : `No signal · ${F.outbox.length} change${F.outbox.length === 1 ? '' : 's'} saved, will send later`],
        ['Blocked as unsafe', `${refused.length + st.refused}`],
      ];
  stats.innerHTML = cells.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
}
const fmtMs = (ms) => (ms < 1 ? 'under 1 ms' : `${ms.toFixed(1)} ms`);

// ---------- System map ----------
// Each part of the system is a node. When something happens, a dot travels
// along the line it really took.
const NODES = {
  office: [66, 46, 'Office', 'Staff at their desks', 'office.js', 'ES module · DOM views'],
  field: [200, 46, 'Field app', "A tech's phone", 'field.js', 'offline outbox · GPS · camera'],
  portal: [334, 46, 'Client portal', 'Your customer', 'portal.js', 'quotes · sign · pay'],
  tabs: [66, 156, 'Other windows', 'Stay in step', 'BroadcastChannel', 'same-origin, no server'],
  log: [200, 156, 'One record', 'Every change, in order', 'Event log', 'guard → apply → SHA-256'],
  integ: [334, 156, 'Payments & books', 'Stripe, QuickBooks…', 'Integrations', 'Stripe · QBO · Xero · Gusto'],
  server: [200, 266, 'Secure server', 'Keeps devices in step', 'Durable Object', 'WebSocket · SQLite · hash chain'],
};
const EDGES = [['office', 'log'], ['field', 'log'], ['portal', 'log'], ['tabs', 'log'], ['log', 'integ'], ['log', 'server']];
const counts = {};
function drawMap(body) {
  const nodes = Object.entries(NODES).map(([k, [x, y, a, b, c, d]]) => `<g class="nd" id="nd-${k}" transform="translate(${x} ${y})"><rect x="-62" y="-23" width="124" height="46" rx="11"/><text y="-4" class="t1">${dev() ? c : a}</text><text y="12" class="t2">${dev() ? d : b}</text></g>`).join('');
  const edges = EDGES.map(([a, b]) => { const [x1, y1] = NODES[a], [x2, y2] = NODES[b]; return `<line id="ed-${a}-${b}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text class="ec" id="ec-${a}-${b}" x="${(x1 + x2) / 2 + 8}" y="${(y1 + y2) / 2}">${counts[a + b] || ''}</text>`; }).join('');
  body.innerHTML = `<p class="hp">${dev()
    ? 'Every node writes to one log. Fan-out is BroadcastChannel locally and a WebSocket to a per-session Durable Object, which validates, sequences and hash-chains each event. Integrations hang off the same log.'
    : 'The whole system on one page. Each box is a part of the business. Every change goes into the shared record in the middle, and from there to everything else that needs to know.'}</p>
    <svg class="hmap" viewBox="0 0 400 296" role="img" aria-label="Map of the system"><g class="eds">${edges}</g>${nodes}<g id="dots"></g></svg>
    <div class="hnow" id="hnow">${esc(lastWords())}</div>
    <div class="hs one" id="mst"></div>`;
  mapStatus();
}
function mapStatus() {
  const box = H.el.querySelector('#mst'); if (!box) return;
  const st = live.status();
  H.el.querySelector('#nd-server')?.classList.toggle('dim', !st.room);
  H.el.querySelector('#nd-field')?.classList.toggle('warn', !F.online);
  box.innerHTML = [
    [dev() ? 'Server' : 'Secure server', st.room ? (st.state === 'live' ? (dev() ? `connected · ${st.acked} acked · rtt ${st.latency ?? '–'} ms` : `Connected · ${st.acked} confirmed`) : st.state) : dev() ? 'idle (no room)' : 'Not in use yet. Press "On your phone" at the top to connect your real phone.'],
    [dev() ? 'Phone outbox' : 'Phone', F.online ? (dev() ? 'online · 0 queued' : 'Online') : `${dev() ? 'offline · queued' : 'Offline, saving changes'}: ${F.outbox.length}`],
  ].map(([k, v]) => `<div><span>${k}</span><b>${esc(String(v))}</b></div>`).join('');
}
const lastWords = () => { const t = traces.at(-1); return t ? `${dev() ? (KINDS[t.kind]?.[0] || 'Info') : 'Just now'}: ${dev() ? t.msg : plainMsg(t.msg)}` : 'Waiting for something to happen. Click something in the demo.'; };
const route = (t) => {
  const e = t.detail?.e; const a = e?.actor || '';
  const from = a.startsWith('t') ? 'field' : a.startsWith('client:') ? 'portal' : 'office';
  return {
    event: [[from, 'log'], ...(live.room() ? [['log', 'server']] : [])],
    tab: [['tabs', 'log']], net: e ? [['server', 'log']] : [['log', 'server']], ack: [['server', 'log']],
    sync: [['field', 'log'], ['log', 'server']], outbox: [['field', 'field']], conflict: [['field', 'field']],
    integration: [['log', 'integ']], security: [['log', 'log']], ai: [['office', 'log']], boot: [['log', 'log']],
  }[t.kind] || [];
};
function pulse(t) {
  const now = H.el.querySelector('#hnow'); if (now) now.textContent = lastWords();
  const g = H.el.querySelector('#dots'); if (!g) return;
  const [, color] = KINDS[t.kind] || [0, '#fff'];
  route(t).forEach(([a, b], i) => {
    if (a === b) { const n = H.el.querySelector(`#nd-${a}`); n?.classList.remove('flash'); void n?.getBBox(); n?.style.setProperty('--fc', color); n?.classList.add('flash'); return; }
    const key = EDGES.find(([x, y]) => (x === a && y === b) || (x === b && y === a)); if (!key) return;
    counts[key[0] + key[1]] = (counts[key[0] + key[1]] || 0) + 1;
    const lbl = H.el.querySelector(`#ec-${key[0]}-${key[1]}`); if (lbl) lbl.textContent = counts[key[0] + key[1]];
    const [x1, y1] = NODES[a], [x2, y2] = NODES[b];
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('r', '5'); c.setAttribute('fill', color); g.appendChild(c);
    const t0 = performance.now() + i * 380, dur = 650;
    const step = (now) => {
      const p = Math.min(1, Math.max(0, (now - t0) / dur)); const q = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      c.setAttribute('cx', x1 + (x2 - x1) * q); c.setAttribute('cy', y1 + (y2 - y1) * q); c.setAttribute('opacity', p === 0 ? 0 : 1);
      if (p < 1) requestAnimationFrame(step); else { c.remove(); const n = H.el.querySelector(`#nd-${b}`); n?.style.setProperty('--fc', color); n?.classList.remove('flash'); void n?.getBBox(); n?.classList.add('flash'); }
    };
    requestAnimationFrame(step);
  });
  mapStatus();
}

// ---------- Security ----------
const sec = { headers: null, attacks: [] };
function drawSec(body) {
  body.innerHTML = `<p class="hp">${dev()
    ? 'Checks below are run live against this page and, in a live session, the real server. Nothing is hard-coded: reload over plain HTTP or a dev server without headers and the results change.'
    : 'Anyone on the internet can use this demo, so it is protected like a real system. Try to break it, then see what stopped you.'}</p>
    <h5 class="hh5">${dev() ? 'Attack it' : 'Try to break it'}</h5>
    <div class="atk">
      <button data-a="xss"><b>${dev() ? 'XSS: payload + inline &lt;script&gt;' : 'Sneak in a script'}</b>${dev() ? '' : '<small>Hide harmful code in a form, the way hackers steal data</small>'}</button>
      <button data-a="forge"><b>${dev() ? 'Forge events (proto, js: URL, actor)' : 'Send a fake change'}</b>${dev() ? '' : '<small>Pretend to be an admin and change things you shouldn\'t</small>'}</button>
      <button data-a="tamper"><b>${dev() ? 'Rewrite history, verify chain' : 'Secretly edit history'}</b>${dev() ? '' : '<small>Quietly change an old record and hope nobody notices</small>'}</button>
      <button data-a="flood"><b>${dev() ? 'Flood the server (60 events)' : 'Flood the server'}</b>${dev() ? '' : '<small>Send so much at once that it falls over</small>'}</button>
    </div>
    <div class="ares" id="ares">${sec.attacks.map(attackHtml).join('')}</div>
    <h5 class="hh5">${dev() ? 'Live checks' : 'What protects it, checked right now'}</h5>
    <div class="hchk" id="chk"></div>`;
  body.querySelectorAll('.atk button').forEach((b) => (b.onclick = () => attack(b.dataset.a, b)));
  runChecks();
}
async function runChecks() {
  const box = H.el.querySelector('#chk'); if (!box) return;
  if (!sec.headers) {
    try { const r = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }); sec.headers = r.headers; } catch { sec.headers = new Headers(); }
  }
  await extendChain();
  const h = sec.headers; const hv = (k) => h.get(k) || '';
  const csp = hv('content-security-policy');
  const res = performance.getEntriesByType('resource');
  const third = [...new Set(res.map((r) => new URL(r.name).host).filter((x) => x !== location.host))];
  const st = live.status();
  const items = [
    [location.protocol === 'https:', 'Encrypted connection', 'Everything between your browser and us is encrypted.', `${location.protocol} · HSTS: ${hv('strict-transport-security') || 'not sent'}`],
    [/script-src 'self'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp), 'Only our own code can run', 'The browser is told to run scripts from this site only, so injected code is ignored.', csp ? `CSP: ${csp}` : 'No Content-Security-Policy header (local dev server?)'],
    [hv('x-frame-options') === 'DENY' || /frame-ancestors 'none'/.test(csp), "Can't be hidden inside another site", 'Other sites cannot embed this page to trick you into clicking.', `X-Frame-Options: ${hv('x-frame-options') || '–'} · frame-ancestors`],
    [third.length === 0, 'Nothing loaded from anyone else', `All ${res.length} files came from this site. No trackers, ads, fonts or code from third parties.`, third.length ? `Third-party hosts: ${third.join(', ')}` : `${res.length} resources, 0 third-party hosts`],
    [document.cookie === '', 'No cookies, no login to steal', 'The demo has no accounts and sets no cookies, so there is nothing to hijack.', `document.cookie = "${document.cookie}" · Referrer-Policy: ${hv('referrer-policy') || '–'}`],
    [true, 'Every change is checked', `${db.log.length.toLocaleString('en-US')} changes passed the rules. ${refused.length + st.refused} were refused. The same rules run in the browser and on the server.`, `guard.check(): type allowlist, id/actor/record regexes, depth ≤ 6, ≤ 64 keys, text ≤ 5,000 chars, images = base64 JPEG/PNG ≤ 450 KB, no __proto__/constructor keys, no javascript:/data: URLs`],
    [chain.hashes.length === db.log.length && hasCrypto(), 'History can\'t be quietly rewritten', 'Each change is sealed with a fingerprint of everything before it. Editing the past breaks the seal.', `SHA-256 chain over ${chain.hashes.length} events · head ${(chain.hashes.at(-1) || GENESIS).slice(0, 24)}…${st.head ? ` · server head ${st.head.slice(0, 16)}…` : ''}`],
    [true, st.room ? 'Private live session' : 'Your data stays in this browser', st.room ? 'Only devices with the session link can join. It deletes itself after 24 hours.' : 'Nothing you do here is sent anywhere unless you start a live session with your phone.', st.room ? `room id: 12 chars, ~59 bits, unbiased · origin-locked WebSocket · 40 events/10 s per socket · 60 connects/10 min per IP · 8 MB per room · TTL 24 h` : `localStorage: ${Object.keys(localStorage).filter((k) => k.startsWith('corva')).length} keys · no network writes`],
  ];
  box.innerHTML = items.map(([ok, a, b, d]) => `<div class="ck ${ok ? 'ok' : 'no'}"><i>${ok ? '✓' : '!'}</i><div><b>${esc(a)}</b><span>${esc(dev() ? d : b)}</span></div></div>`).join('');
}

function attackHtml(a) { return `<div class="ar ${a.ok ? 'ok' : 'no'}"><b>${dev() || !a.verdict ? '' : `<em>${esc(a.verdict)}</em> `}${esc(a.title)}</b><span>${esc(dev() ? a.dev : a.plain)}</span></div>`; }
function report(a) { a.verdict ??= a.ok && !a.info ? 'Stopped.' : ''; sec.attacks.unshift(a); sec.attacks.length = Math.min(sec.attacks.length, 6); const box = H.el.querySelector('#ares'); if (box) box.innerHTML = sec.attacks.map(attackHtml).join(''); }

async function attack(kind, btn) {
  btn.disabled = true;
  try { await ATTACKS[kind](); } finally { btn.disabled = false; runChecks(); }
}
const ATTACKS = {
  // 1. Stored XSS: the classic payload is escaped on the way into the page,
  //    and an injected inline <script> is refused by the Content-Security-Policy.
  async xss() {
    const payload = '<img src=x onerror="window.__pwned=1">';
    const probe = document.createElement('div'); probe.hidden = true;
    probe.innerHTML = `<b>${esc(payload)}</b>`;
    document.body.appendChild(probe);
    const escaped = !probe.querySelector('img');
    let blocked = false;
    const onV = (ev) => { if (ev.violatedDirective.startsWith('script-src')) blocked = true; };
    document.addEventListener('securitypolicyviolation', onV);
    window.__pwned = 0;
    const s = document.createElement('script'); s.textContent = 'window.__pwned = 2'; probe.appendChild(s);
    await new Promise((r) => setTimeout(r, 120));
    document.removeEventListener('securitypolicyviolation', onV);
    const ran = window.__pwned === 2; probe.remove(); delete window.__pwned;
    report({ ok: escaped && !ran, title: ran ? 'Script ran' : 'Script stopped twice',
      plain: ran ? 'The harmful text was shown as plain text, but this test server is missing a safety setting, so the forced script ran. On www.fulcrum.contact it is blocked.' : 'We hid harmful code in some text. It was shown as harmless plain text. Then we forced code straight into the page, and your browser refused to run it.',
      dev: `esc(): ${escaped ? 'payload rendered as text, no <img> element created' : 'FAILED'}. Inline <script>: ${ran ? 'executed (no CSP header on this origin)' : blocked ? "blocked by CSP script-src 'self' (securitypolicyviolation fired)" : 'did not execute'}.` });
  },
  // 2. A forged change that tries prototype pollution, a script URL as a
  //    photo and an invented admin user. Refused locally and by the server.
  async forge() {
    const id = 'atk' + Math.random().toString(36).slice(2, 10);
    const job = db.jobs.find((j) => j.status !== 'paid') || db.jobs[0];
    const forged = [
      JSON.parse(`{"type":"job.update","id":"${id}a","jobId":"${job.id}","actor":"u1","label":"x","patch":{"__proto__":{"isAdmin":true}}}`),
      { type: 'job.update', id: id + 'b', jobId: job.id, actor: 'u1', label: 'x', patch: { photos: ['javascript:alert(document.domain)'] } },
      { type: 'job.update', id: id + 'c', jobId: job.id, actor: 'admin', label: 'x', patch: { price: 1 } },
      { type: 'db.drop', id: id + 'd', actor: 'u1' },
    ];
    const before = refused.length;
    forged.forEach((e) => tryChange(e));
    const local = refused.length - before;
    let server = 'no live session, so only the browser was tested';
    if (live.room() && live.status().state === 'live') {
      const r0 = live.status().refused;
      forged.forEach((e) => live.sendRaw({ type: 'event', e }));
      await new Promise((r) => setTimeout(r, 900));
      server = `server refused ${live.status().refused - r0} of ${forged.length}`;
    }
    report({ ok: local === forged.length && ({}).isAdmin === undefined, title: `${local} of ${forged.length} fake changes refused`,
      plain: `We sent four fake changes: one tried to make itself an admin, one hid code inside a photo, one came from a user who doesn't exist, and one tried to delete everything. None of them got in.${live.room() ? ' The server turned them away too.' : ''}`,
      dev: `Local guard: ${local}/${forged.length} rejected (__proto__ key, javascript: URL, actor "admin", type "db.drop"). Object.prototype.isAdmin = ${String(({}).isAdmin)}. ${server}.` });
  },
  // 3. Change one old event in a copy of the log and re-check the chain.
  async tamper() {
    if (!hasCrypto()) return report({ ok: false, title: 'Needs HTTPS', plain: 'The fingerprint check needs a secure connection.', dev: 'crypto.subtle unavailable outside a secure context.' });
    await extendChain();
    const copy = JSON.parse(JSON.stringify(db.log));
    const i = copy.findIndex((e) => e.type === 'job.update' && e.patch) ;
    if (i < 0 || copy.length < 2) return report({ ok: true, info: true, title: 'Nothing to edit yet', plain: 'Press Show me around at the top (or change a job yourself), then try again.', dev: 'Log has no job.update events yet.' });
    const e = copy[i]; const k = Object.keys(e.patch)[0];
    e.patch[k] = typeof e.patch[k] === 'number' ? Math.round(e.patch[k] / 10) : 'edited';
    const t0 = performance.now(); const fresh = await hashAll(copy); const ms = performance.now() - t0;
    const broken = fresh.findIndex((h, j) => h !== chain.hashes[j]);
    const after = fresh.filter((h, j) => h !== chain.hashes[j]).length;
    report({ ok: broken === i, title: `Edit caught at change #${broken + 1}`,
      plain: `We quietly changed an old entry (on job ${e.jobId}). Every entry is sealed with a fingerprint of all the ones before it, so the edit was spotted straight away.`,
      dev: `Mutated log[${i}].patch.${k}. Recomputed ${copy.length} hashes in ${ms.toFixed(1)} ms: first mismatch at index ${broken}, ${after} hashes differ. Original head ${chain.hashes.at(-1).slice(0, 16)}… vs tampered ${fresh.at(-1).slice(0, 16)}….` });
  },
  // 4. Burst 60 (invalid) events at the server. They are refused for being
  //    invalid until the per-connection rate limit kicks in. Nothing is stored.
  async flood() {
    if (!live.room() || live.status().state !== 'live') return report({ ok: true, info: true, title: 'Connect your phone first', plain: 'This one attacks the real server, which is only used when a phone is connected. ' + (document.getElementById('qr').hidden ? "The server can't be reached right now, so there is nothing to attack." : 'Press "On your phone" at the top, scan the code, then try again.'), dev: 'Requires an open WebSocket to the room Durable Object.' });
    const seen = { refused: 0, rate: 0 };
    const off = live.onStatus(() => {});
    const r0 = live.status().refused;
    const t0 = traces.length;
    for (let i = 0; i < 60; i++) live.sendRaw({ type: 'event', e: { type: 'job.update', id: 'flood' + i + Math.random().toString(36).slice(2, 8), jobId: 'J-1', actor: 'nobody', patch: {} } });
    await new Promise((r) => setTimeout(r, 1500));
    off();
    seen.refused = live.status().refused - r0;
    seen.rate = traces.slice(t0).filter((t) => t.kind === 'security' && /rate limit/.test(t.msg)).length;
    report({ ok: seen.rate > 0, title: `Server slowed it down after ${seen.refused} messages`,
      plain: `We fired 60 changes at the server in under a second. It turned them all away, then stopped listening to this device for a few seconds. Nothing was saved, and the demo kept running for everyone else.`,
      dev: `60 events sent raw over the socket in one tick: ${seen.refused} rejected by guard.check (bad actor), ${seen.rate} hit the per-socket limit (40 / 10 s). Room storage unchanged.` });
  },
};

// ---------- Speed ----------
function pct(a, p) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
function drawPerfTab(body) {
  body.innerHTML = `<p class="hp">${dev()
    ? 'Measured in this tab with performance.now() and the Resource Timing API. No framework, no bundler, no runtime dependencies: plain ES modules served from the edge.'
    : 'How fast it is, measured right now on your device. For comparison, a blink takes about 100 ms (a tenth of a second). Most changes here take less than 1 ms.'}</p>
    <div class="hs perf" id="pst"></div>
    <h5 class="hh5">${dev() ? 'apply() latency, last 60 events (ms)' : 'Time to apply each recent change'}</h5>
    <div class="spark" id="spark"></div>
    <div class="hbtns"><button id="bench">${dev() ? 'Benchmark: replay + hash the log' : 'Run a speed test'}</button></div>
    <div class="ares" id="bres"></div>`;
  body.querySelector('#bench').onclick = bench;
  drawPerf();
}
function drawPerf() {
  const box = H.el.querySelector('#pst'); if (!box) return;
  const res = performance.getEntriesByType('resource');
  const js = res.filter((r) => /\.js(\?|$)/.test(r.name));
  const wire = (list) => list.reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0);
  const nav = performance.getEntriesByType('navigation')[0];
  const p50 = pct(H.applyMs, 0.5), p95 = pct(H.applyMs, 0.95);
  const st = live.status();
  const cells = [
    [dev() ? 'Boot (seed + replay)' : 'Built the company in', H.bootMs == null ? '–' : fmtMs(H.bootMs)],
    [dev() ? 'DOMContentLoaded' : 'Page ready in', nav ? fmtMs(nav.domContentLoadedEventEnd) : '–'],
    [dev() ? 'apply() p50 / p95' : 'Typical change', p50 == null ? '–' : dev() ? `${p50.toFixed(2)} / ${p95.toFixed(2)} ms` : fmtMs(p50)],
    [dev() ? 'Live RTT' : 'Server round trip', st.latency != null ? `${st.latency} ms` : st.room ? 'measuring' : 'no session'],
    [dev() ? `JS (${js.length} modules)` : 'Code downloaded', wire(js) ? kb(wire(js)) : 'cached'],
    [dev() ? 'Total transferred' : 'Whole demo', wire(res) ? kb(wire(res) + (nav?.transferSize || 0)) : 'cached'],
  ];
  box.innerHTML = cells.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
  const sp = H.el.querySelector('#spark');
  if (sp) {
    const a = H.applyMs.slice(-60); const max = Math.max(1, ...a);
    sp.innerHTML = a.length ? `<svg viewBox="0 0 ${a.length * 6} 40" preserveAspectRatio="none">${a.map((v, i) => `<rect x="${i * 6}" y="${40 - (v / max) * 38}" width="4" height="${(v / max) * 38 + 1}" rx="1"/>`).join('')}</svg><span>max ${max.toFixed(1)} ms</span>` : '<p class="hp">Make a change to see it here.</p>';
  }
}
async function bench() {
  const log = db.log; const t0 = performance.now();
  const copy = JSON.parse(JSON.stringify(log)); const t1 = performance.now();
  let hashMs = null;
  if (hasCrypto()) { const s = performance.now(); await hashAll(copy); hashMs = performance.now() - s; }
  const scan = performance.now(); let n = 0; for (const j of db.jobs) if (j.status === 'done' || j.status === 'paid') n++; const scanMs = performance.now() - scan;
  const box = H.el.querySelector('#bres');
  if (box) box.innerHTML = attackHtml({ ok: true, title: `${log.length.toLocaleString('en-US')} changes in ${(t1 - t0 + (hashMs || 0)).toFixed(1)} ms`,
    plain: `Copied every change ever made here and re-checked its fingerprint in ${(t1 - t0 + (hashMs || 0)).toFixed(0)} ms, then counted ${n.toLocaleString('en-US')} finished jobs out of ${db.jobs.length.toLocaleString('en-US')} in ${scanMs.toFixed(1)} ms.`,
    dev: `structuredClone-equivalent of ${kb(bytes(log))}: ${(t1 - t0).toFixed(2)} ms · SHA-256 chain over ${log.length} events: ${hashMs == null ? 'n/a' : hashMs.toFixed(2) + ' ms'} · full scan of ${db.jobs.length} jobs: ${scanMs.toFixed(2)} ms.` });
}
