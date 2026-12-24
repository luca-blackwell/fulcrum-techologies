// Two panels: the person at the plant (how the face check works, with a match
// line to move) and the AI helpers, ten small tools to open and try. The sums
// are in faces.js, intruder.js and helpers.js; this file only shows them.

import { S, SIM, audit, setPanel } from './main.js';
import { PEOPLE, STRANGER, NEED, LIVE, check, errors, seen, turnShift, drawFace, CHECKS } from './faces.js';
import { WALKS, ALARM, behavior } from './intruder.js';
import * as H from './helpers.js';
import { drawFeed } from './feeds.js';
import { IGNITE_T } from './fire.js';
import { FENCE, STAFF } from './world.js';
import { ownCamera } from './owncam.js';
import { esc, clock } from './util.js';

const pill = (txt, c = '') => `<span class="pill ${c}"><i></i>${esc(txt)}</span>`;
const tech = (title, html) => `<details class="tech"><summary>${esc(title)}</summary><div>${html}</div></details>`;
const seg = (name, list, on) => `<div class="seg wrap" data-seg="${name}">${list.map(([k, n]) => `<button data-v="${k}" class="${k === on ? 'on' : ''}">${esc(n)}</button>`).join('')}</div>`;
const onSeg = (el, name, fn) => { const s = el.querySelector(`[data-seg=${name}]`); s.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }; };
const setHtml = (el, h) => { if (el && el._h !== h) { el.innerHTML = h; el._h = h; } };
// Canvas sized for the screen; draws in the w x h it was asked for.
function board(cv, w, h) { const k = Math.min(2, devicePixelRatio || 1); if (cv.width !== w * k) { cv.width = w * k; cv.height = h * k; } const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); return g; }

// ================= the person at the plant =================
const VISITS = {
  stranger: { name: 'The person tonight', shape: STRANGER, live: true, shot: 1, blur: 1.6 },
  staff: { name: 'R. Patel, staff', shape: PEOPLE[2].shape, live: true, shot: 5, blur: 1.2 },
  photo: { name: 'A photo of R. Patel', shape: PEOPLE[2].shape, live: false, shot: 2, blur: 1.2 },
};
let who = 'stranger', need = NEED;
export const personPanel = {
  title: 'Person at the plant', sub: 'How the system notices someone, and checks a face',
  plain: 'The face is compared only with staff who agreed to it. If it matches nobody, the system knows this is not staff. It never learns who the person is.',
  mount(el) {
    el.innerHTML = `<div data-live></div>
    <div class="sec">Try the face check</div>${seg('who', Object.entries(VISITS).map(([k, v]) => [k, v.name]), who)}
    <canvas class="ai-cv" data-face style="aspect-ratio:340/190"></canvas><div data-res></div>
    <div class="slider"><span>Match line</span><input type="range" id="need" min="30" max="95" value="${need * 100}" aria-label="Match line"><b></b></div><div data-err></div>
    <div class="sec">How it works</div>
    <ol class="how"><li><b>Find the face</b> and mark points on it: eyes, brows, nose, mouth, jaw.</li><li><b>Straighten it</b>, so a tilted head doesn't matter.</li><li><b>Turn it into 128 numbers.</b> Two pictures of one person give almost the same numbers.</li><li><b>Compare</b> with the numbers of the ${STAFF.length} staff who agreed.</li><li><b>Check it is alive.</b> People blink, and a real nose moves when the head turns. A photo is flat.</li><li><b>A person decides</b> what happens next.</li></ol>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px"><button class="btn pri sm" data-open="cam">Try it with your own camera</button><button class="btn sm" data-open="report">Read the police report</button></div>
    ${tech('For engineers', `<p>These faces are drawn: 24 shape numbers place 34 landmarks in 3D. After similarity alignment on the eyes, normalized coordinates go through a fixed random projection to a unit-length 128-D <b>embedding</b>, compared by <b>cosine similarity</b>. Production systems learn that projection with a deep network (ArcFace-style margin loss); the network on your own camera is one of those.</p><p style="margin-top:6px">This is <b>open-set 1:N identification</b>: "none of them" is a valid answer. The match line trades <b>false accept rate</b> against <b>false reject rate</b>. Liveness (<b>presentation attack detection</b>) uses blinks and motion parallax. An unknown person's numbers are dropped after the check; only the result is logged.</p>`)}`;
    onSeg(el, 'who', v => { who = v; this.result(el); });
    const n = el.querySelector('#need'); n.oninput = () => { need = n.value / 100; this.result(el); };
    this.result(el);
  },
  result(el) {
    const v = VISITS[who], r = check(seen(v.shape, v.blur, v.shot), need), e = errors(need), open = r.match && v.live;
    setHtml(el.querySelector('[data-res]'), `${r.scores.map(s => `<div class="cmp"><span>${esc(s.name)}</span><div class="bar ${s.score >= need ? '' : 'red'}"><i style="width:${Math.max(0, s.score) * 100}%"></i><u style="left:${need * 100}%"></u></div><b class="mono">${s.score.toFixed(2)}</b></div>`).join('')}
      <div class="row" style="margin-top:8px">${open ? pill('Door opens', 'green') : pill('Door stays locked', 'red')}<span class="t2">${!r.match ? 'Matches nobody on the list.' : v.live ? `Matches ${esc(r.best.name)}, and it is a live face.` : 'The face matches, but it is flat and never blinks.'}</span></div>`);
    el.querySelector('.slider b').textContent = need.toFixed(2);
    setHtml(el.querySelector('[data-err]'), `<p class="t2">Tested on ${e.n} drawn strangers and ${e.n} drawn staff: <b class="t1">${e.wrongIn}</b> strangers would match by mistake, and <b class="t1">${e.wrongOut}</b> staff would be turned away.</p>`);
  },
  frame(el) {
    const cv = el.querySelector('[data-face]'); if (!cv) return;
    const g = board(cv, 340, 190), v = VISITS[who], t = performance.now() / 1000, a = Math.sin(t * 1.1) * 0.25;
    g.fillStyle = '#17191c'; g.fillRect(0, 0, 340, 190);
    const blink = v.live && t % 3.1 < 0.14;
    if (!v.live) { g.save(); g.translate(100, 95); g.scale(Math.cos(a * 1.6), 1); g.fillStyle = '#d9d9d9'; g.fillRect(-72, -88, 144, 176); g.fillStyle = '#5a5d61'; g.fillRect(-64, -80, 128, 160); drawFace(g, v.shape, 0, 0, 56, { flat: true, dots: true, color: '#ffb547' }); g.restore(); }
    else drawFace(g, v.shape, 100, 95, 62, { turn: a, blink, dots: true, hide: who === 'stranger', color: who === 'stranger' ? '#ff8d84' : '#7cc4ff' });
    // the 128 numbers
    const list = (this._k === who ? this._l : (this._k = who, this._l = check(seen(v.shape, v.blur, v.shot)).list));
    list.forEach((q, i) => { const c = Math.max(-1, Math.min(1, q * 5)); g.fillStyle = c > 0 ? `rgba(124,196,255,${0.12 + c * 0.88})` : `rgba(255,181,71,${0.12 - c * 0.88})`; g.fillRect(206 + (i % 12) * 9.6, 32 + (i / 12 | 0) * 12, 8.4, 10.6); });
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '11px Inter, sans-serif'; g.fillText('The face as 128 numbers', 206, 22);
  },
  update(el) {
    const st = SIM.caseState("SEN-1044", S.t), t = S.t;
    const step = (at, text) => at != null && t >= at ? `<div class="ev"><time data-go="t:${at}" style="cursor:pointer">${clock(at, false)}</time><div><p>${text}</p></div></div>` : '';
    const has = k => { const e = SIM.events.find(x => x.case === 'SEN-1044' && x.kind === k); return e ? e.t : null; };
    setHtml(el.querySelector('[data-live]'), st ? `<div class="card"><div class="row"><b class="t1">Tonight</b><span class="sp"></span>${pill(st, st === 'Handed off' || st === 'Closed' ? 'green' : 'red')}</div>
      ${step(SIM.alarmAt, 'Noticed for how they walk, before they reach the fence.')}${step(has('climb'), 'Climbed the south fence.')}${step(has('face'), `Face check: closest score ${CHECKS.yard.best.score.toFixed(2)}, needs ${NEED.toFixed(2)}. Not staff.`)}${step(has('photo'), 'Held up a photo of a staff member. The door stayed locked.')}${step(SIM.heldAt, 'Stopped by guard team Bravo.')}${step(SIM.personGone, 'Left. Nobody stopped them.')}${step(has('share'), 'Report sent to the Sheriff.')}${step(SIM.policeAt, 'Sheriff unit 12 took over.')}
      <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-go="cam:C-4">Fence camera</button><button class="btn sm" data-go="cam:C-5">Door camera</button></div></div>`
      : `<div class="card"><p class="t2">Nobody is near the plant yet. It happens at 02:25.</p><button class="btn sm" data-go="t:${WALKS.person.from + 11}" style="margin-top:8px">Go there</button></div>`);
  },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (!b) return; S.helper = b.dataset.open; S.panel = null; setPanel('helpers'); });

// ================= the helpers =================
const gray = (cv) => { const { data, width: w, height: h } = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height), a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = data[i * 4]; return { a, w, h }; };
const camCanvas = () => { const c = document.createElement('canvas'); c.getContext('2d', { willReadFrequently: true }); return c; };
const shoot = (cv, id, t, opt = {}) => { const f = SIM.frames[Math.min(SIM.frames.length - 1, Math.max(0, Math.round(t * 4)))]; drawFeed(cv, id, t, f, { fireMin: f.fm, arr: SIM.arr, plain: true, ...opt }); return cv; };

const HELPERS = [
  { id: 'cam', name: 'Face check on your own camera', line: 'A real trained network looks at you. Nothing leaves your computer.', mount: el => ownCamera(el) },

  { id: 'photo', name: 'Catches a photo or a mask', line: 'Knows a flat picture and a still face from a living one.',
    mount(el) {
      let kind = 'photo', t0 = performance.now();
      el.innerHTML = `${seg('kind', [['live', 'A real person'], ['photo', 'A photo'], ['mask', 'A mask']], kind)}<canvas class="ai-cv" style="aspect-ratio:340/200"></canvas><div class="oc-r two"><div data-r="turn"><b>Nose moves when turning</b><span></span></div><div data-r="blink"><b>Blinks</b><span></span></div></div><p class="t2" data-say></p>
      ${tech('How it knows', '<p><b>Motion parallax.</b> The nose sticks out from the face, so it moves against the eyes when a head turns. On a photo every point lies in one plane, so an affine map explains all of the movement. <b>Blinks</b> are read from the eye aspect ratio. A mask has depth but its eyes never close.</p><p style="margin-top:6px">A realistic mask with cut-out eyes passes both tests. Real doors add a depth camera or a heat camera for that.</p>')}`;
      const cv = el.querySelector('canvas'); let P = PEOPLE[2].shape, blinks = 0, was = false, lo = 1, hi = -1;
      const reset = () => { t0 = performance.now(); blinks = 0; lo = 1; hi = -1; };
      onSeg(el, 'kind', v => { kind = v; reset(); });
      return () => {
        const g = board(cv, 340, 200), t = (performance.now() - t0) / 1000, a = Math.sin(t * 1.4) * 0.3, blink = kind === 'live' && t % 2.6 > 2.45;
        if (blink && !was) blinks++; was = blink; lo = Math.min(lo, a); hi = Math.max(hi, a);
        g.fillStyle = '#17191c'; g.fillRect(0, 0, 340, 200);
        if (kind === 'photo') { g.save(); g.translate(170, 100); g.scale(Math.cos(a * 1.8), 1); g.fillStyle = '#d9d9d9'; g.fillRect(-78, -94, 156, 188); g.fillStyle = '#5a5d61'; g.fillRect(-70, -86, 140, 172); drawFace(g, P, 0, 0, 60, { flat: true, dots: true, color: '#ffb547' }); g.restore(); }
        else { drawFace(g, P, 170, 100, 66, { turn: a, blink, dots: true, tone: kind === 'mask' ? 215 : 178 }); if (kind === 'mask') { g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(98, 92); g.lineTo(116, 90); g.moveTo(224, 90); g.lineTo(242, 92); g.stroke(); } }
        const shift = hi > lo ? turnShift(P, (hi - lo) / 2, kind === 'photo') : 0, deep = shift > LIVE, wait = t < 5.5;
        const set = (k, ok, text) => { const d = el.querySelector(`[data-r=${k}]`); d.className = ok ? 'ok' : wait ? '' : 'no'; d.querySelector('span').textContent = text; };
        set('turn', deep, `${Math.round(shift * 100)}% of an eye width`); set('blink', blinks > 0, blinks ? `${blinks} seen` : 'none so far');
        el.querySelector('[data-say]').textContent = deep && blinks ? 'A living person. The door may open.' : wait ? 'Watching for a few seconds…' : deep ? 'It has depth, but the eyes never close. This is a mask.' : 'It is flat, and it never blinks. This is a photo.';
      };
    } },

  { id: 'behavior', name: 'Spots strange behavior early', line: 'Notices how someone walks, before they reach the fence.',
    mount(el) {
      let k = 'person', u = 1;
      el.innerHTML = `${seg('walk', Object.entries(WALKS).map(([a, w]) => [a, w.name]), k)}<canvas class="ai-cv" style="aspect-ratio:340/170"></canvas><div class="slider"><span>Time</span><input type="range" min="0" max="100" value="100" aria-label="Time"><b></b></div><div data-out></div>
      ${tech('How the score is built', `<p>From positions only: time within 120 m of the fence, time standing still, reversals of direction and closest approach. Each adds readable points, and ${ALARM} raises an alert. No face, no clothing, nothing about who the person is. The same function runs inside the simulation, which is why the case opened at ${SIM.alarmAt != null ? clock(SIM.alarmAt, false) : 'that time'}.</p>`)}`;
      const cv = el.querySelector('canvas'), sl = el.querySelector('input');
      const draw = () => {
        const w = WALKS[k], t = w.from + (w.to - w.from) * u, r = behavior(w.at, w.from, t), g = board(cv, 340, 170), X = p => (p[0] + 4.98) * 268, Y = p => (-1.84 - p[1]) * 410;
        g.fillStyle = '#12151a'; g.fillRect(0, 0, 340, 170);
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.strokeRect(X(FENCE[3]), -20, X(FENCE[2]) - X(FENCE[3]), Y(FENCE[3]) + 20); g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '11px Inter, sans-serif'; g.fillText('Power plant', X([-4.55, 0]), 16); g.fillText('South fence', X(FENCE[3]) + 6, Y(FENCE[3]) + 14);
        g.strokeStyle = r.score >= ALARM ? '#ff5a4e' : '#7cc4ff'; g.lineWidth = 2; g.beginPath(); let last = null;
        for (let s = w.from; s <= t; s += 0.25) { const p = w.at(s); if (!p) continue; last ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)); last = p; } g.stroke();
        if (last) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(X(last), Y(last), 5, 0, 7); g.fill(); }
        el.querySelector('.slider b').textContent = clock(t, false);
        setHtml(el.querySelector('[data-out]'), `<div class="row"><b class="mono score ${r.score >= ALARM ? 'red' : ''}">${r.score}</b><span class="t2">of 100. ${r.score >= ALARM ? 'A person should look at this.' : 'Nothing unusual.'}</span></div><ul class="why">${r.why.map(([a, b]) => `<li><span>${esc(a)}</span><b class="mono">+${b}</b></li>`).join('')}</ul>`);
      };
      onSeg(el, 'walk', v => { k = v; draw(); }); sl.oninput = () => { u = sl.value / 100; draw(); }; draw();
    } },

  { id: 'sound', name: 'Recognizes a drone by its sound', line: 'Hears the hum of rotors, even with wind around it.',
    mount(el) {
      let k = 'drone', noise = 0.3, ac = null, src = null;
      el.innerHTML = `${seg('snd', H.SOUNDS.map(s => [s.id, s.name]), k)}<canvas class="ai-cv" style="aspect-ratio:340/150"></canvas><div class="slider"><span>Wind</span><input type="range" min="0" max="100" value="12" aria-label="Wind"><b></b></div><div data-out></div><div class="row" style="margin-top:8px"><button class="btn sm" data-play>Listen</button></div>
      ${tech('How it hears a drone', '<p>An 8,192-point <b>FFT</b> splits one second of sound into tones. Rotors hum at one note (the <b>blade-pass frequency</b>) and at exact multiples of it, the <b>harmonics</b>. For every note from 120 to 320 Hz the code counts how many of the first 8 multiples stand 16 dB above the sound around them. Five or more means a drone.</p><p style="margin-top:6px">The sounds are made in your browser too. In strong wind it fails, and says so. That is why radar and cameras are there as well.</p>')}`;
      const cv = el.querySelector('canvas'), sl = el.querySelector('input'), b = el.querySelector('[data-play]');
      const quiet = () => { src?.stop(); src = null; b.textContent = 'Listen'; };
      const draw = () => {
        const r = H.listen(H.makeSound(k, noise)), g = board(cv, 340, 150), top = 2000 / (H.RATE / H.LEN), bars = 170, m = [];
        for (let i = 0; i < bars; i++) { let q = 0; for (let j = Math.floor(i * top / bars); j < (i + 1) * top / bars; j++) q = Math.max(q, r.S[j]); m.push(20 * Math.log10(q + 1e-3)); }
        const hi = Math.max(...m); g.fillStyle = '#12151a'; g.fillRect(0, 0, 340, 150);
        if (r.drone) for (let h = 1; h <= 8; h++) { g.fillStyle = 'rgba(255,90,78,.28)'; g.fillRect(r.note * h / 2000 * 340 - 4, 8, 8, 124); }
        m.forEach((q, i) => { const y = Math.max(0, (q - hi + 60) / 60) * 118; g.fillStyle = '#7cc4ff'; g.fillRect(i * 2, 132 - y, 1.4, y); });
        g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '10px Inter, sans-serif'; g.fillText('low notes', 4, 146); g.textAlign = 'right'; g.fillText('high notes', 336, 146); g.textAlign = 'left';
        el.querySelector('.slider b').textContent = sl.value + '%';
        setHtml(el.querySelector('[data-out]'), `<div class="row">${r.drone ? pill('Drone', 'red') : pill(k === 'drone' ? 'Too windy to tell' : 'Not a drone', k === 'drone' ? 'amber' : 'green')}<span class="t2">${r.drone ? `Hums at ${r.note} Hz, and ${r.lines} of 8 multiples stand out.` : `Only ${r.lines} of 8 multiples of one note stand out. A drone needs 5.`}</span></div>`);
        if (src) { quiet(); play(); }
      };
      const play = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const x = H.makeSound(k, noise, 3), buf = ac.createBuffer(1, x.length, H.RATE); buf.getChannelData(0).set(x.map(v => Math.max(-1, Math.min(1, v)) * 0.35)); src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); src.onended = () => { src = null; b.textContent = 'Listen'; }; src.start(); b.textContent = 'Stop'; };
      b.onclick = () => src ? (src.onended = null, quiet()) : play();
      onSeg(el, 'snd', v => { k = v; draw(); }); sl.oninput = () => { noise = sl.value / 40; draw(); }; draw();
      el._leave = () => { if (src) { src.onended = null; quiet(); } ac?.close(); };
    } },

  { id: 'smoke', name: 'Sees smoke in the picture', line: 'Reads the camera picture itself, and is not fooled by fog.',
    mount(el) {
      let m = 12, fog = false; const now = camCanvas(), old = camCanvas();
      el.innerHTML = `<canvas class="ai-cv" width="640" height="360" style="aspect-ratio:16/9"></canvas><div class="slider"><span>Fire burning</span><input type="range" min="0" max="45" value="${m}" aria-label="Minutes of fire"><b></b></div><label class="sw" style="margin:4px 0 8px"><input type="checkbox"><i></i><span>Add fog</span></label><div data-out></div>
      ${tech('How it finds smoke', '<p>The picture is compared with one taken before the fire, block by block (40 by 22). Fog fades a whole picture in one simple way (less contrast, more light), so the code fits that change first with a <b>trimmed least-squares</b> line and removes it. What is left is joined into patches with a <b>connected-components</b> search. A soft bright patch of 5 or more blocks counts as smoke.</p><p style="margin-top:6px">It reads real pixels of the drawn camera picture, not the simulation behind it. A real system would add a trained network on top.</p>')}`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d'), sl = el.querySelector('[type=range]'), fg = el.querySelector('[type=checkbox]');
      shoot(old, 'C-12', 60, { close: true }); const a = gray(old), before = H.blocks(a.a, a.w, a.h);
      const draw = () => {
        shoot(now, 'C-12', IGNITE_T + m * 4, { close: true, fireMin: m });
        if (fog) { const q = now.getContext('2d'); q.fillStyle = 'rgba(170,170,170,.3)'; q.fillRect(0, 0, now.width, now.height); }
        const p = gray(now), r = H.findSmoke(H.blocks(p.a, p.w, p.h), before);
        g.drawImage(now, 0, 0);
        const X = 640 / H.GX, Y = 360 / H.GY;
        if (r.smoke) { g.fillStyle = 'rgba(255,181,71,.2)'; for (const k of r.cells) g.fillRect((k % H.GX) * X, (k / H.GX | 0) * Y, X, Y); g.strokeStyle = '#ffb547'; g.lineWidth = 3; const [x, y, x2, y2] = r.box; g.strokeRect(x * X, y * Y, (x2 - x) * X, (y2 - y) * Y); }
        el.querySelector('.slider b').textContent = `${m} min`;
        setHtml(el.querySelector('[data-out]'), `<div class="row">${r.smoke ? pill('Smoke', 'red') : pill(fog ? 'Fog, no smoke' : 'Clear', 'green')}<span class="t2">${r.smoke ? `One patch covers ${(r.cells.length / (H.GX * H.GY) * 100).toFixed(1)}% of the picture.` : fog ? 'The whole picture got brighter at once.' : 'Nothing changed enough.'}</span></div>`);
      };
      sl.oninput = () => { m = +sl.value; draw(); }; fg.onchange = () => { fog = fg.checked; draw(); }; draw();
    } },

  { id: 'weak', name: 'Finds the weakest way in', line: 'Looks for the path cameras miss, so you can fix it first.',
    mount(el) {
      let extra = [];
      el.innerHTML = '<canvas class="ai-cv" style="aspect-ratio:340/290"></canvas><div data-out></div><div class="row" style="gap:6px;margin-top:8px"><button class="btn pri sm" data-add>Add the best new camera</button><button class="btn sm" data-over>Start over</button></div>' +
        tech('How it searches', `<p>The ground around the plant is a ${H.GRID_INFO.NX} by ${H.GRID_INFO.NY} grid of 20 m squares. Each camera gives every square a chance of being noticed, from distance, direction and <b>line of sight over the real terrain</b>. Adding up −log(1 − p) turns "least likely to be seen" into a <b>shortest path</b>, solved with Dijkstra. Security engineers call this adversary path analysis.</p><p style="margin-top:6px">To fix it, 24 possible cameras are tried one by one, and the one that makes the weakest path hardest wins.</p>`);
      const cv = el.querySelector('canvas'), G = H.GRID_INFO, first = H.weakest().seen;
      const draw = () => {
        const r = H.weakest(extra), g = board(cv, 340, 290), k = 340 / (G.NX * G.W), X = p => (p[0] - G.X0) * k, Y = p => 290 - (p[1] - G.Y0) * k;
        g.fillStyle = '#12151a'; g.fillRect(0, 0, 340, 290);
        const c = G.W * k; r.cost.forEach((v, i) => { const a = Math.min(0.5, v * 0.55); if (a < 0.01) return; g.fillStyle = `rgba(124,196,255,${a})`; g.fillRect((i % G.NX) * c - c / 2, 290 - (i / G.NX | 0) * c - c / 2, c + 0.5, c + 0.5); });
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.beginPath(); FENCE.forEach((p, i) => i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p))); g.closePath(); g.stroke();
        g.strokeStyle = '#ff5a4e'; g.lineWidth = 2.5; g.setLineDash([6, 4]); g.beginPath(); r.path.forEach((p, i) => i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p))); g.stroke(); g.setLineDash([]);
        const [dx, dy] = r.path[r.path.length - 1]; g.fillStyle = '#fff'; g.fillRect(X([dx]) - 4, Y([0, dy]) - 4, 8, 8);
        g.font = '10px Inter, sans-serif'; for (const [list, col] of [[H.YARD_CAMS, '#7cc4ff'], [extra, '#4ec98a']]) for (const q of list) { g.fillStyle = col; g.beginPath(); g.arc(X(q.p), Y(q.p), 4, 0, 7); g.fill(); g.fillText(q.id, X(q.p) + 6, Y(q.p) + (list === extra ? 14 : -5)); }
        const pc = v => v > 0.995 ? 'over 99%' : Math.round(v * 100) + '%';
        setHtml(el.querySelector('[data-out]'), `<div class="kpis"><div class="kpi ${first < 0.5 ? 'red' : ''}"><b>${pc(first)}</b><span>chance to be seen, today</span></div><div class="kpi ${r.seen < 0.5 ? 'red' : 'green'}"><b>${pc(r.seen)}</b><span>with ${extra.length} new camera${extra.length === 1 ? '' : 's'}</span></div><div class="kpi"><b>${r.side[0].toUpperCase() + r.side.slice(1)}</b><span>weakest side</span></div></div><p class="t2" style="margin-top:8px">Blue is what cameras see. The red line is the way in they are most likely to miss, to the control building (white).</p>`);
        el.querySelector('[data-add]').disabled = extra.length >= 3;
      };
      el.querySelector('[data-add]').onclick = () => { extra = [...extra, H.bestNewCamera(extra).cam]; draw(); };
      el.querySelector('[data-over]').onclick = () => { extra = []; draw(); };
      draw();
    } },

  { id: 'frozen', name: 'Notices a frozen or faked camera', line: 'Tells a live picture from an old one played again.',
    mount(el) {
      let mode = 'live', n = 0, last = 0, avg = null, count = 0, past = [], tape = [], res = 0, hist = []; const cv = camCanvas(); cv.className = 'ai-cv'; cv.style.aspectRatio = '16/9';
      el.innerHTML = `${seg('mode', [['live', 'Live'], ['frozen', 'Freeze it'], ['fake', 'Play an old recording']], mode)}<div data-cv></div><canvas class="ai-cv" data-chart style="aspect-ratio:340/70"></canvas><div data-out></div>
      ${tech('How it notices', '<p>Every camera picture has fresh grain, like static. The code takes 1,200 points, removes the still part of the picture by averaging the first frames, and <b>correlates</b> what is left with the last 40 pictures. New grain gives a number near 0. A frozen picture gives 1 at once, and a recording gives 1 as soon as it starts to repeat.</p>')}`;
      el.querySelector('[data-cv]').append(cv);
      onSeg(el, 'mode', v => { mode = v; past = []; hist = []; tape = []; });
      return () => {
        const now = performance.now(); if (now - last < 120) return; last = now;
        if (mode === 'live' || count < 12) { shoot(cv, 'C-1', 5 + (n++ % 9000) * 0.013); }
        else if (mode === 'fake') { if (tape.length < 14) { shoot(cv, 'C-1', 5 + (n++ % 9000) * 0.013); const c = camCanvas(); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); tape.push(c); } else { cv.getContext('2d').drawImage(tape[tape.i = ((tape.i ?? -1) + 1) % 14], 0, 0); } }
        const p = gray(cv), q = H.grainOf(p.a, p.w, p.h);
        if (count < 12) { avg = avg ? avg.map((v, i) => v + q[i] / 12) : q.map(v => v / 12); count++; setHtml(el.querySelector('[data-out]'), '<p class="t2">Learning what the still picture looks like…</p>'); return; }
        const d = q.map((v, i) => v - avg[i]); res = past.length ? Math.max(...past.map(o => H.sameGrain(o, d))) : 0; past.push(d); if (past.length > 40) past.shift(); hist.push(Math.max(0, res)); if (hist.length > 60) hist.shift();
        const g = board(el.querySelector('[data-chart]'), 340, 70); g.fillStyle = '#12151a'; g.fillRect(0, 0, 340, 70); g.strokeStyle = 'rgba(255,181,71,.7)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, 18); g.lineTo(340, 18); g.stroke(); g.setLineDash([]);
        g.strokeStyle = res > 0.8 ? '#ff5a4e' : '#4ec98a'; g.lineWidth = 2; g.beginPath(); hist.forEach((v, i) => { const x = i / 59 * 340, y = 64 - v * 56; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
        const bad = res > 0.8, back = bad && past.slice(0, -1).findLastIndex(o => H.sameGrain(o, d) > 0.8), still = bad && back === past.length - 2;
        setHtml(el.querySelector('[data-out]'), `<div class="row">${bad ? pill(still ? 'Frozen' : 'Old recording', 'red') : pill('Live', 'green')}<span class="t2">${bad ? (still ? 'The grain has stopped changing.' : 'This exact picture was shown before.') : 'Every picture has new grain.'}</span></div>`);
      };
    } },

  { id: 'report', name: 'Writes and reads the police report', line: 'Each line is tied to its proof. No proof, no line.', live: true,
    render() {
      const L = H.policeReport(S.t);
      if (!L.length) return '<p class="t2">There is nothing to report yet. The person appears at 02:25.</p><button class="btn sm" data-go="t:166" style="margin-top:8px">Go to 02:33</button>';
      return `<div class="paper"><h4>Report to the Calder County Sheriff</h4><small>Case SEN-1044 · Coastline Energy Center · made-up data</small>${L.map((l, i) => `<p>${esc(l.text)} <button data-go="t:${l.t}" title="Go to this moment">${i + 1}</button></p>`).join('')}<ol>${L.map(l => `<li>${esc(l.proof)}, ${clock(l.t)}</li>`).join('')}</ol></div>
      <div class="row" style="gap:6px;margin-top:10px"><button class="btn pri sm" data-speak>${speaking ? 'Stop' : 'Read it to me'}</button><button class="btn sm" data-save>Download</button></div>
      ${tech('How it is written', '<p>Fixed sentences filled from the event log, in order. It cannot make anything up, because a sentence only appears when its log line exists. Try declining the guards at 02:27 and the report changes. The voice is the one built into your browser, so reading it aloud costs nothing. A language model could smooth the wording, with the same rule: every line needs its proof.</p>')}`;
    },
    click(e) {
      const L = H.policeReport(S.t);
      if (e.target.closest('[data-speak]')) {
        const y = window.speechSynthesis; if (!y) return;
        if (speaking) { y.cancel(); speaking = false; return; }
        y.cancel(); speaking = true;
        L.forEach((l, i) => { const u = new SpeechSynthesisUtterance(l.text.replace(/\b0(\d):(\d\d)\b/g, '$1 $2')); u.lang = 'en-US'; u.rate = 0.98; if (i === L.length - 1) u.onend = u.onerror = () => { speaking = false; }; y.speak(u); });
        audit('Read the police report aloud');
      }
      if (e.target.closest('[data-save]')) { saveReport(L); audit('Downloaded the police report', 'export'); }
    } },

  { id: 'best', name: 'Picks the best camera', line: 'Follow anything, and it finds the camera with the best view.', live: true,
    render() {
      const list = H.subjects(S.t); if (!list.some(x => x.id === follow)) follow = list[0].id;
      const s = list.find(x => x.id === follow), r = H.rankCameras(S.t, s);
      return `<div class="seg wrap">${list.map(x => `<button data-follow="${x.id}" class="${x.id === follow ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>
      ${r[0].score ? `<div class="card sel" style="margin-top:10px"><div class="row"><b class="t1">${r[0].id}</b><span class="t2">${esc(r[0].name)}</span><span class="sp"></span><button class="btn sm" data-go="cam:${r[0].id}">Watch</button></div></div>` : '<div class="card" style="margin-top:10px"><p class="t2">No camera can see this right now. A drone would have to go.</p></div>'}
      <table class="tb"><tr><th>Camera</th><th>Away</th><th>View</th></tr>${r.slice(0, 7).map(c => `<tr><td class="mono">${c.id}</td><td class="mono">${c.d < 1 ? Math.round(c.d * 1000) + ' m' : c.d.toFixed(1) + ' km'}</td><td>${c.score ? `<div class="bar blue"><i style="width:${c.score}%"></i></div>` : `<span class="t2">${c.why}</span>`}</td></tr>`).join('')}</table>
      ${tech('How it picks', '<p>For each camera: is the target in range, inside its field of view, and is there a clear <b>line of sight</b> over the real hills, including the curve of the Earth? The ones left are ranked by distance against their range. It is worked out again as things move.</p>')}`;
    },
    click(e) { const b = e.target.closest('[data-follow]'); if (b) follow = b.dataset.follow; } },

  { id: 'handover', name: 'Writes the note for the next shift', line: 'What is done, what is open, and what to watch.', live: true,
    render() {
      const h = H.handover(S.t), box = (t, l, none) => `<div class="sec">${t}</div>${l.length ? l.map(x => `<div class="ev"><time data-go="t:${x.at}" style="cursor:pointer">${clock(x.at, false)}</time><div><p>${esc(x.text)}</p></div></div>`).join('') : `<p class="t2">${none}</p>`}`;
      return `<p class="t2">The night as it stands at ${clock(S.t, false)}. Move the timeline and it rewrites itself.</p>${box('Still open', h.open, 'Nothing.')}${box('Done', h.done, 'Nothing yet.')}${box('Keep an eye on', h.watch, 'Nothing special.')}`;
    } },
];
let speaking = false, follow = 'person';
function saveReport(L) {
  const text = `REPORT TO THE CALDER COUNTY SHERIFF (made-up demo data)\nCase SEN-1044, Coastline Energy Center\n\n${L.map((l, i) => `${l.text} [${i + 1}]`).join('\n')}\n\nProof\n${L.map((l, i) => `${i + 1}. ${l.proof}, ${clock(l.t)}`).join('\n')}\n`;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'SEN-1044-police-report.txt' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

let open = null, tick = null, body = null;
const leave = () => { body?._leave?.(); if (speaking) { window.speechSynthesis?.cancel(); speaking = false; } open = tick = body = null; };
export const helpersPanel = {
  title: 'AI helpers', sub: 'Ten of them. Open one and try it',
  plain: 'Small tools that watch, listen and write, so people have less to do. All of them run in your browser.',
  mount(el) {
    leave();
    const h = HELPERS.find(x => x.id === S.helper);
    if (!h) {
      el.innerHTML = HELPERS.map((x, i) => `<button class="card click hp" data-help="${x.id}"><span class="mono t3">${i + 1}</span><span><b class="t1">${x.name}</b><span class="t2">${x.line}</span></span></button>`).join('');
      el.onclick = e => { const b = e.target.closest('[data-help]'); if (b) { S.helper = b.dataset.help; this.mount(el); el.scrollTop = 0; } };
      return;
    }
    el.innerHTML = `<button class="btn sm" data-back>‹ All helpers</button><h3 class="hp-t">${h.name}</h3><p class="t2 hp-l">${h.line}</p><div class="hp-b"></div>`;
    body = el.querySelector('.hp-b'); open = h;
    el.onclick = e => { if (e.target.closest('[data-back]')) { S.helper = null; this.mount(el); return; } if (h.click) { h.click(e); this.update(); } };
    if (h.live) this.update(); else tick = h.mount(body) || null;
  },
  update() { if (open?.live && body?.isConnected) { const was = [...body.querySelectorAll('details')].map(d => d.open), b = body._h; setHtml(body, open.render()); if (body._h !== b) body.querySelectorAll('details').forEach((d, i) => { d.open = !!was[i]; }); } },
  frame() { if (body && !body.isConnected) leave(); else tick?.(); },
};

// ================= the card Emma points at =================
// 0 points on the face, 1 the numbers, 2 nobody matches, 3 the photo, 4 the report.
let cardAt = null;
export function faceCard(k) {
  cardAt = k;
  let el = document.querySelector('#facecard');
  if (k == null) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'facecard'; el.className = 'glass'; document.querySelector('#app').append(el); }
  if (k === 4) { const L = H.policeReport(S.t = 166); el.innerHTML = `<div class="paper"><h4>Report to the Calder County Sheriff</h4>${L.slice(0, 5).map((l, i) => `<p>${esc(l.text)} <button tabindex="-1">${i + 1}</button></p>`).join('')}</div>`; return; }
  const v = VISITS[k === 3 ? 'photo' : 'stranger'], r = check(seen(v.shape, v.blur, v.shot));
  el.innerHTML = `<canvas></canvas>${k >= 2 ? r.scores.map(s => `<div class="cmp"><span>${esc(s.name)}</span><div class="bar ${s.score >= NEED ? '' : 'red'}"><i style="width:${Math.max(0, s.score) * 100}%"></i><u style="left:${NEED * 100}%"></u></div><b class="mono">${s.score.toFixed(2)}</b></div>`).join('') : ''}${k === 2 ? pill('Not staff', 'red') : k === 3 ? pill('A photo, not a person', 'amber') : ''}`;
  const cv = el.querySelector('canvas');
  const t0 = performance.now();
  (function paint() {
    if (cardAt !== k || !cv.isConnected) return;
    const g = board(cv, 340, 180), t = (performance.now() - t0) / 1000, a = Math.sin(t * 1.1) * 0.22;
    g.fillStyle = '#17191c'; g.fillRect(0, 0, 340, 180);
    const x = k === 0 ? 170 : 96;
    if (k === 3) { g.save(); g.translate(x, 90); g.scale(Math.cos(a * 1.6), 1); g.fillStyle = '#d9d9d9'; g.fillRect(-68, -84, 136, 168); g.fillStyle = '#5a5d61'; g.fillRect(-60, -76, 120, 152); drawFace(g, v.shape, 0, 0, 52, { flat: true, dots: true, color: '#ffb547' }); g.restore(); }
    else drawFace(g, v.shape, x, 90, 60, { turn: a, dots: true, hide: true, color: '#ff8d84' });
    if (k > 0) { const n = k === 1 ? Math.min(128, t * 60) : 128; r.list.slice(0, n).forEach((q, i) => { const c = Math.max(-1, Math.min(1, q * 5)); g.fillStyle = c > 0 ? `rgba(124,196,255,${0.12 + c * 0.88})` : `rgba(255,181,71,${0.12 - c * 0.88})`; g.fillRect(202 + (i % 12) * 10, 26 + (i / 12 | 0) * 12, 8.8, 10.6); }); }
    requestAnimationFrame(paint);
  })();
}
