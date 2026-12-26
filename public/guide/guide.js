// The guide: one character who explains every demo in the same way.
//
// Each demo gives it a script (what she says) and a stage (what happens on
// screen). The six steps, the box, the line, the subtitles and the buttons are
// the same everywhere, so a visitor only learns them once.
//
//   const guide = createGuide({
//     id: 'corva',                     // remembers who has seen the opening card
//     base: '/corva/guide/',            // script.json and the recordings
//     kicker, sentence,                // the opening card
//     stage: { what: [line, line], problem: [...], ... },
//     prepare: async () => true,       // get the demo ready; false = page reloads
//     onSkip: () => {},                // the visitor explores alone
//     onStart, onEnd: (how) => {},     // how: 'try' | 'exit' | a key from `more`
//     more: [{ key, label } | { href, label }],   // extra links at the end
//     live: () => string,              // real data for "Under the hood"
//     uncounted: true,                 // a second screen of the same visitor
//     steps: [[id, title], ...],       // its own chapters instead of the six steps
//     hood: false,                     // no "Under the hood" tab: she says it all herself
//     watch: true,                     // a story to watch: no exploring, chapters can be clicked
//   });
//
// guide.welcome() shows the opening card on a first visit.
//
// A stage line is { enter, during, point, round, tick, wait }:
//   enter  runs before she speaks, `during` while she speaks. Both get
//          { first, sleep }; `first` is false when the visitor went back.
//   point  () => Element she draws a line around
//   round  a circle this many pixels wide, for a spot on a map
//   tick   (u) => {} on every frame, u from 0 to 1 while she speaks the line
//   wait   { done: () => bool, press: () => void }: the visitor has to click the
//          thing in the line. `press` does it for them.
//
// Sound is recorded in advance (tools/guide-voice) and only loads after the
// visitor asks for the guide. Without sound the subtitles keep the same rhythm,
// a little slower, and every step waits for Next.
import { portrait } from './portrait.js';

export const STEPS = [
  ['what', 'What this is'], ['problem', 'The problem'], ['does', 'What the system does'],
  ['decide', 'A person decides'], ['result', 'The result'], ['yours', 'Your turn'],
];
const VOICE = 'sophie';
const SILENT_PACE = 0.8;   // subtitles without sound run at 80% speed
const GAP = 450;           // a breath between lines
// The demo's own top bar. It always works, also while she talks: its links
// leave the page, its buttons end the guide first.
const BAR = 'header.top, .home, .fg-meet';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// The only place that writes HTML. Atlas allows no other (Trusted Types), and
// everything that isn't written here goes through esc() first.
const policy = globalThis.trustedTypes?.createPolicy('guide', { createHTML: (s) => s });
const fill = (e, html) => { e.innerHTML = policy ? policy.createHTML(html) : html; return e; };
const make = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; return fill(e, html); };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
const I = {
  play: '<path d="M4.5 2.8v10.4L13 8z" fill="currentColor"/>',
  pause: '<path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor"/>',
  sound: '<path d="M2.5 6v4h2.6L8.5 13V3L5.1 6z" fill="currentColor"/><path d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.6 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  mute: '<path d="M2.5 6v4h2.6L8.5 13V3L5.1 6z" fill="currentColor"/><path d="m11 6 3.6 4M14.6 6 11 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  code: '<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5l3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
};
const icon = (n) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${I[n]}</svg>`;

export function createGuide(cfg) {
  const steps = cfg.steps || STEPS;
  let run = null, card = null, data = null;
  // Daily totals of who opens and finishes, without knowing who. A blocker may
  // refuse the file, and the guide must work just the same.
  const totals = cfg.uncounted ? Promise.resolve() : import('/js/tally.js').catch(() => {});
  const tally = (did) => totals.then((t) => t?.tally(cfg.id, did));
  totals.then((t) => t?.opened(cfg.id, cfg.base.replace(/guide\/$/, '')));
  const qs = new URLSearchParams(location.search);

  // One audio element for everything: phones only let an element play later if
  // it already played during a tap.
  const audio = new Audio();
  audio.preload = 'auto';
  // On a computer with no speakers the browser may never answer. She then starts
  // without sound instead of not at all.
  const unlock = () => {
    audio.src = '/guide/silence.mp3';
    return Promise.race([audio.play().then(() => true, () => false), new Promise((r) => { setTimeout(r, 4000, false); })]);
  };

  const bubble = make('fg-bubble', `<span class="fg-face">${portrait()}</span><span>Show me around</span>`, 'button');
  bubble.onclick = () => start();
  document.body.append(bubble);
  // The link in the demo's own top bar, for people who explore alone.
  document.querySelector('.fg-meet')?.addEventListener('click', () => tally('talk'));

  async function load() {
    if (data) return;
    const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
    const [script, v] = await Promise.all([get(cfg.base + 'script.json'), get(`${cfg.base}${VOICE}/voice.json`)]);
    data = { script, voice: v.lines };
  }
  const clip = (key) => `${cfg.base}${VOICE}/${key}.mp3?v=${data.voice[key].hash}`;

  const saw = () => store(`guide-seen-${cfg.id}`, '1');
  // True when the card is up.
  function welcome() { if (store(`guide-seen-${cfg.id}`)) return false; open(); return true; }

  // ---------- opening card ----------
  function open({ again = false } = {}) {
    if (card || run) return;
    card = make('fg-cardwrap', `<div class="fg-card" role="dialog" aria-labelledby="fg-s">
      <span class="fg-face big">${portrait()}</span><span class="fg-kick">${esc(cfg.kicker)}</span>
      <p id="fg-s">${again ? 'Ready when you are.' : cfg.sentence}</p>
      <button class="fg-go">${icon('play')}Show me around</button><small>${esc(cfg.length || 'One minute, with sound and subtitles')}</small>
      ${cfg.watch ? '' : '<button class="fg-alone">Explore alone</button>'}</div>`);
    document.body.append(card);
    bubble.hidden = true;
    const close = () => { card?.remove(); card = null; removeEventListener('keydown', key); removeEventListener('click', bar, true); };
    const alone = () => { tally('alone'); close(); bubble.hidden = false; saw(); cfg.onSkip?.(); };
    const key = (e) => { if (e.key === 'Escape' && !cfg.watch) alone(); };
    const bar = (e) => { if (e.target.closest?.(BAR) && e.target.closest('button')) alone(); };
    addEventListener('keydown', key); addEventListener('click', bar, true);
    card.querySelector('.fg-go').onclick = () => { close(); start(); };
    if (!cfg.watch) card.querySelector('.fg-alone').onclick = alone;
    card.querySelector('.fg-go').focus({ preventScroll: true, focusVisible: false });
  }

  // ---------- the guide itself ----------
  // `fromTap` is false when the page reloaded itself first. Browsers may then
  // refuse sound, so the visitor gets the button once more.
  async function start({ fromTap = true } = {}) {
    if (run) return;
    const R = run = {};
    bubble.hidden = true;
    const ok = await unlock();
    if (!ok && !fromTap) { run = null; return open({ again: true }); }
    if (cfg.prepare && !(await cfg.prepare())) return;
    try { await load(); } catch { run = null; bubble.hidden = false; return; }
    if (run !== R) return;
    begin(ok);
  }

  function begin(canPlay) {
    tally('tour');
    const lines = steps.flatMap(([id, title], step) => data.script.steps[id].lines.map((text, i, all) => ({
      key: `${id}-${i + 1}`, id, title, step, text, last: i === all.length - 1, act: cfg.stage[id]?.[i] || {},
    })));
    const T = {
      i: -1, token: 0, t: 0, phase: 'enter', paused: false, hood: false, sound: canPlay && store('guide-sound') !== 'off',
      seen: new Set(), acting: null, fast: false, last: performance.now(), over: false, rest: 0, playing: false,
    };
    run = T;

    const box = make('fg-box', `
      <div class="fg-hood" id="fg-hood" hidden></div>
      <div class="fg-main">
        <span class="fg-face">${portrait()}</span>
        <div class="fg-body">
          <div class="fg-top"><ol class="fg-dots" aria-hidden="true">${steps.map(([, t], k) => (cfg.watch ? `<li><i></i><button data-c="step" data-k="${k}" title="${esc(t)}" tabindex="-1"></button></li>` : '<li><i></i></li>')).join('')}</ol><span class="fg-step"></span></div>
          <p class="fg-sub"></p>
        </div>
        <button class="fg-x" aria-label="Close the guide">×</button>
      </div>
      <div class="fg-ctl">
        <button data-c="back">Back</button><button data-c="pause" class="fg-ico"></button><button data-c="sound" class="fg-ico"></button>
        <span class="fg-gap"></span>
        ${cfg.hood === false ? '' : `<button data-c="hood" class="fg-tab" aria-expanded="false" aria-controls="fg-hood">${icon('code')}<span>Under the hood</span></button>`}
        <button data-c="next" class="fg-next">Next</button>
      </div>
      <div class="fg-end" hidden>${cfg.watch ? '<button data-c="again" class="fg-next">Watch again</button>' : '<button data-c="try" class="fg-next">Try it yourself</button><button data-c="again">Watch again</button>'}
        ${(cfg.more || []).map((m) => (m.href ? `<a href="${esc(m.href)}">${esc(m.label)}</a>` : `<button data-c="more" data-k="${esc(m.key)}">${esc(m.label)}</button>`)).join('')}
        <a class="fg-talk" href="/?from=${esc(cfg.id)}#contact">Talk to Luca</a></div>`);
    box.querySelector('.fg-talk').onclick = () => tally('talk');
    box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Guide');
    const spot = make('fg-spot', `<svg aria-hidden="true">${'<path pathLength="1"/>'.repeat(4)}</svg>`), strokes = [...spot.querySelectorAll('path')];
    document.body.append(spot, box);
    document.body.classList.add('guiding');
    const $ = (s) => box.querySelector(s);
    const sub = $('.fg-sub'), hood = $('.fg-hood');
    // The demo keeps clear of the box: its height is a CSS variable. The hood
    // opens over the page, so it doesn't push anything around.
    const size = () => document.documentElement.style.setProperty('--guide-h', `${Math.round(innerHeight - box.offsetTop)}px`);
    const ro = new ResizeObserver(size); ro.observe(box); addEventListener('resize', size);

    const L = () => lines[T.i], V = () => data.voice[L().key];
    const target = () => { try { return L()?.act.point?.() || null; } catch { return null; } };
    const waiting = () => T.phase === 'wait';
    const sleep = (ms) => new Promise((res) => {
      if (T.fast || T.over) return res();
      const at = performance.now() + ms, h = setInterval(() => { if (T.fast || T.over || performance.now() >= at) { clearInterval(h); res(); } }, 30);
    });
    const act = async (fn, first) => { try { await fn?.({ first, sleep }); } catch (e) { console.warn('guide', e); } };

    async function go(i) {
      if (T.over || i < 0) return;
      const token = ++T.token;
      quiet();
      if (T.acting) { T.fast = true; await T.acting; T.fast = false; if (token !== T.token || T.over) return; }
      if (i >= lines.length) return;
      T.i = i; T.t = 0; T.phase = 'enter'; T.paused = false; T.shown = -1; T.toDo = false;
      const l = L(), first = !T.seen.has(i);
      T.seen.add(i);
      fill(sub, l.text.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' '));
      sub.toggleAttribute('data-new', true); void sub.offsetWidth; sub.removeAttribute('data-new');
      fill($('.fg-step'), `<b>${l.step + 1} of ${steps.length}</b> ${l.title}`);
      box.querySelectorAll('.fg-dots li').forEach((d, k) => { d.className = k < l.step ? 'done' : k === l.step ? 'on' : ''; });
      if (T.hood) drawHood();
      buttons();
      preload(i + 1);
      // A visitor who skips ahead still gets everything this line does, only
      // at once, so the next line finds the demo as it should be.
      const doing = T.acting = (async () => {
        await act(l.act.enter, first);
        if (T.over) return;
        if (token === T.token) {
          T.toDo = !!l.act.wait && !l.act.wait.done();
          aim();
          T.phase = 'say'; T.last = performance.now();
          if (T.sound && !T.paused && !T.hood) voiceOn();
        }
        await act(l.act.during, first);
      })();
      await doing;
      if (T.acting === doing) T.acting = null;
    }

    function finish() { T.phase = 'end'; tally('end'); buttons(); }

    // Her words are over: move on, or wait for the visitor.
    function spoken() {
      const l = L();
      if (l.act.wait && !l.act.wait.done()) { T.phase = 'wait'; buttons(); return; }
      if (T.i === lines.length - 1) { finish(); return; }
      if (!T.sound && l.last) { T.phase = 'read'; buttons(); return; }
      T.phase = 'gap'; T.rest = GAP;
    }

    function frame(now) {
      if (T.over) return;
      requestAnimationFrame(frame);
      const dt = Math.min(100, now - T.last), idle = T.paused || T.hood;
      T.last = now;
      track();
      if (T.i < 0) return;
      const v = V();
      // The visitor did what she asked, maybe before she finished asking.
      if (T.toDo && L().act.wait.done()) { T.toDo = false; return void go(T.i + 1); }
      if (T.phase === 'say' && !idle) {
        // The sound's own clock moves in small jumps, and everything on screen follows
        // T.t. So it runs evenly, and is only pulled gently towards the sound.
        if (T.playing) {
          const off = audio.currentTime - T.t;
          if (off > 0.3) T.t = audio.currentTime; else if (off > -0.3) T.t += (dt / 1000) * (1 + Math.max(-0.4, Math.min(0.4, off * 2)));
        }
        else if (!T.loading) T.t += (dt / 1000) * (T.sound ? 1 : SILENT_PACE);
        if (audio.ended && T.playing) T.t = v.dur;
        if (T.t >= v.dur) spoken();
      } else if (T.phase === 'gap' && !idle && !T.acting) {
        T.rest -= dt; if (T.rest <= 0) return void go(T.i + 1);
      }
      let n = 0; while (n < v.words.length && v.words[n] <= T.t + 0.04) n++;
      if (T.phase !== 'say' && T.phase !== 'enter') n = v.words.length;
      if (n !== T.shown) { T.shown = n; [...sub.children].forEach((s, k) => { s.className = k < n - 1 ? 'said' : k === n - 1 ? (T.phase === 'say' ? 'now' : 'said') : ''; }); }
      const p = Math.min(1, T.phase === 'say' ? T.t / v.dur : T.phase === 'enter' ? 0 : 1);
      L().act.tick?.(p);
      const group = lines.filter((x) => x.step === L().step), at = group.indexOf(L());
      const bar = box.querySelector('.fg-dots li.on i'); if (bar) bar.style.width = `${((at + p) / group.length) * 100}%`;
    }

    // ---------- sound ----------
    function preload(i) { const l = lines[i]; if (T.sound && l) fetch(clip(l.key)).catch(() => {}); }
    function quiet() { T.playing = false; T.loading = false; audio.pause(); }
    function voiceOn() {
      const token = T.token, src = new URL(clip(L().key), location.href).href;
      if (audio.src !== src) audio.src = src;
      try { audio.currentTime = T.t; } catch { /* not loaded yet, starts at 0 */ }
      T.loading = true;
      // If the sound is slow to arrive, the subtitles go on without it.
      const late = setTimeout(() => { if (token === T.token && T.loading) { T.loading = false; audio.pause(); } }, 4000);
      audio.play().then(() => {
        clearTimeout(late);
        if (token !== T.token || T.over || !T.loading) return void (T.playing || audio.pause());
        T.loading = false;
        if (T.paused || T.hood || !T.sound) audio.pause(); else T.playing = true;
      }, (e) => {
        clearTimeout(late);
        if (token !== T.token || e.name === 'AbortError') return;
        T.loading = false; T.sound = false; buttons();   // no sound here: subtitles only
      });
    }
    const hush = () => { if (T.paused || T.hood || !T.sound) quiet(); else if (T.phase === 'say') voiceOn(); buttons(); };

    // ---------- the line ----------
    // The part of an element that is really on screen, not what a scrolling
    // panel cuts off.
    function seen(el) {
      if (!el) return null;
      let { left, top, right, bottom } = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === 'visible') continue;
        const r = p.getBoundingClientRect();
        left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
      }
      return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    }
    function track() {
      const el = T.phase === 'enter' ? null : target(), r = seen(el), d = L()?.act.round;
      if (!r?.width && !(r && d)) { spot.classList.remove('on'); return; }
      const pad = 6, floor = innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--guide-h')) || 0) - 4;
      let x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(innerWidth - 4, r.right + pad) - x, h = Math.max(0, Math.min(floor, r.bottom + pad) - y);
      if (d) { x = (r.left + r.right - d) / 2; y = (r.top + r.bottom - d) / 2; w = h = d; }
      spot.style.transform = `translate(${x}px,${y}px)`;
      const key = `${w} ${h}`;
      if (key !== T.drawn) { T.drawn = key; outline(w, h, d ? d / 2 : corner(el) + pad); }
      spot.classList.add('on'); spot.classList.toggle('press', waiting());
    }
    // The line follows the thing's own corners.
    function corner(el) {
      const c = getComputedStyle(el).borderTopLeftRadius, n = parseFloat(c) || 0;
      return c.includes('%') ? (n / 100) * Math.min(el.offsetWidth, el.offsetHeight) : n;
    }
    // Two halves, from the middle of the bottom edge, where she is, to the top.
    function outline(w, h, round) {
      const c = Math.max(0, Math.min(round, w / 2, h / 2)), m = w / 2;
      Object.assign(spot.style, { width: `${w}px`, height: `${h}px`, borderRadius: `${c}px` });
      strokes.forEach((p, i) => {   // left and right in dark, then both in white just inside it
        const o = i < 2 ? 0 : 1, q = Math.max(0, c - o), right = i % 2, side = right ? w - o : o, turn = right ? w - o - q : o + q, sweep = 1 - right, over = right ? -0.5 : 0.5;   // the ends overlap, so no gap shows
        p.setAttribute('d', `M${m + over} ${h - o}H${turn}A${q} ${q} 0 0 ${sweep} ${side} ${h - o - q}V${o + q}A${q} ${q} 0 0 ${sweep} ${turn} ${o}H${m + over}`);
      });
    }
    // A new place: the line is drawn again. The same place: it stays as it is.
    function aim() {
      const r = seen(target()), at = r && [r.left, r.top, r.width, r.height];
      if (at && T.at?.every((v, k) => Math.abs(v - at[k]) < 8)) return;
      T.at = at; T.drawn = '';
      spot.classList.add('fresh'); spot.classList.remove('on'); void spot.offsetWidth; spot.classList.remove('fresh');
    }

    // ---------- buttons ----------
    function buttons() {
      const end = T.phase === 'end', l = L();
      $('.fg-ctl').hidden = end; $('.fg-end').hidden = !end;
      if (end) $('.fg-end .fg-next').focus({ preventScroll: true, focusVisible: false });
      $('[data-c=back]').disabled = T.i <= 0;
      const p = $('[data-c=pause]'), s = $('[data-c=sound]'), n = $('.fg-ctl .fg-next');
      fill(p, icon(T.paused ? 'play' : 'pause')); p.setAttribute('aria-label', T.paused ? 'Play' : 'Pause');
      fill(s, icon(T.sound ? 'sound' : 'mute')); s.setAttribute('aria-label', T.sound ? 'Turn sound off' : 'Turn sound on');
      n.textContent = l?.act.wait && !l.act.wait.done() ? 'Do it for me' : 'Next';
      n.classList.toggle('ask', T.phase === 'read');
      box.classList.toggle('paused', T.paused);
      $('[data-c=hood]')?.setAttribute('aria-expanded', T.hood);
      // With sound off, a screen reader reads the subtitles instead.
      sub.setAttribute('aria-live', T.sound ? 'off' : 'polite');
    }
    function drawHood() {
      const s = data.script.steps[L().id];
      let raw = ''; try { raw = cfg.live?.(L().id) || ''; } catch { /* nothing yet */ }
      fill(hood, `<div class="fg-hh"><span>under-the-hood / ${L().id}</span><span class="fg-files">${esc(s.files || '')}</span></div><p>${esc(s.hood)}</p>${raw ? `<pre>${esc(raw)}</pre>` : ''}${cfg.built ? `<a href="${esc(cfg.built)}">How it's built →</a>` : ''}`);
    }
    function toggleHood(on = !T.hood) { T.hood = on; if (on) drawHood(); hood.hidden = !on; hush(); }
    async function next() {
      if (T.hood) toggleHood(false);
      const w = L()?.act.wait;
      if (w && !w.done()) {
        // Her click for them. The step's own actions have to be finished first.
        const token = T.token;
        if (T.acting) { T.fast = true; await T.acting; T.fast = false; if (token !== T.token) return; }
        return w.press();   // the frame loop sees it's done once she stops
      }
      // Skipping the last line ends it. She doesn't start it again.
      if (T.i === lines.length - 1) { T.token++; quiet(); finish(); return; }
      go(T.i + 1);
    }
    const back = () => { if (T.hood) toggleHood(false); go(T.i - 1); };
    const pause = () => { if (T.phase === 'end') return; T.paused = !T.paused; hush(); };

    async function leave(how) {
      if (T.over) return;
      T.over = true; T.token++; quiet();
      removeEventListener('keydown', key, true); removeEventListener('resize', size); document.removeEventListener('visibilitychange', hidden);
      for (const t of ['pointerdown', 'mousedown', 'click']) removeEventListener(t, guard, true);
      ro.disconnect(); box.remove(); spot.remove();
      document.body.classList.remove('guiding');
      document.documentElement.style.removeProperty('--guide-h');
      await T.acting;
      run = null; bubble.hidden = false;
      if (how === 'again') return start();
      cfg.onEnd?.(how);
    }

    box.onclick = (e) => {
      const b = e.target.closest('[data-c],.fg-x'); if (!b) return;
      const c = b.dataset.c;
      if (!c) leave('exit');
      else if (c === 'next') next(); else if (c === 'back') back(); else if (c === 'pause') pause(); else if (c === 'hood') toggleHood();
      else if (c === 'step') { if (T.hood) toggleHood(false); go(lines.findIndex((l) => l.step === +b.dataset.k)); }
      else if (c === 'sound') { T.sound = !T.sound; store('guide-sound', T.sound ? 'on' : 'off'); if (T.sound && T.phase === 'read') return go(T.i + 1); hush(); }
      else leave(c === 'more' ? b.dataset.k : c);
    };

    // The page behind is for looking at. Only the top bar can be clicked, and
    // the thing in the line when she asks for it.
    const guard = (e) => {
      if (!e.isTrusted || box.contains(e.target) || e.target.closest?.('[data-fg-free]')) return; // a demo can free a button of its own
      if (L()?.act.wait && !T.acting && target()?.contains(e.target)) return;
      if (e.target.closest?.(BAR)) {
        const b = e.target.closest('a,button');
        if (b?.tagName === 'A' || (b && e.type !== 'click')) return;
        // The demo has to be back in order before the button does its work.
        if (b) { e.preventDefault(); e.stopPropagation(); leave('exit').then(() => b.click()); return; }
      }
      e.preventDefault(); e.stopPropagation();
      if (e.type === 'click') { box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge'); }
    };
    for (const t of ['pointerdown', 'mousedown', 'click']) addEventListener(t, guard, true);
    const key = (e) => {
      const typing = e.target.closest?.('input,textarea,select'), onButton = e.target.closest?.('button,a');
      if (e.key === 'Escape') { e.stopPropagation(); if (T.hood) toggleHood(false); else leave('exit'); return; }
      if (typing) return;
      e.stopPropagation();   // the demo's own shortcuts rest meanwhile
      if (e.key === 'ArrowRight') { e.preventDefault(); if (T.phase !== 'end') next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
      else if (e.key === ' ' && !onButton) { e.preventDefault(); pause(); }
    };
    addEventListener('keydown', key, true);
    const hidden = () => { if (document.hidden && !T.paused && T.phase !== 'end') pause(); };
    document.addEventListener('visibilitychange', hidden);

    size();
    saw();
    cfg.onStart?.();
    box.tabIndex = -1; box.focus({ preventScroll: true });
    go(0);
    requestAnimationFrame(frame);
    if (qs.has('debug')) window.__guide = { T, lines, audio, go, next };
  }

  return { welcome, open, start, active: () => !!run };
}
