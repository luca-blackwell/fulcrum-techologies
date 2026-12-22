// The Messages panel: what reached the factory, how it was read, a box to write
// your own, and the replies that go out once a plan is approved.
import { app, actions, stamp } from './state.js';
import { samples, full } from './inbox.js';
import { read } from './read.js';
import { isAsk } from './events.js';
import { MACHINES } from './data.js';
import { esc, plural } from './util.js';

const el = document.querySelector('#panel'), ping = document.querySelector('#ping');
const $ = (s) => el.querySelector(s);
const head = (t, p) => `<button class="x" data-x aria-label="Close">×</button><h2>${t}</h2><p class="m">${p}</p>`;
const initials = (n) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const waiting = () => samples(app.s, app.t).filter((m) => !app.handled.has(m.id));
let view = {}; // what the panel shows: a message being read, or replies going out

// ---------------------------------------------------------------- the panel
export function pInbox({ msg, out } = {}) {
  view = {};
  if (out && app.notes?.length) return outgoing();
  if (msg) return open(msg);
  list();
}
function badge(n = waiting().length) { const b = document.querySelector('#unread'); b.textContent = n; b.hidden = !n; }
function list() {
  const all = waiting(); view = { all }; badge(all.length);
  el.innerHTML = head('Messages', 'This is how problems really arrive. Open one, or write your own.')
    + `<ul class="msgs">${all.map((m, i) => `<li><button data-open="${i}"><i>${esc(initials(m.from))}</i><span><b>${esc(m.from)}</b><small>${esc(m.role)} · ${esc(m.how)}</small><em>${esc(m.text)}</em></span></button></li>`).join('')}</ul>
    <form class="write" id="write"><textarea id="wt" rows="2" maxlength="400" aria-label="Write your own message" placeholder="Write your own. Try “lathe 2 is leaking, back tomorrow noon”"></textarea><button class="btn dark w">Read it</button></form>`;
  $('#write').onsubmit = (e) => { e.preventDefault(); const text = $('#wt').value.trim(); if (text) open({ id: 'own', from: 'You', role: 'Your message', how: '', text }); };
  $('#wt').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#write').requestSubmit(); } };
}

// Mark the words that were understood, in the message as it was written.
function marked(text, r) {
  const plain = text.toLowerCase().replace(/[’‘`]/g, "'"), cuts = [];
  for (let w of r?.spans || []) {
    w = w.toLowerCase(); for (const [was, now] of r.fixes) w = w.replace(now, was.toLowerCase());
    const a = plain.indexOf(w); if (w && a >= 0 && !cuts.some((c) => a < c[1] && a + w.length > c[0])) cuts.push([a, a + w.length]);
  }
  let at = 0, html = '';
  for (const [a, b] of cuts.sort((x, y) => x[0] - y[0])) { html += esc(text.slice(at, a)) + `<mark>${esc(text.slice(a, b))}</mark>`; at = b; }
  return html + esc(text.slice(at));
}

function open(msg, added = []) {
  actions.setPlay(false);
  const said = (msg.id === 'own' ? msg.text : full(msg)) + added.map((a) => `. ${a.add}`).join(''), r = read(said, { s: app.s, t: app.t });
  view = { msg, added, r };
  const bubble = `<div class="bub"><small>${esc(msg.from)}${msg.how ? ' · ' + esc(msg.how) : ''}</small><p>${marked(msg.text, r)}</p></div>${added.map((a) => `<div class="bub me"><p>${esc(a.label)}</p></div>`).join('')}`;
  let body = '';
  if (r.kind === 'say') body = `<p class="say b">${esc(r.say)}</p>`;
  if (r.kind === 'ask') body = `<p class="say"><b>${esc(r.question)}</b></p><div class="chips plain">${r.options.map((o, i) => `<button data-pick="${i}">${esc(o.label)}</button>`).join('')}</div>`;
  if (r.kind === 'hit') body = `<div class="got"><small>What Lineshaft understood</small><dl>${r.chips.map((c) => `<dt>${esc(c.label)}</dt><dd>${esc(c.value)}${c.guess ? '<i>assumed</i>' : ''}</dd>`).join('')}</dl></div><button class="btn dark w" data-go>${isAsk(r.hit) ? 'Can we do it?' : 'Find the ways out'}</button>`;
  el.innerHTML = head('Messages', msg.role) + bubble + body + '<button class="lk" data-list>All messages</button>';
  el.scrollTop = 0;
}

// ---------------------------------------------------------------- telling everyone
function outgoing() {
  const list = app.notes; view = { out: list };
  el.innerHTML = head('Tell everyone', 'Written from the new plan. Check them, then send.')
    + `<ul class="outs">${list.map((n) => `<li><small><b>${esc(n.to)}</b> · ${esc(n.how)}</small><p>${esc(n.text)}</p></li>`).join('')}</ul>
    <button class="btn dark w" data-send>${list.length > 1 ? `Send all ${list.length}` : 'Send it'}</button><p class="fine">This is a demo, so nobody really gets them.</p>`;
  el.scrollTop = 0;
}
function send() {
  const list = app.notes, rows = [...el.querySelectorAll('.outs li')]; if (!list) return;
  app.notes = null; app.log.add(stamp(), 'Dana Whitfield', `Sent ${plural(list.length, 'message')} about the new plan`);
  rows.forEach((li, i) => setTimeout(() => li.classList.add('sent'), 140 * i));
  $('[data-send]').outerHTML = '<button class="btn light w" data-list>See what else came in</button>';
}

el.addEventListener('click', (e) => {
  if (!el.classList.contains('p-inbox')) return;
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.open) open(view.all[d.open]);
  else if (d.pick) open(view.msg, [...view.added, view.r.options[d.pick]]);
  else if (d.list != null) list();
  else if (d.send != null) send();
  else if (d.go != null) {
    // The clock stood still while reading, so what was read is still true.
    const { msg, r } = view; app.handled.add(msg.id); badge();
    actions.disrupt(r.hit, { from: msg.id === 'own' ? 'A message' : msg.from });
  }
});

// ---------------------------------------------------------------- a message comes in
// While the factory runs and nobody is busy, the next message slides in.
let quiet = 0, shown = 0, next = null;
export function notify(title, text, act) { next = act; ping.innerHTML = `<button data-in><i>${esc(initials(title))}</i><span><b>${esc(title)}</b><em>${esc(text)}</em></span></button><button class="x" data-no aria-label="Dismiss">×</button>`; ping.hidden = false; }
export function hush() { ping.hidden = true; quiet = 0; }
ping.onclick = (e) => { const go = e.target.closest('[data-in]'); if (!go && !e.target.closest('[data-no]')) return; hush(); if (go) next?.(); };
export function resetInbox() { hush(); shown = 0; }
setInterval(() => {
  if (!app.s) return;
  const busy = app.tour || app.storm || app.showAlt || !el.hidden || !document.querySelector('#sheet').hidden || !document.querySelector('#card').hidden || document.querySelector('.gt-tcard-wrap');
  if (busy) { quiet = 0; if (!ping.hidden) hush(); return; }
  if (!app.playing || document.hidden || !ping.hidden) return;
  if (++quiet % 4 === 0) badge();
  if (quiet < (shown ? 26 : 9) || shown >= 3) return;
  // The second thing to come in is from a sensor, not a person.
  if (app.health && !app.warned && shown === 1) { shown++; app.warned = true; return notify(MACHINES[app.health.m].name, 'I’m shaking more than I should. See how long I’ll last.', () => actions.openPanel('health')); }
  const m = waiting()[shown % 6]; if (!m) return;
  shown++; notify(m.from, m.text, () => actions.openPanel('inbox', { msg: m }));
}, 1000);
