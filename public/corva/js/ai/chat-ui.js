// The chat window: example conversations that play by themselves. The same one
// is used in the client portal, for visitors on the website, and in the office
// for the phone. The conversations are in talks.js. Nobody types here.

import { db, esc, fmtMoney, fmtTime, person } from '../data.js';
import { ic } from '../ui.js';
import { agentFor } from './brain.js';
import { intentName } from './names.js';
import { TALKS } from './talks.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const reading = (t) => Math.min(7000, 900 + t.length * 30);

// One line of a conversation: the customer's sentence and the answer to it.
export function playLine(agent, line) {
  const r = agent.turn(line.me), say = line.say?.(r, agent.state) || r.say;
  return { ...r, say };
}
// Some lines only make sense while there are open times to choose from.
export const fits = (agent, line) => !line.slots || line.after || !!agent.state.slots?.length;

export function makeChat({ who = null, phone = false, on = {} } = {}) {
  const talks = TALKS[phone ? 'phone' : who ? 'client' : 'visitor'], hello = () => ({ me: false, t: agentFor({ who, phone }).hello() });
  const C = { talks, msgs: [hello()], talk: null, i: 0, busy: false, seen: new Set() };
  let el = null, a = null, timer = 0, next = null;
  C.mount = (node) => { el = node; draw(true); };
  C.last = () => C.msgs.filter((m) => m.trace).at(-1);
  C.stop = () => { clearTimeout(timer); next = null; C.busy = false; C.talk = null; };
  const later = (ms, f) => { next = f; clearTimeout(timer); timer = setTimeout(go, ms); };
  const go = () => { clearTimeout(timer); const f = next; next = null; f?.(); };
  const end = () => { C.stop(); draw(true); };

  C.play = (id) => {
    C.stop(); C.talk = talks.find((t) => t.id === id) || talks[0]; C.i = 0; C.seen.add(C.talk.id); C.msgs = [hello()]; a = agentFor({ who, phone }); on.turn?.(null); draw(true); later(500, ask);
  };
  function ask() {
    const line = C.talk.lines[C.i]; if (!line || !fits(a, line)) return end();
    C.msgs.push({ me: true, t: line.me }); C.busy = true; draw(true); later(Math.min(1500, 600 + line.me.length * 9), reply);
  }
  function reply() {
    const r = playLine(a, C.talk.lines[C.i++]); C.busy = false; C.msgs.push({ me: false, t: r.say, card: r.card, trace: r.trace }); on.turn?.(r);
    if (C.i >= C.talk.lines.length) return end();
    draw(true); later(reading(r.say), ask);
  }
  C.all = () => { while (C.talk && next) go(); };

  function card(c) {
    if (!c) return '';
    if (c.job) { const j = db.byId.get(c.job); return j ? `<div class="mcardx">${ic('cal')}<div><b>${esc(j.title)}</b><small>${day(j.start)}, ${fmtTime(j.start)}${j.techId ? ` · ${esc(person(j.techId).name)}` : ''} · ${j.id}</small></div></div>` : ''; }
    if (c.pay && on.pay) return `<button class="btn sm" data-cp="${c.pay}">Pay ${fmtMoney(db.byId.get(c.pay).price)}</button>`;
    if (c.sign && on.sign) return `<button class="btn sm" data-cs="${c.sign}">Read and sign</button>`;
    return '';
  }
  function draw(down) {
    if (!el || !el.isConnected) return;
    const old = el.querySelector('.cmsgs')?.scrollTop, on_ = C.talk;
    el.innerHTML = `<div class="cmsgs" role="log" aria-live="polite">${C.msgs.map((m, i) => `<div class="cm ${m.me ? 'me' : ''}"><p>${esc(m.t)}</p>${card(m.card)}${m.trace ? `<button class="how" data-how="${i}" aria-expanded="${!!m.open}">${m.open ? 'Hide' : 'How it decided'}</button>${m.open ? traceHtml(m.trace) : ''}` : ''}</div>`).join('')}${C.busy ? '<div class="cm"><p class="dots" aria-label="Writing"><i></i><i></i><i></i></p></div>' : ''}</div>
      <div class="cpick">${on_ ? `<b>${esc(on_.title)}</b><div class="r"><button class="btn sm" data-next>Next</button><button class="btn sm" data-all>Show all</button></div>` : `<b>${C.seen.size ? 'Pick another conversation' : 'Pick a conversation to watch'}</b>${talks.map((t) => `<button class="ctalk" data-talk="${t.id}">${ic(C.seen.has(t.id) ? 'check' : 'play')}<span>${esc(t.title)}</span></button>`).join('')}`}</div>`;
    const box = el.querySelector('.cmsgs'); box.scrollTop = down || old == null ? box.scrollHeight : old;
    el.querySelectorAll('[data-talk]').forEach((b) => (b.onclick = () => C.play(b.dataset.talk)));
    const n = el.querySelector('[data-next]'), all = el.querySelector('[data-all]'); if (n) { n.onclick = go; all.onclick = C.all; }
    el.querySelectorAll('[data-how]').forEach((b) => (b.onclick = () => { const m = C.msgs[+b.dataset.how]; m.open = !m.open; draw(); }));
    el.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => on.pay(b.dataset.cp)));
    el.querySelectorAll('[data-cs]').forEach((b) => (b.onclick = () => on.sign(b.dataset.cs)));
  }
  return C;
}

export { intentName };
export function traceHtml(t) {
  const slots = Object.entries(t.slots), known = { details: 'Name, address and phone number', attack: 'An attempt to change its rules' }[t.intent];
  return `<div class="tr-box"><div><span>Understood</span><div>${known ? `<div class="tl1">${known}</div>` : t.rank.map((r) => `<div class="bar"><i style="width:${Math.max(2, r.p * 100)}%"></i><em>${esc(intentName(r.k))}</em><b>${Math.round(r.p * 100)}%</b></div>`).join('')}</div></div>
    ${slots.length ? `<div><span>Details</span><div class="tools">${slots.map(([k, v]) => `<code>${esc(k)}: ${esc(v)}</code>`).join('')}</div></div>` : ''}
    ${t.tools.length ? `<div><span>Tools</span><div>${t.tools.map((x) => `<div class="tl1"><code>${esc(x.name)}</code> ${esc(Object.entries(x.args).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`).join(', ').slice(0, 90))} <b>${esc(x.out)}</b> <small>${x.ms.toFixed(1)} ms</small></div>`).join('')}</div></div>` : ''}
    ${t.docs.length ? `<div><span>Sources</span><div>${[...new Set(t.docs.map((d) => d.title))].map((d) => `<div class="tl1">${esc(d)}</div>`).join('')}</div></div>` : ''}
    <div><span>Checks</span><div>${t.checks.map(([n, w, ok]) => `<div class="tl1 ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '!'} ${esc(w)}</div>`).join('')}</div></div>
    <div><span>Time</span><div class="tl1">${t.ms.all.toFixed(0)} ms on this device, ${t.ms.read.toFixed(1)} ms of it understanding</div></div></div>`;
}
