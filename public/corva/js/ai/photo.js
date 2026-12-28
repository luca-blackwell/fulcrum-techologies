// A photo of the broken thing becomes a request with a price. A small network
// looks at the picture on this device and shows which part convinced it.

import { esc, fmtMoney, svcByName, quoteLines, linesTotal } from '../data.js';
import { ic, toast } from '../ui.js';
import { makeEye } from './vision.js';
import { trace } from '../trace.js';

export const PROBLEMS = {
  leak: { name: 'Ceiling leak', svc: 'Leak repair', see: 'a brown ring on the ceiling tiles', part: 'Water has come through from above' },
  outlet: { name: 'Burnt outlet', svc: 'Electrical inspection', see: 'scorch marks around the outlet', part: 'The outlet has overheated', danger: 'Switch this circuit off at the breaker and do not use the outlet.' },
  duct: { name: 'Damaged duct', svc: 'Duct replacement', see: 'a split seam in the metal duct', part: 'Air is leaking out of the duct' },
  vent: { name: 'Clogged vent', svc: 'Ventilation clean', see: 'dust packed into the vent slats', part: 'The vent is blocked with dust' },
  ac: { name: 'Iced-up AC unit', svc: 'AC unit repair', see: 'ice on the side of the unit', part: 'The coil is freezing over' },
  alarm: { name: 'Loose smoke detector', svc: 'Fire alarm test', see: 'a detector loose on its base with the wires showing', part: 'It may not go off in a fire' },
  light: { name: 'Dead light panel', svc: 'LED lighting retrofit', see: 'dark tubes in the light panel', part: 'The old tubes have failed' },
  none: { name: 'Something else', svc: null, see: 'nothing it was trained on' },
};
export const KINDS = Object.keys(PROBLEMS);

// The sample photos were made with an image model: 3 of each problem. The reader
// has never been trained on them.
const EACH = 3, turn = {};
const url = (kind, n) => new URL(`../../photos/${kind}-${n}.webp`, import.meta.url).href;
const load = async (src) => { const im = new Image(); im.src = src; await im.decode(); return im; };
export const next = (kind) => { turn[kind] = ((turn[kind] ?? 0) % EACH) + 1; return load(url(kind, turn[kind])); };
let eye = null;
const reader = () => (eye ||= fetch(new URL('./photo.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error('photo reader'); return r.arrayBuffer(); }).then(makeEye).catch((e) => { eye = null; throw e; }));
const P = { cv: null, r: null, own: false, map: false, ms: 0, info: null };

/** Fills a 4:3 canvas with the middle of a picture. */
function fit(im) { const c = document.createElement('canvas'), w = (c.width = 768), h = (c.height = 576), k = Math.max(w / im.naturalWidth, h / im.naturalHeight), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, (w - im.naturalWidth * k) / 2, (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); return c; }
/** The picture as the network wants it: small, one color after another. */
function pixels(cv, [h, w]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, x = new Float32Array(h * w * 3); for (let i = 0; i < h * w; i++) for (let k = 0; k < 3; k++) x[k * h * w + i] = d[i * 4 + k] / 255; return x;
}
export async function readPhoto(im, own = false) {
  const see = await reader(), cv = fit(im), px = pixels(cv, see.info.size), t0 = performance.now(), r = see(px); Object.assign(P, { cv, r, own, map: false, info: see.info, ms: performance.now() - t0 });
  trace('ai', `Read a photo: ${PROBLEMS[r.rank[0].k].name}, ${Math.round(r.rank[0].p * 100)}% sure`, { ms: P.ms }); return r;
}
export function reset() { P.cv = P.r = null; }

// box: where to draw. onUse(svc, text): fills in the request.
let now, busy = false; // the page can be drawn again while a photo loads
export function photoView(box, onUse) {
  now = [box, onUse];
  if (!P.cv) {
    box.innerHTML = `<div class="ph-pick"><p class="muted">Pick what is broken. Every tap opens another photo.</p><div class="ph-grid">${KINDS.filter((k) => k !== 'none').map((k) => `<button type="button" data-k="${k}"><img src="${url(k, 1)}" alt="" width="768" height="576" decoding="async"><span>${esc(PROBLEMS[k].name)}</span></button>`).join('')}<label class="own">${ic('cam')}<span>Your own photo</span><input type="file" accept="image/*" hidden></label></div></div>`;
    const show = async (get, own) => { if (busy) return; busy = true; try { await readPhoto(await get(), own); } catch { toast(own ? 'That file could not be opened as a picture' : 'The photo did not load. Check your connection and try again.'); } busy = false; if (P.cv && now[0].isConnected) photoView(...now); };
    reader().catch(() => {}); // ready before the first tap
    box.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => show(() => next(b.dataset.k)); });
    box.querySelector('input').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const src = URL.createObjectURL(f); show(() => load(src), true).finally(() => URL.revokeObjectURL(src)); };
    return;
  }
  const [a, b, c] = P.r.rank, p = PROBLEMS[a.k], unsure = P.own || !p.svc || a.p < 0.6, svc = p.svc && svcByName(p.svc), total = svc && linesTotal(quoteLines(p.svc));
  box.innerHTML = `<div class="ph-res"><div class="ph-img"></div><button type="button" class="chip ${P.map ? 'on' : ''}" id="phm">Show where it looked</button>
    ${unsure ? `<p><b>${P.own ? 'A person will check this one.' : 'Not sure about this one.'}</b> <span class="muted">${P.own ? 'This demo learned from sample photos made with AI, so it does not trust itself with yours. Your photo stays on this device.' : 'So a person looks at it before you get a price.'}</span></p>` : `<p><b>${esc(p.name)}.</b> <span class="muted">It sees ${esc(p.see)}. ${esc(p.part)}.</span></p>${p.danger ? `<p class="warnb">${esc(p.danger)}</p>` : ''}`}
    <div>${[a, b, c].map((x) => `<div class="bar"><i style="width:${Math.max(2, x.p * 100)}%"></i><em>${esc(PROBLEMS[x.k].name)}</em><b>${Math.round(x.p * 100)}%</b></div>`).join('')}</div>
    ${!unsure ? `<div class="ph-price"><div><b>${esc(p.svc)}</b><small class="muted">about ${svc.hrs} hours, from the price list</small></div><b>${fmtMoney(total)}</b></div>` : ''}
    <div class="ph-act"><button type="button" class="btn" id="pha">Another photo</button><button type="button" class="btn pri" id="phu">${unsure ? 'Ask a person to look' : 'Ask for this quote'}</button></div>
    <small class="muted">Read in ${Math.max(1, Math.round(P.ms))} ms on this device. Right on ${P.info.right} of ${P.info.tested} photos it had never seen. ${P.own ? '' : 'Sample photo made with AI.'}</small></div>`;
  const im = box.querySelector('.ph-img'); im.append(P.cv);
  if (P.map && !P.own) { const [h, w] = P.r.mapSize, m = document.createElement('canvas'); m.width = w; m.height = h; const g = m.getContext('2d'), d = g.createImageData(w, h); P.r.map.forEach((v, i) => { d.data.set([255, 70, 40, Math.round(190 * v * v)], i * 4); }); g.putImageData(d, 0, 0); m.className = 'heat'; im.append(m); }
  box.querySelector('#phm').onclick = () => { P.map = !P.map; photoView(box, onUse); };
  box.querySelector('#pha').onclick = () => { reset(); photoView(box, onUse); };
  box.querySelector('#phu').onclick = () => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; c.getContext('2d').drawImage(P.cv, 0, 0, 480, 360); const jpg = c.toDataURL('image/jpeg', 0.7); onUse(unsure ? 'Emergency service call' : p.svc, unsure ? 'Sent a photo that needs a person to look at it.' : `From a photo: ${p.name.toLowerCase()}, ${p.see}.`, jpg); reset(); };
}
export const lastRead = () => P.r?.rank[0];
