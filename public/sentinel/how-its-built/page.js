// "How it works": every card of the demo on one page, playing by itself. Each
// one loops over its own minutes of the night. Nothing to set, nothing to press.

import { loadTerrain } from '../js/terrain.js';
import { run } from '../js/engine.js';
import { CARDS, mountCard, forecast, loadAI, sealTonight, paintCode, plain } from '../js/how.js';
import { tex } from '../js/tex.js';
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
      ${D.math.map(([m, p]) => `<div class="math">${tex(m)}<p>${esc(p)}</p></div>`).join('')}
      ${D.code.length ? `<div class="code"><span>${esc(CARDS[c].file)}, running on this page</span><pre tabindex="0">${paintCode(D.code.map(plain).join('\n\n'))}</pre></div>` : ''}
      <p class="build"><b>In a full system.</b> ${esc(D.build)} ${esc(CARDS[c].real)}</p>
    </div></article>`;
  }).join('');
  document.getElementById('parts').append(s);
}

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
let drawn = 0;
(function frame(now) {
  requestAnimationFrame(frame);
  if (now - drawn < 33) return;
  drawn = now;
  const u = still ? 0.7 : Math.min(1, (now % LOOP) / LOOP * 1.15); // rests a moment at the end
  for (const { el, c, span } of cards) if (el._on) c.draw(span[0] + (span[1] - span[0]) * u, u, now);
})(performance.now());
