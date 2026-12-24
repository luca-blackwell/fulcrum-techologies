// A photo of the broken thing becomes a request with a price. A small network
// looks at the picture on this device and shows which part convinced it.

import { esc, fmtMoney, svcByName, quoteLines, linesTotal } from '../data.js';
import { ic, toast } from '../ui.js';
import { makeEye } from './net.js';
import { draw, pixels, PROBLEMS, KINDS, SIZE } from './scenes.js';
import { PHOTO } from './w-photo.js';
import { trace } from '../trace.js';

const see = makeEye(PHOTO); export const EYE = { params: PHOTO.params, acc: PHOTO.acc, trained: PHOTO.trained, tested: PHOTO.tested };
const P = { cv: null, r: null, own: false, map: true, kind: null, ms: 0 };
const canvas = () => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; return c; };
export function sample(kind) { const cv = canvas(); draw(cv.getContext('2d'), kind, Math.random); return cv; }
export function readPhoto(cv, own = false) {
  const t0 = performance.now(), r = see(pixels(cv), SIZE); Object.assign(P, { cv, r, own, ms: performance.now() - t0 });
  trace('ai', `Read a photo: ${PROBLEMS[r.rank[0].k].name}, ${Math.round(r.rank[0].p * 100)}% sure`, { ms: P.ms }); return r;
}
export function reset() { P.cv = P.r = null; }

// box: where to draw. onUse(svc, text): fills in the request.
export function photoView(box, onUse) {
  if (!P.cv) {
    box.innerHTML = `<div class="ph-pick"><p class="muted">Pick what is broken. Every tap takes a new picture.</p><div class="ph-grid">${KINDS.filter((k) => k !== 'none').map((k) => `<button type="button" data-k="${k}"><span>${esc(PROBLEMS[k].name)}</span></button>`).join('')}<label class="own">${ic('cam')}<span>Your own photo</span><input type="file" accept="image/*" hidden></label></div></div>`;
    box.querySelectorAll('[data-k]').forEach((b) => { const c = sample(b.dataset.k); b.prepend(c); b.onclick = () => { readPhoto(sample(b.dataset.k)); photoView(box, onUse); }; });
    box.querySelector('input').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const im = new Image(); im.onload = () => { const c = canvas(), g = c.getContext('2d'), k = Math.max(480 / im.width, 360 / im.height); g.drawImage(im, (480 - im.width * k) / 2, (360 - im.height * k) / 2, im.width * k, im.height * k); URL.revokeObjectURL(im.src); readPhoto(c, true); photoView(box, onUse); }; im.onerror = () => toast('That file could not be opened as a picture'); im.src = URL.createObjectURL(f); };
    return;
  }
  const [a, b, c] = P.r.rank, p = PROBLEMS[a.k], unsure = P.own || !p.svc || a.p < 0.6, svc = p.svc && svcByName(p.svc), total = svc && linesTotal(quoteLines(p.svc));
  box.innerHTML = `<div class="ph-res"><div class="ph-img"></div><button type="button" class="chip ${P.map ? 'on' : ''}" id="phm">Show where it looked</button>
    ${unsure ? `<p><b>${P.own ? 'A person will check this one.' : 'Not sure about this one.'}</b> <span class="muted">${P.own ? 'This demo only learned from its own drawn pictures, so it does not trust itself with real photos. Your photo stays on this device.' : 'So a person looks at it before you get a price.'}</span></p>` : `<p><b>${esc(p.name)}.</b> <span class="muted">It sees ${esc(p.see)}. ${esc(p.part)}.</span></p>${p.danger ? `<p class="warnb">${esc(p.danger)}</p>` : ''}`}
    <div>${[a, b, c].map((x) => `<div class="bar"><i style="width:${Math.max(2, x.p * 100)}%"></i><em>${esc(PROBLEMS[x.k].name)}</em><b>${Math.round(x.p * 100)}%</b></div>`).join('')}</div>
    ${!unsure ? `<div class="ph-price"><div><b>${esc(p.svc)}</b><small class="muted">about ${svc.hrs} hours, from the price list</small></div><b>${fmtMoney(total)}</b></div>` : ''}
    <div class="ph-act"><button type="button" class="btn" id="pha">Another photo</button><button type="button" class="btn pri" id="phu">${unsure ? 'Ask a person to look' : 'Ask for this quote'}</button></div>
    <small class="muted">${EYE.params.toLocaleString('en-US')} weights, ${Math.max(1, Math.round(P.ms))} ms on this device. Right on ${(EYE.acc * 100).toFixed(1)}% of ${EYE.tested.toLocaleString('en-US')} drawn pictures it had never seen.</small></div>`;
  const im = box.querySelector('.ph-img'); im.append(P.cv);
  if (P.map && !P.own) { const [h, w] = P.r.mapSize, m = document.createElement('canvas'); m.width = w; m.height = h; const g = m.getContext('2d'), d = g.createImageData(w, h); P.r.map.forEach((v, i) => { d.data.set([255, 70, 40, Math.round(190 * v * v)], i * 4); }); g.putImageData(d, 0, 0); m.className = 'heat'; im.append(m); }
  box.querySelector('#phm').onclick = () => { P.map = !P.map; photoView(box, onUse); };
  box.querySelector('#pha').onclick = () => { reset(); photoView(box, onUse); };
  box.querySelector('#phu').onclick = () => { const jpg = P.cv.toDataURL('image/jpeg', 0.7); onUse(unsure ? 'Emergency service call' : p.svc, unsure ? 'Sent a photo that needs a person to look at it.' : `From a photo: ${p.name.toLowerCase()}, ${p.see}.`, jpg); reset(); };
}
export const lastRead = () => P.r?.rank[0];
