// "Under the hood": a live view of what the system does as you click. It only
// listens; turning it on or off changes nothing about how the demo behaves.
import { db, IND } from './data.js';
import { traces, onTrace } from './trace.js';
import * as live from './live.js';
import { F } from './field.js';
import { esc } from './data.js';

const KINDS = {
  boot: ['Start', '#a3a3a8', 'The company is rebuilt from a seed plus your saved changes.'],
  event: ['Change', '#9fb0ff', 'Every edit is an event with who, what and the field values before and after.'],
  tab: ['Other tab', '#c4b5fd', 'Changes reach your other open tabs instantly, with no server.'],
  net: ['Network', '#67e8f9', 'Live session traffic between your devices and the server.'],
  ack: ['Confirmed', '#86efac', 'The server stored the change in order. Until then the device keeps it.'],
  outbox: ['Phone queue', '#fcd34d', 'No signal: the phone saves the change and keeps working.'],
  sync: ['Sync', '#86efac', 'Queued changes are replayed in the order they happened.'],
  conflict: ['Conflict', '#fca5a5', 'Two people changed the same thing. The app asks instead of overwriting.'],
  integration: ['Integration', '#f9a8d4', 'Payments and accounting updates, logged like everything else.'],
};

let el, on = false, list, stats;
export function mountHood() {
  el = document.createElement('aside');
  el.className = 'hood'; el.setAttribute('aria-label', 'Under the hood');
  el.innerHTML = `<div class="hh"><b>Under the hood</b><span class="sp"></span><a href="/demo/how-its-built/" target="_blank" rel="noopener">How it's built ↗</a><button class="hx" aria-label="Close">×</button></div>
  <p class="hp">Click anything in the demo and watch what happens underneath. ${esc(IND.company)} is one ordered log of changes. Each screen is just a view of it.</p>
  <div class="hs" id="hs"></div>
  <div class="hl">${Object.entries(KINDS).filter(([k]) => k !== 'boot').map(([k, [n, c, d]]) => `<span title="${esc(d)}"><i style="background:${c}"></i>${n}</span>`).join('')}</div>
  <div class="hlog" id="hlog"></div>`;
  document.body.appendChild(el);
  list = el.querySelector('#hlog'); stats = el.querySelector('#hs');
  el.querySelector('.hx').onclick = () => toggle(false);
  onTrace((t) => { if (on) { list.prepend(row(t)); while (list.children.length > 200) list.lastChild.remove(); drawStats(); } });
  live.onStatus(() => on && drawStats());
  setInterval(() => on && drawStats(), 2000);
}

let lastMs = null;
function row(t) {
  const [n, c] = KINDS[t.kind] || ['Info', '#a3a3a8'];
  if (t.detail?.ms != null) lastMs = t.detail.ms;
  const d = document.createElement('div');
  d.className = 'hr';
  const e = t.detail?.e;
  const body = e && e.type === 'job.update' ? `<pre>${esc(Object.entries(e.patch).map(([k, v]) => `${k}: ${short(e.prev?.[k])} → ${short(v)}`).join('\n'))}</pre>` : '';
  d.innerHTML = `<span class="tm">${t.time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span><span class="tg" style="color:${c}">${n}</span><div>${esc(t.msg)}${body}</div>`;
  return d;
}
const short = (v) => (v == null || v === '' ? '∅' : typeof v === 'string' ? (v.startsWith('data:') ? `image, ${(v.length / 1365).toFixed(0)} KB` : v.length > 46 ? JSON.stringify(v.slice(0, 46) + '…') : JSON.stringify(v)) : Array.isArray(v) ? `[${v.length} item${v.length === 1 ? '' : 's'}]` : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v));

function drawStats() {
  const st = live.status();
  const conn = st.room ? (st.state === 'live' ? `Live session · ${st.devices.desktop + st.devices.phone} device${st.devices.desktop + st.devices.phone === 1 ? '' : 's'}${st.latency != null ? ` · ${st.latency} ms round trip` : ''}` : st.state === 'offline' ? 'Live session · reconnecting' : 'Live session · ' + st.state) : 'This browser only (tabs sync directly)';
  const cells = [
    ['Connection', conn],
    ['Changes in the log', db.log.length.toLocaleString('en-US') + (st.pending ? ` · ${st.pending} waiting for the server` : '')],
    ['Records in memory', `${db.jobs.length.toLocaleString('en-US')} jobs · ${db.customers.length} ${IND.customersLabel.toLowerCase()}`],
    ['Phone queue', F.online ? 'Online, nothing queued' : `Offline · ${F.outbox.length} change${F.outbox.length === 1 ? '' : 's'} saved on the phone`],
    ['Last change applied in', lastMs == null ? '–' : lastMs < 1 ? 'under 1 ms' : `${lastMs.toFixed(1)} ms`],
  ];
  stats.innerHTML = cells.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
}

export function toggle(force) {
  on = force ?? !on;
  document.body.classList.toggle('hood-on', on);
  document.getElementById('hoodb')?.classList.toggle('on', on);
  localStorage.setItem('corva-hood', on ? '1' : '');
  if (on) { list.innerHTML = ''; traces.slice(-120).forEach((t) => list.prepend(row(t))); drawStats(); }
  dispatchEvent(new Event('resize'));
}
export const hoodOn = () => on;
