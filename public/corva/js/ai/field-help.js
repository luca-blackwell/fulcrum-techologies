// The technician's hands are full, so they ask out loud and get the answer
// from the handbook, with the page. The handbook is on the phone, so it also
// works in a basement with no signal.

import { esc } from '../data.js';
import { ic } from '../ui.js';
import { trace } from '../trace.js';
import { makeSearch } from './net.js';
import { MANUAL } from './kb.js';
import { voices, playLines, speak } from './player.js';

const find = makeSearch(MANUAL), H = { open: false, msgs: [], busy: '', q: null }; let play = null, talk = null;
const ASK = [['The fan just hums and will not start', 1], ['There is ice all over the coil', 3], ['The breaker trips when I reset it', 5]];
let script = null;
export const helpOpen = () => H.open;
export function answer(q) {
  const t0 = performance.now(), r = find(q, 2), ms = performance.now() - t0, a = r[0], sure = a && a.score > 2.2 && (!r[1] || a.score > r[1].score * 1.12);
  trace('ai', `Field assistant searched ${MANUAL.length} pages for "${q.slice(0, 60)}": ${a ? `page ${a.doc.page}, score ${a.score.toFixed(1)}` : 'nothing'}`, { ms }); return { a, r, ms, sure };
}
export const helpBtn = () => `<button class="mbtn sec askm" id="h-open">${ic('mic')} Ask the handbook</button>`;
export function helpSheet() {
  if (!H.open) return '';
  return `<div class="sheet hsheet" role="dialog" aria-label="Ask the handbook"><div class="r"><h3>Ask the handbook</h3><span class="sp"></span><button class="btn sm" id="h-x">Close</button></div>
    <div class="hmsgs">${H.msgs.length ? H.msgs.map((m) => (m.me ? `<div class="cm me"><p>${esc(m.t)}</p></div>` : `<div class="cm"><p>${esc(m.t)}</p>${m.page ? `<small class="muted">${esc(m.title)}, page ${m.page}. Found in ${m.ms.toFixed(1)} ms${m.hit ? ` by "${esc(m.hit)}"` : ''}</small>` : ''}</div>`)).join('') : '<p class="muted" style="margin:0">Tap a recorded question, or type your own. The handbook is stored on the phone, so this works without signal.</p>'}</div>
    <div class="wave hw" id="h-w">${'<i></i>'.repeat(30)}</div>
    <div class="cchips" style="padding:0">${ASK.map(([t], i) => `<button class="chip" data-hq="${i}" ${H.busy ? 'disabled' : ''}>${ic('mic')} ${esc(t)}</button>`).join('')}</div>
    <form class="cform" id="h-f" style="padding:0;border:0"><input id="h-in" placeholder="Type a question" aria-label="Question" autocomplete="off" maxlength="200"><button class="btn pri" aria-label="Ask">${ic('send')}</button></form></div>`;
}
const stop = () => { play?.stop(); talk?.stop(); play = talk = null; H.busy = ''; };
export function wireHelp(el, draw) {
  const $ = (q) => el.querySelector(q), o = $('#h-open'); if (o) o.onclick = () => { H.open = true; voices().catch(() => {}); draw(); }; if (!H.open) return; const box = $('.hmsgs'); if (box) box.scrollTop = 1e6;
  $('#h-x').onclick = () => { stop(); H.open = false; draw(); };
  $('#h-f').onsubmit = (e) => { e.preventDefault(); const q = $('#h-in').value.trim(); if (!q) return; stop(); const r = answer(q); H.msgs.push({ me: true, t: q }, card(r)); draw(); if (r.a) talk = speak(H.msgs.at(-1).t); };
  el.querySelectorAll('[data-hq]').forEach((b) => (b.onclick = () => ask(+b.dataset.hq, el, draw)));
}
const card = ({ a, sure, ms }) => (a ? { t: `${sure ? '' : 'I am not certain, this page is the closest. '}${a.doc.text}`, title: a.doc.title, page: a.doc.page, ms, hit: a.hit.slice(0, 3).join(', ') } : { t: 'The handbook has nothing on that. Call the office, and I will note the question so a page gets written.' });
export async function ask(i, el, draw) {
  stop(); H.busy = 'load'; const wave = (lv) => el.querySelectorAll('#h-w i').forEach((x, k) => (x.style.transform = `scaleY(${Math.max(0.08, lv * (0.35 + 0.65 * Math.abs(Math.sin(k * 1.9 + performance.now() / 90))))})`));
  const n = ASK[i][1];
  // Without signal the recordings may be missing. The answer never is.
  try { await voices(); script ||= (await fetch('/corva/voice/script.json').then((r) => r.json())).field; } catch { const r = answer(ASK[i][0]); H.busy = ''; H.msgs.push({ me: true, t: ASK[i][0] }, card(r)); draw(); return; }
  if (!H.open) return; play = playLines([`field-${n}`, `field-${n + 1}`], { gap: 0.4, onLine: (k) => { if (!k) H.msgs.push({ me: true, t: script[n - 1][1] }); else H.msgs.push(card(answer(script[n - 1][1]))); H.busy = 'play'; draw(); }, onTime: (k, t, d, lv) => { const w = el.querySelector('#h-w'); if (w) w.dataset.who = k ? 's' : 'c'; wave(lv); }, onEnd: () => { H.busy = ''; play = null; draw(); wave(0); } });
}
export const helpApi = { open: () => { H.open = true; },
  quiet: (q) => { H.open = true; H.msgs = [{ me: true, t: q }, card(answer(q))]; }, close: () => { stop(); H.open = false; H.msgs = []; } };
