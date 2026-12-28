// Content & video: LinkedIn posts, promos, and the sales film.

import { db, TODAY, DAY, createRec, updateRec, nextId, fmtMoney, fmtDate, esc } from '../data.js';
import { ic, toast } from '../ui.js';
import { trace } from '../trace.js';
import { propose } from '../ai/team.js';
import { ready } from '../ai/actions.js';
import { jobPhoto } from '../field.js';
import { voices, playLines } from '../ai/player.js';
import { ideas, checkPost, audience, offer, promoText, services } from './content.js';
import { draw, TITLES, ready as photos } from './film.js';

let X, info = null, script = null; const V = { tab: 'posts', post: 'PT-34', svc: 'Boiler service', off: 10, sc: 0, t: 1.8 }; let play = null, big = null;
export const bind = (c) => { X = c; ready(); };
export const leave = () => { play?.stop(); play = null; big?.close(); };
export const hold = (e) => e.type === 'sync.log' || (V.tab === 'film' && (!!play || !!big)) || document.activeElement?.id === 'p-text';
const TABS = [['posts', 'LinkedIn posts'], ['promo', 'Promos'], ['film', 'Sales video']], ST = { draft: ['', 'Draft'], scheduled: ['st-scheduled', 'Scheduled'], published: ['st-done', 'Published'] };

export function page() {
  X.header('Content & video', '<span class="muted">Posts, offers and the sales film</span>');
  X.mb().innerHTML = `<div class="dash"><div class="chips tabs" role="tablist">${TABS.map(([k, l]) => `<button class="chip ${V.tab === k ? 'on' : ''}" role="tab" aria-selected="${V.tab === k}" data-tab="${k}">${l}</button>`).join('')}</div><div id="ct"></div></div>`;
  X.mb().querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { leave(); V.tab = b.dataset.tab; page(); })); ({ posts, promo, film })[V.tab](X.mb().querySelector('#ct'));
}

function posts(el) {
  const ps = db.posts.slice().sort((a, b) => b.at.localeCompare(a.at)), p = db.posts.find((x) => x.id === V.post) || ps[0], mon = new Date(TODAY.getTime() - ((TODAY.getDay() + 6) % 7) * DAY - 7 * DAY);
  el.innerHTML = `<div class="card"><div class="cal3">${Array.from({ length: 21 }, (_, i) => { const d = new Date(mon.getTime() + i * DAY + 12 * 3600000), here = db.posts.filter((x) => new Date(x.at).toDateString() === d.toDateString()); return `<div class="${d.toDateString() === TODAY.toDateString() ? 'today' : ''}"><small>${i < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' : ''}${d.getDate()}</small>${here.map((x) => `<button data-p="${x.id}" class="${x.id === p.id ? 'on' : ''} ${x.status}">${esc(x.title)}</button>`).join('')}</div>`; }).join('')}</div></div>
    <div class="split" style="margin-top:14px"><div class="card"><h3>${ic('spark')}Write a new one</h3>${ideas().map((x) => `<button class="li" data-idea="${x.id}"><span class="grow"><b style="font-weight:500">${esc(x.title)}</b><small class="muted" style="display:block">From: ${esc(x.from)}</small></span></button>`).join('')}<p class="muted note-r">Every idea starts from this company's own records, so the numbers are true. The sentences around them were written by us for this demo.</p></div>
      <div class="card"><h3>${esc(p.title)}<span class="sp"></span><span class="pill ${ST[p.status][0]}"><i></i>${ST[p.status][1]} ${fmtDate(p.at)}</span></h3><div class="lipost"><div class="r"><span class="lg">C</span><div><b>Corva Facilities</b><small class="muted" style="display:block">1,284 followers</small></div></div>${p.status === 'published' ? `<div class="pre">${esc(p.text)}</div>` : `<textarea id="p-text" rows="10" maxlength="1300">${esc(p.text)}</textarea>`}</div><div id="p-check"></div>${p.status === 'draft' ? `<div class="mform" style="padding-top:0"><div class="r"><button class="btn pri" id="p-go">Schedule it</button>${p.idea ? '<button class="btn" id="p-hook">Another first line</button>' : ''}</div></div>` : ''}</div></div>`;
  const $ = (q) => el.querySelector(q), t = $('#p-text'), show = () => { $('#p-check').innerHTML = `<div class="mcheck"><div class="rulesx">${checkPost(t ? t.value : p.text, p.kind).map(([ok, s]) => `<span class="${ok ? 'ok' : 'no'}">${ic(ok ? 'check' : 'eye')}${esc(s)}</span>`).join('')}</div></div>`; }; show(); if (t) { t.oninput = show; t.onchange = () => updateRec('posts', p.id, { text: t.value }, X.me().id, `edited "${p.title}"`); }
  el.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { V.post = b.dataset.p; page(); }));
  el.querySelectorAll('[data-idea]').forEach((b) => (b.onclick = () => { const i = ideas().find((x) => x.id === b.dataset.idea), id = nextId('posts', 'PT-'); let d = new Date(TODAY.getTime() + 2 * DAY); while (d.getDay() % 6 === 0 || db.posts.some((x) => new Date(x.at).toDateString() === d.toDateString())) d = new Date(d.getTime() + DAY); d.setHours(9); V.post = id; createRec('posts', id, { kind: 'post', status: 'draft', title: i.title, idea: i.id, hook: 0, text: `${i.hooks[0]}\n\n${i.body}\n\n${i.ask}`, at: d.toISOString() }, 'system', `Content maker wrote "${i.title}"`); trace('ai', `Content maker wrote a post from ${i.from}`); }));
  const h = $('#p-hook'); if (h) h.onclick = () => { const i = ideas().find((x) => x.id === p.idea), k = (p.hook + 1) % i.hooks.length; updateRec('posts', p.id, { hook: k, text: `${i.hooks[k]}\n\n${t.value.split('\n\n').slice(1).join('\n\n')}` }, X.me().id, `changed the first line of "${p.title}"`); };
  const g = $('#p-go'); if (g) g.onclick = () => { if (t.value !== p.text) updateRec('posts', p.id, { text: t.value }, X.me().id, `edited "${p.title}"`); const r = propose('post', { kind: 'publish_post', tool: 'schedule_post', what: `Publish "${p.title}"`, why: `For ${fmtDate(p.at)}, 9 AM`, data: { id: p.id } }); toast(r.status === 'waiting' ? 'Waiting for a yes on the AI team page' : r.status === 'paused' ? 'The content maker is paused' : 'Scheduled', r.status === 'waiting' && { label: 'Open', run: () => X.route('ai') }); };
}

function promo(el) {
  const until = new Date(TODAY.getTime() + 38 * DAY).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), o = offer(V.svc, V.off), all = Array.from({ length: 31 }, (_, k) => offer(V.svc, k).gain), best = all.indexOf(Math.max(...all)), mx = Math.max(...all.map(Math.abs), 1);
  el.innerHTML = `<div class="split"><div class="card"><h3>The offer</h3><div class="mform"><label>Service<select id="o-svc">${services().map((s) => `<option ${s === V.svc ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Discount: ${V.off}%<input type="range" id="o-off" min="0" max="30" value="${V.off}" style="padding:0;accent-color:var(--ai)"></label></div>
      <svg viewBox="0 0 310 90" class="offs" role="img" aria-label="Extra profit for each discount"><line x1="0" x2="310" y1="50" y2="50" stroke="#d6d6da"/>${all.map((g, i) => { const h = (Math.abs(g) / mx) * 38; return `<rect x="${i * 10 + 1}" y="${g >= 0 ? 50 - h : 50}" width="8" height="${Math.max(1, h)}" rx="2" fill="${i === V.off ? '#0b0b0c' : g >= 0 ? '#0d9488' : '#e07a43'}" opacity="${i === V.off ? 1 : 0.55}"/>`; }).join('')}</svg>
      <div class="li"><span class="grow">${o.gain >= 0 ? 'Earns more than no offer' : 'Loses money compared with no offer'}</span><b>${o.gain >= 0 ? '+' : '-'}${fmtMoney(Math.abs(o.gain))}</b></div><div class="li"><span class="grow">Left after costs, per job</span><b>${fmtMoney(o.keep)}</b></div><div class="li"><span class="grow">Extra jobs needed to break even</span><b>${Math.round((o.needs - 1) * 100)}%</b></div><p class="muted note-r">${best === 0 ? 'For this service no discount pays off. Better to send a reminder at the normal price.' : `Best at ${best}% off.`} It assumes 5.5% more bookings for each 1% off, a guess to replace with real numbers after the first offer.</p></div>
    <div class="card"><h3>To ${o.n} buildings<span class="sp"></span><button class="btn sm pri" id="o-go">Send it</button></h3><div class="promo"><div class="pimg"><canvas id="o-cv" width="1280" height="600"></canvas></div><div class="pre">${esc(promoText(V.svc, V.off, until))}</div></div><div class="li"><span class="grow">Had it before, due again</span><b>${o.a.due.length}</b></div><div class="li"><span class="grow">Never had it</span><b>${o.a.never.length}</b></div><div class="li"><span class="grow">Left out: just had it, already booked, or unhappy with us</span><b>${o.a.skipped}</b></div></div></div>`;
  const cv = el.querySelector('#o-cv'), c = cv.getContext('2d'), im = new Image(), paint = () => {
    const w = cv.width, h = cv.height, k = Math.max(w / (im.naturalWidth || w), h / (im.naturalHeight || h)); c.fillStyle = '#0f2a2c'; c.fillRect(0, 0, w, h); if (im.naturalWidth) c.drawImage(im, w - im.naturalWidth * k, (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k);
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#07181af2'); g.addColorStop(0.5, '#07181ab8'); g.addColorStop(1, '#07181a1f'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.save(); c.scale(w / 640, w / 640);
    c.fillStyle = '#fff'; c.font = '600 30px Inter,system-ui'; c.fillText(V.svc, 40, 72); c.font = '700 96px Inter,system-ui'; c.fillText(fmtMoney(o.price), 36, 190); const x = 36 + c.measureText(fmtMoney(o.price)).width + 26;
    if (V.off) { c.font = '500 30px Inter,system-ui'; c.fillStyle = '#d5f2ee'; const n = c.measureText(fmtMoney(o.full)).width; c.fillText(fmtMoney(o.full), x, 188); c.fillRect(x - 4, 177, n + 8, 3); } c.fillStyle = '#e6f5f3'; c.font = '500 22px Inter,system-ui'; c.fillText(`Until ${until}`, 40, 246); c.textAlign = 'right'; c.fillText('Corva Facilities', 604, 246); c.restore();
  };
  im.onload = paint; paint(); im.src = jobPhoto({ svc: V.svc, title: '' });
  el.querySelector('#o-svc').onchange = (e) => { V.svc = e.target.value; page(); }; el.querySelector('#o-off').oninput = (e) => { V.off = +e.target.value; const at = e.target; page(); X.mb().querySelector('#o-off').focus(); void at; };
  el.querySelector('#o-go').onclick = () => { const id = nextId('posts', 'PT-'), d = new Date(TODAY.getTime() + DAY); d.setHours(9); createRec('posts', id, { kind: 'promo', status: 'draft', title: `${V.svc} for ${fmtMoney(o.price)}`, text: promoText(V.svc, V.off, until), at: d.toISOString() }, 'system', `Content maker prepared the ${V.svc.toLowerCase()} offer`); const r = propose('post', { kind: 'publish_post', tool: 'schedule_post', ask: V.off > 0 ? 'Discounts always go to a person' : '', what: `Send "${V.svc} for ${fmtMoney(o.price)}" to ${o.n} buildings`, why: `${o.a.due.length} are due again`, value: Math.round(o.n * (o.full - o.price) * 0.1), data: { id } }); toast(r.status === 'paused' ? 'The content maker is paused' : 'Waiting for a yes on the AI team page', { label: 'Open', run: () => X.route('ai') }); };
}

// ---------- the film ----------
// The prompts the clips were made with (tools/corva-film). They describe a photo being
// taken: where the camera stands, where the light comes from, what is worn or wet.
const SHOTS = [
  { name: 'Water at night', clip: 'hotel', prompt: 'Night photograph of an ordinary American city hotel in steady light rain, seen from across the street, 35mm lens. One brightly lit window, water pouring out from under it and down the wet wall. Wet street with reflections of street lamps, cold blue ambient light, high ISO grain.' },
  { name: 'Cutting the duct', clip: 'cut', prompt: 'Close photograph of a plasma torch cutting a straight line into a sheet of galvanized steel. A small blue-white arc, orange sparks bouncing toward the camera, thin smoke. Dark workshop out of focus, scratched and oily metal, 50mm lens.' },
  { name: 'On the roof', still: true, clip: 'roof', prompt: 'Photograph of an air conditioning technician seen from behind, closing the side panel of a rooftop unit at sunrise. Tool bag open, gravel roof, warm low sun with long shadows, city skyline soft in the distance, 35mm lens.' },
];
async function film(el) {
  if (!info || !script) { el.innerHTML = '<div class="card"><div class="li muted">Loading the film…</div></div>'; try { info = await voices(); script = (await fetch('/corva/voice/script.json').then((r) => r.json())).film; await photos(); } catch { el.innerHTML = '<div class="card"><div class="li">The film did not load. Check your connection and open it again.</div></div>'; return; } if (V.tab !== 'film' || !el.isConnected) return; }
  const D = script.map((_, i) => info[`film-${i + 1}`].dur), tot = D.reduce((a, b) => a + b);
  el.innerHTML = `<div class="split film"><div class="card fcard"><div class="fbox"><canvas id="f-cv" width="1280" height="720"></canvas><button id="f-big" aria-label="Play the film">${ic('play')}</button><p id="f-sub"></p></div><div class="fctl"><button class="btn sm" id="f-play">${ic('play')}Play</button><div class="ftl">${D.map((d, i) => `<button data-sc="${i}" style="flex:${d}" aria-label="${esc(TITLES[i])}"><i></i></button>`).join('')}</div><span class="muted num">${Math.round(tot)} s</span><button class="btn f-x" id="f-turn">${ic('turn')}<span>Turn</span></button><button class="btn f-x" id="f-close" aria-label="Close the film">${ic('close')}<span>Close</span></button></div></div>
      <div class="card"><h3>${ic('film')}Script and pictures</h3>${script.map(([, t], i) => `<button class="li scn" data-sc="${i}"><canvas width="1280" height="720"></canvas><span class="grow"><b style="font-weight:500">${esc(TITLES[i])}</b><small class="muted" style="display:block">${esc(t)}</small></span></button>`).join('')}</div></div>
    <div class="card" style="margin-top:14px"><h3>The footage, made with AI</h3><div class="shots">${SHOTS.map((s, i) => `<div>${s.still ? `<img src="/corva/film/${s.clip}.webp" alt="${esc(s.name)}" loading="lazy">` : `<video muted loop playsinline preload="none" poster="/corva/film/${s.clip}.webp" src="/corva/film/${s.clip}.mp4" aria-label="${esc(s.name)}"></video>`}<b>${s.name}</b><p>${esc(s.prompt)}</p><button class="btn sm" data-copy="${i}">Copy the prompt</button></div>`).join('')}</div><p class="muted note-r">No camera was used. The photos were made with an open image model from prompts like these, the rain and sparks in them were set moving afterwards, the map is a recording of Corva's own live map, and the voice was made with AI.</p></div>`;
  const $ = (q) => el.querySelector(q), cv = $('#f-cv'), bars = [...el.querySelectorAll('.ftl button i')], sub = $('#f-sub');
  const paint = (i, t, lv = 0) => { V.sc = i; V.t = t; draw(cv, i, t, D[i], lv); sub.textContent = script[i][1]; bars.forEach((b, k) => (b.style.width = k < i ? '100%' : k > i ? '0' : `${(t / D[i]) * 100}%`)); };
  document.fonts?.ready.then(() => { if (!el.isConnected) return; el.querySelectorAll('.scn canvas').forEach((c, i) => draw(c, i, D[i] * 0.72, D[i], 0.5, true)); if (!play) { paint(V.sc, V.t || 1.8); } });
  el.querySelectorAll('.shots video').forEach((v) => { v.onmouseenter = () => v.play().catch(() => {}); v.onmouseleave = () => v.pause(); v.onclick = () => (v.paused ? v.play().catch(() => {}) : v.pause()); });
  const label = () => { const on = play && !play.paused; $('#f-play').innerHTML = `${ic(on ? 'pause' : 'play')}${on ? 'Pause' : 'Play'}`; $('#f-big').hidden = !!on; };
  const start = (from, muted = false) => { play?.stop(); const keys = D.map((_, i) => `film-${i + 1}`).slice(from); play = playLines(keys, { gap: 0.15, muted, onLine: (i) => paint(i + from, 0), onTime: (i, t, d, lv) => cv.isConnected && paint(i + from, t, lv), onEnd: () => { play = null; V.sc = 0; V.t = 1.8; if (el.isConnected) { paint(0, 1.8); label(); } } }); label(); };
  $('#f-play').onclick = $('#f-big').onclick = cv.onclick = () => { if (!play) start(0); else if (play.paused) play.resume(); else play.pause(); label(); if (play && !play.paused) fill(); };
  // On a phone the film fills the screen, so there is nothing to scroll. A dialog does this on every
  // phone (an iPhone only lets real videos go full screen). Turn is for phones with rotation locked.
  const phone = matchMedia('(max-width:700px),(max-height:500px)'), card = $('.fcard');
  const fill = () => {
    if (big || !phone.matches) return; const home = card.parentElement, box = document.createElement('dialog'); let turned = false;
    const lay = () => { const wide = innerWidth > innerHeight; if (wide) turned = false; box.className = `ffull${wide ? ' side' : turned ? ' side turned' : ''}`; $('#f-turn').hidden = wide; };
    big = box; box.setAttribute('aria-label', 'Sales film'); home.after(box); box.append(card); lay(); addEventListener('resize', lay);
    $('#f-turn').onclick = () => { turned = !turned; lay(); }; $('#f-close').onclick = () => box.close();
    box.onclose = () => { removeEventListener('resize', lay); home.prepend(card); box.remove(); big = null; play?.pause(); label(); }; box.showModal(); $('#f-play').focus({ preventScroll: true });
  };
  contentApi.quiet = () => start(0, true);
  el.querySelectorAll('[data-sc]').forEach((b) => (b.onclick = () => { start(+b.dataset.sc); fill(); }));
  el.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => { try { await navigator.clipboard.writeText(SHOTS[+b.dataset.copy].prompt); b.textContent = 'Copied'; } catch { b.textContent = 'Select the text to copy it'; } }));
}
export const contentApi = { tab: (t) => { leave(); V.tab = t; page(); }, play: () => document.getElementById('f-play')?.click(), quiet: () => {} };
