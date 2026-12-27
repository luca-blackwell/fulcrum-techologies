// Live map: every van on the real streets of Austin, one simulated day at 30
// times real speed, and the route planner changing the plan when something
// happens. The day is worked out beforehand by tools/corva-map/day.mjs with
// the same planner code (plan.js), so it always plays the same way.

import { db, esc, person, customer } from '../data.js';
import { ic, toast } from '../ui.js';
import { trace } from '../trace.js';
import { unzip, parse, reach, xy, lonlat } from './net.js';
import { makeDay, linesOf, clockOf, START, FIRST, LAST } from './clock.js';
import { HQ, PLACES } from '../places.js';

let X, D = null, SC = null, host = null, loading = null, raf = 0, timer = 0, seen = null;
const V = { t: START, play: true, speed: 30, booked: false, reach: false, sel: null, tab: 'live', card: true, sent: {}, shown: null, back: false };
export const bind = (c) => { X = c; };
const TEAL = '#0d9488', BLUE = '#3b5bfd', RED = '#e0433b', AMBER = '#d98a00', GREY = '#8b93a1';
// First name, with an initial when two people share it.
const first = (id) => { const [a, b] = (person(id)?.name || id).split(' '); return b && db.staff.some((s) => s.id !== id && s.name.startsWith(a + ' ')) ? `${a} ${b[0]}.` : a; }, siteOf = (id) => { for (const c of db.customers) { const s = c.sites.find((x) => x.id === id); if (s) return { c, s }; } return { c: { name: 'Customer', contact: 'there' }, s: { address: PLACES[id][0] } }; };
const names = new Map(), at = (job) => { let r = names.get(job.site); if (!r) names.set(job.site, (r = siteOf(job.site))); return r; };
const street = (job) => at(job).s.address.split(',')[0], mins = (n) => `${Math.max(1, Math.round(n))} min`;
const get = (u) => fetch(new URL('../../map/' + u, import.meta.url)).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }).then(unzip);

async function load() {
  const [roads, day, city, scene] = await Promise.all([get('roads.gz'), get('day.gz'), get('city.gz'), import('./scene.js')]);
  const g = parse(roads); D = makeDay(g, JSON.parse(new TextDecoder().decode(day)));
  host = document.createElement('div'); host.className = 'om-gl';
  return () => { // runs once the box is on the page, so it knows its size
    try { SC = scene.makeScene(host, g, scene.parseCity(city)); } catch (e) { SC = null; host.innerHTML = '<p class="om-no">This browser cannot draw the 3D map. The plan, the arrival times and the events still work.</p>'; }
    trace('ai', `Live map ready: ${g.N.toLocaleString('en-US')} junctions and ${g.M.toLocaleString('en-US')} stretches of street in memory.`);
  };
}

export function page() {
  X.header('Live map', '<span class="om-h muted">Simulated day on the real streets of Austin</span>');
  X.mb().innerHTML = `<div class="omap" id="om"><div class="om-load">Loading the streets of Austin…</div></div>`;
  loading ||= load().catch((e) => { loading = null; throw e; });
  loading.then((init) => { const box = X.mb().querySelector('#om'); if (!box) return; build(box); if (!host.dataset.on) { host.dataset.on = 1; init(); intro(); } SC?.start(frame); clearInterval(timer); timer = setInterval(() => { if (!box.isConnected) { clearInterval(timer); return; } if (!SC) tick(0.25); panels(); }, 250); panels(true); onWay(); },
    () => { const b = X.mb().querySelector('.om-load'); if (b) b.innerHTML = 'The map did not load. Check your connection and open it again.'; });
}
// The map redraws itself, so other changes in Corva must not rebuild the page.
export const hold = () => { onWay(); return true; };
const show = (kind) => { const e = D?.events.find((x) => x.kind === kind); if (!e) return; Object.assign(V, { booked: false, play: true, speed: 30, back: true }); jump(e.t - 0.4); };
export const mapApi = { jump, show, get state() { return V; }, get day() { return D; }, get scene() { return SC; } };

// Mike pressed "On my way" in the field app: follow his van.
function onWay() {
  const j = db.byId.get('J-20481'), key = j?.enRoute && !j.checkin ? j.enRoute.t : null; if (!D || !key || key === seen) return; seen = key;
  V.booked = false; V.play = true; V.speed = 30; if (V.t < 697.5 || V.t > 703.4) jump(700.5); follow('t1'); V.back = true; note(`${first('t1')} pressed “On my way”`);
}
function note(t) { const b = document.querySelector('#om-note'); if (!b) return; b.innerHTML = `${ic('car')}<span>${esc(t)}</span>`; b.classList.add('on'); clearTimeout(note.t); note.t = setTimeout(() => b.classList.remove('on'), 6000); }

// ---------- camera ----------
function fit(points, more = {}) {
  if (!SC || !points.length) return; const w = host.clientWidth; // keep clear of the panels
  SC.go(SC.frame(points, more, w > 680 ? [w > 900 ? 280 : 240, 105, w > 900 ? 340 : 300, 130] : w > 520 ? [40, 110, 300, 120] : [34, 110, 34, host.clientHeight * 0.44 + 100]), 1700);
}
const whole = () => { const p = [...D.jobs.values()].map((j) => j.at); fit(p, { tilt: 0.62 }); };
function intro() { if (!SC) return; SC.place({ x: 0, z: 30, d: 300, tilt: 0.15, turn: -0.5 }); const [x, y] = xy(-97.7431, 30.2672); SC.go({ at: [x - 900, y + 900], d: 118, tilt: 0.86, turn: -0.16 }, 2300); }
function follow(id) { V.sel = id; if (!id) return; const v = D.van(id, V.t, V.booked), pts = v.path ? v.path.p.filter((_, i) => v.path.m[i] >= v.done) : [[v.x, v.y]]; fit(pts.length > 1 ? pts : [[v.x - 900, v.y - 700], [v.x + 900, v.y + 700]]); }

// ---------- time ----------
function jump(t) { V.t = Math.max(FIRST, Math.min(LAST, t)); V.shown = D.event(V.t)?.kind || null; lastReach = 0; panels(true); }
function tick(dt) {
  if (!V.play) return; const was = V.t; V.t = Math.min(LAST, V.t + (dt * V.speed) / 60); if (V.t >= LAST) V.play = false;
  const e = D.events.find((x) => x.t > was && x.t <= V.t); if (e && !V.booked) happen(e);
}
function happen(e) {
  V.shown = e.kind; V.card = true; panels(true); trace('ai', `${clockOf(e.t)}: ${TITLE[e.kind]}. Checked ${e.looked} plans, moved ${e.moved.length} visit${e.moved.length === 1 ? '' : 's'}.`);
  if (SC?.touched && !V.back) return;
  if (e.kind === 'crash') { V.sel = 't1'; fit([...linesOf(D.g, e.shifts[0].old), ...linesOf(D.g, e.shifts[0].arcs)].flatMap((l) => l.p)); }
  if (e.kind === 'urgent') { const j = D.jobs.get('J-20499'); V.sel = e.who[0].id; fit([j.at, ...e.who.filter((w) => w.ok).slice(0, 4).map((w) => { const v = D.van(w.id, V.t); return [v.x, v.y]; })]); }
  if (e.kind === 'parade') { V.sel = null; fit(linesOf(D.g, D.data.roads.parade.map((q) => q * 2)).flatMap((l) => l.p), { tilt: 0.95, turn: 0.35, min: 34 }); }
  if (e.kind === 'overrun') { V.sel = null; fit(e.moved.map((m) => D.jobs.get(m.id).at)); }
  if (e.kind === 'storm') { V.sel = null; const [x, y] = xy(-97.75, 30.292); SC?.go({ at: [x, y], d: 135, tilt: 0.7, turn: 0 }, 1700); }
  if (e.kind === 'clear') whole();
}

// ---------- every frame ----------
let lastReach = 0, rain = 0, els = {}, keys = new Set();
function frame(dt) {
  tick(dt); const { t, booked } = V, w = host.clientWidth, e = D.event(t), k = D.data.worlds[e?.w ?? 0], vans = D.ids.map((id) => D.van(id, t, booked)); let atYard = 0;
  for (const v of vans) if (v.state === 'yard' || v.state === 'home') { v.x += (atYard % 6) * 55 - 140; v.y -= 60 + Math.floor(atYard / 6) * 75; v.turn = Math.PI / 2; atYard++; }
  SC.vans(vans.map((v) => ({ x: v.x, y: v.y, turn: v.turn, big: v.id === V.sel, c: v.id === V.sel ? '#6d86ff' : v.state === 'driving' ? (booked ? '#f0b04a' : '#3cc7b8') : '#ffffff' })));
  SC.dots(D.visits(t, booked).map((v) => ({ x: v.job.at[0], y: v.job.at[1], c: v.late ? RED : v.state === 'done' ? '#a7b0bd' : v.state === 'now' ? TEAL : '#1b2330', k: v.state === 'now' ? 1.15 : v.job.id === 'J-20499' ? 1.5 : 1 })));
  // Routes: what is being driven now, and the whole day for the van you picked.
  const on = new Set(), draw = (id, o) => { on.add(id); SC.route(id, o); };
  for (const v of vans) if (v.path) { const s = v.id === V.sel; draw('r-' + v.id, { key: `${v.id}${v.path.arcs.length}-${v.path.arcs.at(-1)}-${v.path.to.toFixed(1)}-${booked}`, lines: [v.path], color: booked ? AMBER : s ? BLUE : TEAL, width: s ? 4.2 : 2.6, from: v.done, flow: s ? 14 : 0, order: s ? 6.6 : 6.1, alpha: V.sel && !s ? 0.45 : 0.95, grow: true }); }
  if (V.sel) { const v = vans.find((x) => x.id === V.sel); v.items.forEach((i, n) => { if (i[0] === 'd' && n > v.k) { const l = D.path(i); draw('n-' + n, { key: `${V.sel}${n}-${l.to.toFixed(1)}-${booked}`, lines: [l], color: booked ? AMBER : BLUE, width: 2.6, dash: 1.6, alpha: 0.6, order: 6.2 }); } }); }
  if (!booked) {
    if (e?.kind === 'crash' && t < 712) draw('old', { key: 'old', lines: linesOf(D.g, e.shifts[0].old), color: RED, width: 3, alpha: 0.75, order: 6.3 });
    if (e?.kind === 'urgent' && t < 718) { const T = tree(e); e.who.filter((x) => x.ok).slice(1, 4).forEach((x) => { if (T[x.id]) draw('w-' + x.id, { key: 'w' + x.id, lines: linesOf(D.g, T[x.id]), color: GREY, width: 2.4, dash: 1, alpha: 0.7, grow: true, order: 6.05 }); }); }
  }
  for (const n of ['crash', 'parade', 'flood']) if (k.includes(n === 'flood' ? 'storm' : n)) draw('x-' + n, { key: 'x' + n, lines: linesOf(D.g, D.data.roads[n].map((q) => q * 2)), color: RED, width: 5, alpha: 0.9, pulse: true, order: 6.8 });
  for (const id of keys) if (!on.has(id)) SC.route(id, null); keys = on;
  rain += ((k.includes('storm') ? 1 : 0) - rain) * Math.min(1, dt * 1.5); SC.storm(xy(-97.75, 30.292), rain);
  if (V.reach && performance.now() - lastReach > 2500) { lastReach = performance.now(); const from = vans.filter((v) => v.state !== 'driving' || v.path).map((v) => D.node(v.x, v.y)), r = reach(D.g, [...new Set(from)], D.world(t)); SC.minutes(r.T); }
  SC.reach(V.reach ? 20 : 0);
  marks(vans, k, w);
}
let trees = null;
function tree(e) { if (trees) return trees; trees = {}; const j = D.jobs.get('J-20499'), to = D.node(...j.at); for (const x of e.who.filter((q) => q.ok).slice(1, 4)) { const v = D.van(x.id, e.t), n = D.node(v.x, v.y), r = reach(D.g, n, D.worlds[e.w], [to]), out = []; let c = to; while (r.by[c] >= 0) { const q = r.by[c]; out.push(q); c = q & 1 ? D.g.b[q >> 1] : D.g.a[q >> 1]; } trees[x.id] = out.reverse(); } return trees; }

// Names on the map. HTML, so they stay sharp and can be read by a screen reader.
const AREAS = [['Downtown', -97.7431, 30.2675, 130], ['UT Austin', -97.7366, 30.2862, 110], ['Lady Bird Lake', -97.7235, 30.2475, 110, 'w'], ['Zilker Park', -97.7725, 30.2668, 110], ['The Domain', -97.7253, 30.4021, 150], ['Mueller', -97.7055, 30.2985, 110], ['South Congress', -97.7496, 30.2452, 80], ['Hyde Park', -97.7300, 30.3055, 80], ['East Austin', -97.7130, 30.2640, 90], ['Airport', -97.6699, 30.2020, 150], ['Lake Austin', -97.7860, 30.3150, 130, 'w']].map(([n, lo, la, far, c]) => ({ n, p: xy(lo, la), far, c }));
function marks(vans, k, w) {
  const lay = document.querySelector('#om-marks'); if (!lay) return; const d = SC.view().d, used = new Set();
  const put = (id, cls, html, x, y, up, show = true) => { used.add(id); let el = els[id]; if (!el || el.parentNode !== lay) { el = els[id] = document.createElement(id[0] === 'v' ? 'button' : 'div'); el.dataset.k = id; lay.append(el); if (id[0] === 'v') el.onclick = () => { V.back = false; follow(V.sel === id.slice(2) ? null : id.slice(2)); panels(true); }; } if (el._c !== cls) { el.className = el._c = cls; } if (el._h !== html) { el.innerHTML = el._h = html; } const [sx, sy, ok] = SC.screen(x, y, up); el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; el.style.visibility = ok && show ? 'visible' : 'hidden'; };
  AREAS.forEach((a, i) => put('a-' + i, 'om-area ' + (a.c || ''), a.n, a.p[0], a.p[1], 0, d < a.far && !(w < 560 && d > a.far * 0.7)));
  put('hq', 'om-hq', `${ic('home')}<b>Corva HQ</b>`, ...D.yard, 0);
  for (const v of vans) {
    const s = v.id === V.sel, drive = v.state === 'driving'; if (!drive && !s && (d > 95 || v.state === 'yard' || v.state === 'home')) continue;
    put('v-' + v.id, `om-van ${drive ? 'go' : ''} ${s ? 'sel' : ''} ${V.booked ? 'bk' : ''}`, `<b>${esc(first(v.id))}</b>${drive ? `<i>${v.job ? mins(v.eta - V.t) : 'to HQ'}</i>` : ''}`, v.x, v.y, SC.scale() * 1.5, true);
  }
  const mid = (es) => { const l = D.g.shape(es[Math.floor(es.length / 2)]); return l[Math.floor(l.length / 2)]; }, R = D.data.roads;
  if (k.includes('crash')) put('e-c', 'om-ev', `${ic('bolt')}<b>Crash</b>`, ...mid(R.crash), 0); if (k.includes('parade')) put('e-p', 'om-ev am', `${ic('users')}<b>Parade, street closed</b>`, ...mid(R.parade), 0); if (k.includes('storm')) put('e-s', 'om-ev', `${ic('bolt')}<b>Low crossing flooded</b>`, ...mid(R.flood), 0);
  const u = D.visits(V.t, V.booked).find((x) => x.job.id === 'J-20499'); if (u?.state === 'next') put('e-u', 'om-ev', `${ic('tool')}<b>Burst pipe</b>`, ...u.job.at, 0);
  if (V.sel) { const v = vans.find((x) => x.id === V.sel), j = v.state === 'driving' ? v.job : v.next; if (j && j.id !== 'J-20499') put('d', 'om-to', `<b>${esc(at(j).c.name)}</b><i>${v.nextAt ? clockOf(v.state === 'driving' ? v.eta : v.nextAt) : ''}</i>`, ...j.at, 0); }
  for (const id in els) if (!used.has(id)) { els[id].remove(); delete els[id]; }
}

// ---------- panels ----------
const TITLE = { crash: 'Crash on MoPac', urgent: 'Emergency: burst pipe', parade: 'Parade on Congress Avenue', overrun: 'A visit is running 50 minutes over', storm: 'Storm over central Austin', clear: 'All streets open again' };
function build(box) {
  els = {};
  box.innerHTML = `<div class="om-marks" id="om-marks"></div>
  <div class="om-top glassy"><b id="om-clock"></b><span id="om-stat"></span></div>
  <div class="om-note glassy" id="om-note" role="status"></div>
  <div class="om-left glassy"><div class="om-tabs"><button data-tab="live">Technicians</button><button data-tab="eff">Efficiency</button></div><div class="om-list" id="om-list"></div></div>
  <div class="om-right" id="om-right"></div>
  <div class="om-bar glassy"><button class="om-ib" id="om-play" aria-label="Play or pause"></button><div class="om-tl"><div class="om-evs" id="om-evs">${D.events.filter((e) => e.kind !== 'clear').map((e) => `<button data-t="${e.t}" class="${e.kind}" style="left:${((e.t - FIRST) / (LAST - FIRST)) * 100}%" aria-label="${clockOf(e.t)}, ${TITLE[e.kind]}" title="${clockOf(e.t)} · ${TITLE[e.kind]}"></button>`).join('')}</div><input type="range" id="om-t" min="${FIRST}" max="${LAST}" step="0.5" aria-label="Time of day"><div class="om-hrs">${[7, 9, 11, 13, 15, 17].map((h) => `<span style="left:${((h * 60 - FIRST) / (LAST - FIRST)) * 100}%">${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}</span>`).join('')}</div></div>
    <button class="om-ch" id="om-speed"></button><button class="om-ch" id="om-cmp" title="Replay the same day the way it was booked, without the planner"></button><button class="om-ch" id="om-reach" title="Color every street by the minutes the nearest van needs to get there">Reach</button><button class="om-ch" id="om-all">Whole city</button></div>
  <div class="om-leg glassy" id="om-leg"><span>Minutes to the nearest van</span><i></i><small><span>0</span><span>10</span><span>20+</span></small></div>
  <div class="om-src">Streets: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>. Aerial photos: USGS</div>`;
  box.prepend(host); const $ = (q) => box.querySelector(q);
  box.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { V.tab = b.dataset.tab; panels(true); }));
  $('#om-play').onclick = () => { if (V.t >= LAST) jump(FIRST); V.play = !V.play; panels(true); };
  $('#om-t').oninput = (e) => { jump(+e.target.value); };
  $('#om-evs').onclick = (e) => { const t = +e.target.dataset.t; if (!t) return; V.booked = false; V.play = true; V.back = true; jump(t - 0.4); };
  $('#om-speed').onclick = () => { V.speed = V.speed === 30 ? 120 : V.speed === 120 ? 600 : 30; panels(true); };
  $('#om-cmp').onclick = () => { V.booked = !V.booked; panels(true); };
  $('#om-reach').onclick = () => { V.reach = !V.reach; lastReach = 0; if (V.reach) whole(); panels(true); };
  $('#om-all').onclick = () => { V.sel = null; V.back = false; whole(); panels(true); };
  $('#om-list').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { V.back = false; follow(V.sel === b.dataset.v ? null : b.dataset.v); panels(true); } };
  $('#om-right').onclick = (e) => { if (e.target.closest('#om-x')) { V.card = false; panels(true); } const s = e.target.closest('#om-send'); if (s) { V.sent[V.shown] = true; toast('Texts sent (test mode, nobody was messaged)'); panels(true); } const o = e.target.closest('[data-job]'); if (o && db.byId.get(o.dataset.job)) X.openJob(o.dataset.job); };
}
let html = {};
const set = (box, q, h) => { const el = box.querySelector(q); if (el && (html[q] !== h || !el._on)) { const s = el.scrollTop; el.innerHTML = html[q] = h; el._on = 1; el.scrollTop = s; } };
function panels() {
  const box = document.querySelector('#om'); if (!D || !box?.querySelector('#om-clock')) return; const { t, booked } = V, vans = D.ids.map((id) => D.van(id, t, booked)), go = vans.filter((v) => v.state === 'driving'), vis = D.visits(t, booked), late = vis.filter((v) => v.late).length;
  set(box, '#om-clock', clockOf(t)); set(box, '#om-stat', `<span>${go.length} driving</span><span>${vans.filter((v) => v.state === 'working').length} on a job</span><span>${vis.filter((v) => v.state === 'done').length} of ${vis.length} visits done</span><span class="${late ? 'bad' : 'ok'}">${late ? `${late} late today` : 'nobody late'}</span>`);
  box.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === V.tab)); box.classList.toggle('reach', V.reach);
  set(box, '#om-play', V.play ? '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><rect x="2" y="1" width="3" height="10" rx="1"/><rect x="7" y="1" width="3" height="10" rx="1"/></svg>' : '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M3 1.2v9.6a.6.6 0 0 0 .9.5l7.3-4.8a.6.6 0 0 0 0-1L3.9.7a.6.6 0 0 0-.9.5z"/></svg>');
  set(box, '#om-speed', `${V.speed}×<span> speed</span>`); set(box, '#om-cmp', booked ? 'As booked' : 'With AI'); box.querySelector('#om-cmp').classList.toggle('warn', booked); box.querySelector('#om-reach').classList.toggle('on', V.reach);
  const s = box.querySelector('#om-t'); if (document.activeElement !== s || V.play) s.value = t; s.style.setProperty('--p', ((t - FIRST) / (LAST - FIRST)) * 100 + '%');
  set(box, '#om-list', V.tab === 'eff' ? efficiency(t, booked) : list(vans));
  set(box, '#om-right', (V.sel && !(V.card && V.shown && !booked) ? vanCard(vans.find((v) => v.id === V.sel)) : booked ? bookedCard() : V.card && V.shown ? eventCard(D.events.find((e) => e.kind === V.shown)) : planCard()));
}
const ORDER = { driving: 0, arrived: 1, working: 2, between: 3, yard: 4, home: 5 };
function list(vans) {
  return vans.slice().sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.eta || a.until || 0) - (b.eta || b.until || 0)).map((v) => {
    const n = v.job ? at(v.job).c.name : '', [what, when, small] = v.state === 'driving' ? (v.job ? [n, mins(v.eta - V.t), clockOf(v.eta)] : ['Back to HQ', mins(v.eta - V.t), clockOf(v.eta)]) : v.state === 'working' ? [`At ${n}`, 'until', clockOf(v.until)] : v.state === 'arrived' ? [`Arrived at ${n}`, '', ''] : v.next ? [`Next: ${at(v.next).c.name}`, 'at', clockOf(v.nextAt)] : ['Done for today', '', ''];
    return `<button class="om-row ${v.state} ${v.id === V.sel ? 'on' : ''}" data-v="${v.id}"><i></i><span><b>${esc(person(v.id).name)}</b><small>${esc(what)}</small></span><span class="n"><b>${when}</b><small>${small}</small></span></button>`;
  }).join('');
}
function efficiency(t, booked) {
  const rows = D.ids.map((id) => D.tally(id, t, booked)).map((r) => ({ ...r, k: r.work / (r.work + r.drive || 1) })).sort((a, b) => b.k - a.k), sum = (f) => rows.reduce((s, r) => s + r[f], 0), all = sum('work') / (sum('work') + sum('drive') || 1);
  return `<div class="om-eff"><b>${Math.round(all * 100)}%</b><span>of their working time goes to jobs, the rest to driving</span></div>${rows.map((r) => `<button class="om-row ef ${r.id === V.sel ? 'on' : ''}" data-v="${r.id}"><span><b>${esc(person(r.id).name)}</b><em><u style="width:${(r.k * 100).toFixed(0)}%"></u></em><small>${r.visits} visit${r.visits === 1 ? '' : 's'} · ${Math.round(r.miles)} mi · ${r.late ? `${r.late} late` : 'on time'}</small></span><span class="n"><b>${Math.round(r.k * 100)}%</b></span></button>`).join('')}`;
}
const card = (cls, title, body, foot = '') => `<section class="om-card glassy ${cls}"><button id="om-x" aria-label="Close">×</button><h3>${title}</h3>${body}${foot ? `<footer>${foot}</footer>` : ''}</section>`;
const done = (e) => `${ic('spark')}${e.looked.toLocaleString('en-US')} plans checked`;
function eventCard(e) {
  if (e.kind === 'crash') { const s = e.shifts[0], j = D.jobs.get('J-20481'); return card('ai', TITLE.crash, `<p>${first('t1')} was heading into it. The planner sent the van another way.</p><div class="om-vs"><div><small>Old route</small><s>${clockOf(s.stay)}</s></div><div><small>New route</small><b>${clockOf(s.now)}</b></div><div class="win"><small>Saved</small><b>${s.stay - s.now} min</b></div></div><p class="muted">${esc(at(j).c.contact)} at ${esc(at(j).c.name)} sees the new arrival time.</p>`, done(e)); }
  if (e.kind === 'urgent') { const j = D.jobs.get('J-20499'), top = e.who.filter((w) => w.ok).slice(0, 4), un = e.who.filter((w) => !w.ok).length; return card('ai', TITLE.urgent, `<p>${esc(at(j).c.name)}, ${esc(street(j))}. Who should go?</p><table class="om-who"><tbody>${top.map((w, i) => `<tr class="${i ? '' : 'pick'}"><td><b>${esc(person(w.id).name)}</b><small>${w.busy ? `busy until ${clockOf(w.free)}` : 'free now'}</small></td><td>${w.drive} min<small>drive</small></td><td>${w.kits || 'None'}<small>leak kits</small></td><td>${clockOf(w.at)}<small>there</small></td></tr>`).join('')}</tbody></table><p class="muted">${un} others ruled out: no plumbing skill, or a visit that cannot move.${e.moved.length ? ` ${e.moved.length} of ${first(top[0].id)}'s later visits start later, still inside the promised times.` : ''}</p>`, done(e)); }
  if (e.kind === 'parade') return card('ai', TITLE.parade, `<p>The street is closed from ${clockOf(738)} to ${clockOf(935)}. ${D.data.crossed.parade} planned drives crossed it. Both now go around, and nobody is late.</p>`, done(e));
  if (e.kind === 'overrun') { const late = e.moved.filter((m) => m.late > 1), txt = e.moved.filter((m) => Math.abs(m.now - m.first) > 9), m = txt[0]; return card('ai', TITLE.overrun, `<p>${first(e.van)} is still at ${esc(at(D.jobs.get(e.job)).c.name)}. ${late.length} customers would have waited up to ${Math.max(...late.map((x) => x.late))} minutes past their time.</p><ul class="om-mv">${e.moved.map((x) => `<li><span>${esc(at(D.jobs.get(x.id)).c.name)}</span><em>${x.from === x.to ? first(x.to) : `${first(x.from)} → ${first(x.to)}`}</em><b>${clockOf(x.now)}</b></li>`).join('')}</ul><p class="ok">Now nobody is late.</p>${m ? `<blockquote>Hi ${esc(at(D.jobs.get(m.id)).c.contact.split(' ')[0])}, your ${esc(D.jobs.get(m.id).svc.toLowerCase().replace(/^ac /, 'AC '))} today is now at ${clockOf(m.now)} with ${first(m.to)}. Reply if that does not suit you.</blockquote><button class="btn sm pri" id="om-send" ${V.sent.overrun ? 'disabled' : ''}>${V.sent.overrun ? 'Sent' : `Send ${txt.length} texts`}</button>` : ''}`, done(e)); }
  if (e.kind === 'storm') return card('ai', TITLE.storm, `<p>N Lamar floods at the low crossing, so it is off the map until the water is down. Drives nearby are planned 30% slower.</p><p class="ok">Every visit still fits.</p>`, done(e));
  return planCard();
}
function planCard() {
  const p = D.data.totals.plan, b = D.data.totals.booked, row = (n, x, y, u = '') => `<tr><td>${n}</td><td><s>${x}${u}</s></td><td><b>${y}${u}</b></td></tr>`;
  return card('', 'Today with the planner', `<table class="om-tot"><thead><tr><td></td><td>As booked</td><td>With AI</td></tr></thead><tbody>${row('Miles driven', b.miles, p.miles)}${row('Hours driving', Math.round(b.drive / 60), Math.round(p.drive / 60))}${row('Late visits', b.lates, p.lates)}</tbody></table>`, `${ic('spark')}${D.data.tried.toLocaleString('en-US')} plans checked today`);
}
function bookedCard() { const b = D.data.totals.booked, p = D.data.totals.plan; return `<section class="om-card glassy bk"><h3>The same day, as it was booked</h3><p>Each visit went to whoever was free when the phone rang. Same visits, same crash, same storm.</p><div class="om-vs"><div><small>Miles</small><b>${b.miles}</b></div><div><small>Late visits</small><b>${b.lates}</b></div><div><small>With AI</small><b>${p.miles} mi, ${p.lates} late</b></div></div></section>`; }
function vanCard(v) {
  const p = person(v.id), stops = v.items.filter((i) => i[0] === 'w').map((i) => ({ j: D.jobs.get(i[1]), a: i[2], b: i[3] })), left = stops.filter((s) => s.b > V.t), [lon, lat] = lonlat(v.x, v.y), pt = (q) => q.map((n) => n.toFixed(5)).join(','), all = left.map((s) => pt([PLACES[s.j.site][2], PLACES[s.j.site][1]]));
  const url = all.length ? `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${pt([lat, lon])}&destination=${all.at(-1)}${all.length > 1 ? `&waypoints=${encodeURIComponent(all.slice(0, -1).join('|'))}` : ''}` : null;
  return `<section class="om-card glassy"><h3>${esc(p.name)}</h3><p class="muted">${esc(p.skills || p.title)}</p><ol class="om-st">${stops.map((s) => `<li class="${s.b <= V.t ? 'done' : s.a <= V.t ? 'now' : ''}" data-job="${s.j.id}"><time>${clockOf(s.a)}</time><span><b>${esc(at(s.j).c.name)}</b><small>${esc(s.j.svc)} · ${esc(street(s.j))}</small></span></li>`).join('')}</ol>${url ? `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">${ic('pin')}Open this route in Google Maps</a>` : ''}</section>`;
}
