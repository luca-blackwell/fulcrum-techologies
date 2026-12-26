// "How it works": every card of the demo on one page, playing by itself. Each
// one loops over its own minutes of the night. Nothing to set, nothing to press.

import { loadTerrain } from '../js/terrain.js';
import { mode } from '../js/vision.js';
import { run } from '../js/engine.js';
import { CARDS, mountCard, forecast, loadAI, sealTonight, paintCode } from '../js/how.js';
import { load } from '../js/live.js';
import * as Air from '../js/flightview.js';
import { WebGLRenderer } from '../js/vendor/three.module.min.js';
import { esc } from '../js/util.js';
import { GROUPS, DEEP } from './deep.js';

const LOOP = 14000; // ms for one pass
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

for (const [id, title, cards] of GROUPS) {
  const s = document.createElement('section');
  s.className = 'group wrap'; s.id = id;
  s.innerHTML = `<h2>${esc(title)}</h2>` + cards.map(c => {
    const D = DEEP[c];
    return `<article class="how" id="${c}"><div class="card" data-card="${c}"></div><div class="deep">
      <p class="build"><b>How we build it.</b> ${esc(D.build)} ${esc(CARDS[c].real)}</p>
      ${D.train ? `<p class="build"><b>How we train it.</b> ${esc(D.train)}</p>` : ''}
      ${D.py ? `<div class="code"><span>train.py</span><pre tabindex="0">${paintCode(D.py)}</pre></div>` : ''}
    </div></article>`;
  }).join('');
  document.getElementById('parts').append(s);
}

load().catch(() => {}); // the live cards wait for it by themselves
Air.prepare(); await Air.peopleReady();
mode.live = true; // here the networks really run
await Promise.all([loadTerrain(), loadAI()]);
run();
forecast();
sealTonight(CARDS.seal.span[1]);
const seen = new IntersectionObserver(L => L.forEach(e => { e.target._on = e.isIntersecting; }), { rootMargin: '120px' });
const cards = [...document.querySelectorAll('[data-card]')].map(el => {
  const c = mountCard(el, el.dataset.card, { long: true });
  seen.observe(el);
  return { el, c, span: CARDS[el.dataset.card].span };
});
// The guard's phone shows the drone's camera, drawn here in a small picture of its own.
let eye = null;
function camera(t, now) {
  if (eye === false) return;
  try {
    if (!eye) { eye = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); eye.setSize(390, 288, false); }
    Air.drawNight(eye, t, 390, 288, now, true).render();
    Air.setPicture({ cv: eye.domElement, x: 0, y: 0, w: 390, h: 288 });
  } catch { eye = false; }
}
let drawn = 0, mapped = false;
(function frame(now) {
  requestAnimationFrame(frame);
  if (now - drawn < 33) return;
  drawn = now;
  const u = still ? 0.7 : Math.min(1, (now % LOOP) / LOOP * 1.15); // rests a moment at the end
  if (!mapped) mapped = Air.more(12, 110);
  for (const { el, c, span } of cards) {
    if (!el._on) continue;
    const t = span[0] + (span[1] - span[0]) * u;
    if (el.dataset.card === 'guard') camera(t, now);
    c.draw(t, u, now);
  }
})(performance.now());
