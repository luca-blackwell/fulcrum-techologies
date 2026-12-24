// The chat window. The same one is used in the client portal, for visitors on
// the website, and in the office to try the phone assistant by typing.

import { db, esc, fmtMoney, fmtTime, person } from '../data.js';
import { ic } from '../ui.js';
import { agentFor, MODEL } from './brain.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export { MODEL };

export function makeChat({ who = null, phone = false, on = {} } = {}) {
  const a = agentFor({ who, phone }), C = { a, msgs: [{ me: false, t: a.hello() }], chips: phone ? ['Water is coming through the ceiling', 'Can you come on Friday?', 'How much is an AC repair?'] : who ? ['Where is Mike?', 'My next visit', 'What do I owe?', 'Move my visit'] : ['Our AC blows warm air', 'We already have a company', 'That sounds expensive'], busy: false, open: false, draft: '' };
  let el = null;
  C.mount = (node) => { el = node; draw(); };
  C.say = (text, quick) => new Promise((ok) => {
    text = String(text || '').trim(); if (!text || C.busy) return ok(null);
    C.msgs.push({ me: true, t: text }); C.chips = []; C.busy = true; C.draft = ''; draw(true);
    // The answer takes a few milliseconds. The short pause only makes it readable.
    setTimeout(() => {
      C.busy = false;
      const r = a.turn(text); C.msgs.push({ me: false, t: r.say, card: r.card, trace: r.trace }); C.chips = r.chips; draw(true); on.turn?.(r); ok(r);
    }, quick ? 60 : 420);
  });
  C.text = (t) => { C.draft = t; const i = el?.querySelector('input'); if (i) i.value = t; };
  C.redraw = () => draw();
  C.last = () => C.msgs.filter((m) => m.trace).at(-1);

  function card(c) {
    if (!c) return '';
    if (c.job) { const j = db.byId.get(c.job); return j ? `<div class="mcardx">${ic('cal')}<div><b>${esc(j.title)}</b><small>${day(j.start)}, ${fmtTime(j.start)}${j.techId ? ` · ${esc(person(j.techId).name)}` : ''} · ${j.id}</small></div></div>` : ''; }
    if (c.pay && on.pay) return `<button class="btn sm" data-cp="${c.pay}">Pay ${fmtMoney(db.byId.get(c.pay).price)}</button>`;
    if (c.sign && on.sign) return `<button class="btn sm" data-cs="${c.sign}">Read and sign</button>`;
    return '';
  }
  function draw(down) {
    if (!el || !el.isConnected) return;
    const old = el.querySelector('.cmsgs')?.scrollTop, focus = el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT', val = el.querySelector('input')?.value ?? C.draft;
    el.innerHTML = `<div class="cmsgs" role="log" aria-live="polite">${C.msgs.map((m, i) => `<div class="cm ${m.me ? 'me' : ''}"><p>${esc(m.t)}</p>${card(m.card)}${m.trace ? `<button class="how" data-how="${i}" aria-expanded="${!!m.open}">${m.open ? 'Hide' : 'How it decided'}</button>${m.open ? traceHtml(m.trace) : ''}` : ''}</div>`).join('')}${C.busy ? '<div class="cm"><p class="dots" aria-label="Writing"><i></i><i></i><i></i></p></div>' : ''}</div>
      ${C.chips.length ? `<div class="cchips">${C.chips.map((c) => `<button class="chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <form class="cform"><input aria-label="Your message" placeholder="${phone ? 'Say something as the caller…' : 'Write a message…'}" autocomplete="off" maxlength="400"><button class="btn pri" aria-label="Send">${ic('send')}</button></form>`;
    const box = el.querySelector('.cmsgs'), inp = el.querySelector('input'); box.scrollTop = down || old == null ? box.scrollHeight : old; inp.value = C.busy || down ? C.draft : val;
    if (focus || (down && matchMedia('(pointer:fine)').matches && el.dataset.focus)) inp.focus({ preventScroll: true });
    el.querySelector('form').onsubmit = (e) => { e.preventDefault(); el.dataset.focus = '1'; C.say(inp.value); };
    el.querySelectorAll('[data-chip]').forEach((b) => (b.onclick = () => C.say(b.dataset.chip)));
    el.querySelectorAll('[data-how]').forEach((b) => (b.onclick = () => { const m = C.msgs[+b.dataset.how]; m.open = !m.open; draw(); }));
    el.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => on.pay(b.dataset.cp)));
    el.querySelectorAll('[data-cs]').forEach((b) => (b.onclick = () => on.sign(b.dataset.cs)));
  }
  return C;
}

const NAMES = { greet: 'Saying hello', thanks: 'Thanks', bye: 'Finished', yes: 'Yes', no: 'No', book: 'Wants a visit', urgent: 'Emergency', price: 'Asks the price', services: 'Asks what we do', area: 'Asks where we work', hours: 'Asks about hours', speed: 'Asks how soon', license: 'Asks about insurance', warranty: 'Asks about warranty', payment: 'Asks how to pay', obj_price: 'Objection: price', obj_have: 'Objection: has a company', obj_think: 'Objection: needs to think', obj_trust: 'Objection: trust', obj_later: 'Objection: not now', obj_lock: 'Objection: contract', status: 'Where is the technician', next: 'Next visit', move: 'Move a visit', cancel: 'Cancel a visit', invoice: 'Asks about an invoice', quote: 'Asks about a quote', report: 'Asks what was done', human: 'Wants a person', is_ai: 'Asks if it is an AI', attack: 'Tries to change the rules', others: 'Asks about someone else', other: 'Something else', details: 'Gives contact details', unclear: 'Not understood' };
export const intentName = (k) => NAMES[k] || k;
export function traceHtml(t) {
  const slots = Object.entries(t.slots);
  return `<div class="tr-box"><div><span>Understood</span><div>${t.rank.map((r) => `<div class="bar"><i style="width:${Math.max(2, r.p * 100)}%"></i><em>${esc(intentName(r.k))}</em><b>${Math.round(r.p * 100)}%</b></div>`).join('')}</div></div>
    ${slots.length ? `<div><span>Details</span><div class="tools">${slots.map(([k, v]) => `<code>${esc(k)}: ${esc(v)}</code>`).join('')}</div></div>` : ''}
    ${t.tools.length ? `<div><span>Tools</span><div>${t.tools.map((x) => `<div class="tl1"><code>${esc(x.name)}</code> ${esc(Object.entries(x.args).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`).join(', ').slice(0, 90))} <b>${esc(x.out)}</b> <small>${x.ms.toFixed(1)} ms</small></div>`).join('')}</div></div>` : ''}
    ${t.docs.length ? `<div><span>Sources</span><div>${[...new Set(t.docs.map((d) => d.title))].map((d) => `<div class="tl1">${esc(d)}</div>`).join('')}</div></div>` : ''}
    <div><span>Checks</span><div>${t.checks.map(([n, w, ok]) => `<div class="tl1 ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '!'} ${esc(w)}</div>`).join('')}</div></div>
    <div><span>Time</span><div class="tl1">${t.ms.all.toFixed(0)} ms on this device, ${t.ms.read.toFixed(1)} ms of it understanding</div></div></div>`;
}
