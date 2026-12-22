// The guided tour: an opening card, then up to six steps shown one at a time
// with the rest of the page dimmed, a caption bar at the bottom, and an end
// card. Keys: ← → move, Space pauses, Esc leaves. Each step is
//   { title, line, why, target: () => Element|null, enter: async ({ first, sleep }) => {}, ms }
// `enter` runs the step's actions the first time and only restores the view
// when the visitor goes back to it.
import { esc } from './data.js';

const DWELL = 8000;

export function openingCard({ kicker, sentence, primary, secondary, onPrimary, onSecondary }) {
  const o = document.createElement('div');
  o.className = 'gt-tcard-wrap';
  o.innerHTML = `<div class="gt-tcard" role="dialog" aria-modal="true" aria-label="${esc(primary)}">
    <span class="gt-tkick">${esc(kicker)}</span>
    <p class="gt-tsent">${sentence}</p>
    <button class="gt-tbig" id="tgo"><svg viewBox="0 0 16 16" width="13" height="13"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>${esc(primary)}</button>
    <button class="gt-tlink" id="tskip">${esc(secondary)}</button></div>`;
  document.body.appendChild(o);
  const close = () => { o.remove(); removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') { close(); onSecondary?.(); } };
  addEventListener('keydown', key);
  o.querySelector('#tgo').onclick = () => { close(); onPrimary(); };
  o.querySelector('#tskip').onclick = () => { close(); onSecondary?.(); };
  o.querySelector('#tgo').focus();
  return close;
}

export function runTour({ steps, outro, onEnd }) {
  const T = { i: -1, paused: false, busy: false, done: new Set(), token: 0, left: 0, last: 0, raf: 0, ended: false, queued: 0 };
  document.body.classList.add('touring');
  const block = Object.assign(document.createElement('div'), { className: 'gt-tblock' });
  const spot = Object.assign(document.createElement('div'), { className: 'gt-tspot' });
  const bar = document.createElement('div');
  bar.className = 'gt-tbar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Guided tour'); bar.setAttribute('aria-live', 'polite');
  bar.innerHTML = `<div class="gt-tprog"><i></i></div><button class="gt-tx" aria-label="Leave the tour">×</button>
    <div class="gt-thead"><span class="gt-tn"></span><b class="gt-tt"></b></div><p class="gt-tl"></p><p class="gt-tw"></p>
    <div class="gt-tctl"><button data-c="back">← Back</button><button data-c="pause">Pause</button><span></span><button data-c="next" class="gt-pri">Next →</button></div>`;
  document.body.append(block, spot, bar);
  const $ = (s) => bar.querySelector(s);

  const sleep = (ms) => { const tk = T.token; return new Promise((res, rej) => setTimeout(() => (tk === T.token && !T.ended ? res() : rej(new Error('moved'))), ms)); };

  async function go(i) {
    if (T.ended) return;
    if (i >= steps.length) return finish();
    if (i < 0) i = 0;
    if (T.busy) { T.queued = i - T.i; return; } // wait for the step's actions, then move
    T.i = i; T.token++; T.left = steps[i].ms || DWELL; T.queued = 0;
    const s = steps[i];
    $('.gt-tn').textContent = `${i + 1}/${steps.length}`;
    $('.gt-tt').textContent = s.title; $('.gt-tl').textContent = s.line; $('.gt-tw').textContent = s.why;
    $('[data-c=back]').disabled = i === 0;
    $('[data-c=next]').textContent = i === steps.length - 1 ? 'Finish' : 'Next →';
    $('.gt-tprog i').style.width = '0%';
    bar.classList.remove('gt-tin'); void bar.offsetWidth; bar.classList.add('gt-tin');
    const first = !T.done.has(i);
    T.busy = true; bar.classList.add('gt-busy');
    const t0 = performance.now();
    try { await s.enter({ first, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }); } catch { /* keep going */ }
    T.done.add(i); T.busy = false; bar.classList.remove('gt-busy');
    if (T.ended) return;
    if (T.queued) return go(T.i + T.queued);
    // Time spent on the actions counts towards the step, but the caption
    // always stays up for at least a few seconds after they finish.
    T.left = Math.max(3500, (s.ms || DWELL) - (performance.now() - t0));
    T.total = T.left; T.last = performance.now();
  }
  function tick(now) {
    if (T.ended) return;
    const s = steps[T.i];
    const el = s && s.target?.();
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) { spot.style.opacity = 1; Object.assign(spot.style, { left: r.left - 8 + 'px', top: r.top - 8 + 'px', width: r.width + 16 + 'px', height: r.height + 16 + 'px' }); }
    } else spot.style.opacity = 0;
    if (!T.busy && T.total && !T.paused) {
      T.left -= now - T.last;
      $('.gt-tprog i').style.width = Math.min(100, 100 * (1 - T.left / T.total)) + '%';
      if (T.left <= 0) { T.total = 0; go(T.i + 1); }
    }
    T.last = now;
    T.raf = requestAnimationFrame(tick);
  }
  function setPause(p) { T.paused = p; $('[data-c=pause]').textContent = p ? 'Play' : 'Pause'; bar.classList.toggle('gt-paused', p); }
  function finish() {
    cleanup();
    const o = document.createElement('div');
    o.className = 'gt-tcard-wrap';
    o.innerHTML = `<div class="gt-tcard gt-end" role="dialog" aria-modal="true" aria-label="Tour finished"><span class="gt-tkick">You saw:</span>
      <ul>${outro.ticks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <button class="gt-tbig" id="ttry">Try it yourself</button>
      <div class="gt-tlinks"><a href="/demo/how-its-built/">How it's built</a><button class="gt-tlink" id="tfull">Full story</button></div></div>`;
    document.body.appendChild(o);
    const close = () => { o.remove(); removeEventListener('keydown', k); };
    const k = (e) => { if (e.key === 'Escape') { close(); onEnd?.('try'); } };
    addEventListener('keydown', k);
    o.querySelector('#ttry').onclick = () => { close(); onEnd?.('try'); };
    o.querySelector('#tfull').onclick = () => { close(); onEnd?.('full'); };
    o.querySelector('#ttry').focus();
  }
  function cleanup() {
    T.ended = true; T.token++;
    cancelAnimationFrame(T.raf);
    block.remove(); spot.remove(); bar.remove();
    document.body.classList.remove('touring');
    removeEventListener('keydown', key);
  }
  function exit() { cleanup(); onEnd?.('exit'); }
  const key = (e) => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(T.i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(T.i - 1); }
    else if (e.key === ' ') { e.preventDefault(); setPause(!T.paused); }
    else if (e.key === 'Escape') exit();
  };
  addEventListener('keydown', key);
  bar.querySelector('.gt-tx').onclick = exit;
  bar.querySelector('.gt-tctl').onclick = (e) => {
    const c = e.target.closest('button')?.dataset.c;
    if (c === 'next') go(T.i + 1); else if (c === 'back') go(T.i - 1); else if (c === 'pause') setPause(!T.paused);
  };
  block.onclick = () => setPause(!T.paused);
  T.raf = requestAnimationFrame(tick);
  go(0);
  return { exit };
}
