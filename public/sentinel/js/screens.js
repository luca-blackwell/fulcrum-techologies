// The big screens that take the place of the map: the live globe, the drone's
// own view (night camera, laser map, charts) and the heat camera at the coast.
import * as M from './map.js';
import * as Globe from './globe.js';
import * as Air from './flightview.js';
import * as Yard from './drone.js';
import { drawChart } from './charts.js';
import { frameAt } from './engine.js';
import { FENCE } from './world.js';
import { NOW, kind } from './live.js';
import { SITES, COMPANY } from './sites.js';
import { SITE } from './sat.js';
import { thermal, OUTCOME } from './how.js';
import { KINDS } from './vision.js';
import { $, esc, dist } from './util.js';

const narrow = () => innerWidth < 820 && innerHeight > 500, tight = () => narrow() || innerHeight < 500;
let name = 'map', now = { t: 0, u: 0 };
export const current = () => name;

/** A cut goes through a short moment of dark, like in a film. */
export function veil() { let v = $('#veil'); if (!v) { v = document.createElement('div'); v.id = 'veil'; $('#app').append(v); } v.getAnimations().forEach(a => a.cancel()); v.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }); }

/** Shows one screen. `o` says what is on it. */
export function show(next, o = {}) {
  const was = name; name = next; if (was !== next && !(was === 'globe' && next === 'dive') && !(was === 'dive' && next === 'map')) veil(); $('#app').dataset.scene = next; $('#result').hidden = true;
  if (next !== 'sea' && was === 'sea') $('#map').style.cssText = '';
  if (next === 'globe') { Globe.pinsEl().style.opacity = 1; Globe.show({ warnings: 0, heat: 1, pins: true, reach: false, names: null, sats: true, light: false, lift: narrow() ? 0 : 84, still: false, ...o }); M.setStage({ draw: globe }); hud(o.hud); }
  else if (next === 'dive') { Globe.show({ warnings: 0, heat: 0, reach: false, sats: false, names: p => (p.s === SITES[0] ? `${SITES[0].name}<small>power plant</small>` : ''), still: true }); M.put(0, 0, 26, 0.0001, 0); M.setStage({ map: true, draw: dive }); }
  else if (next === 'flight') M.setStage({ draw: flight });
  else if (next === 'sea') { $('#map').style.cssText = seat($('.v.pts')); M.setStage({ map: true, marks: true, draw: sea }); }
  else M.setStage(null);
}
export const tick = (t, u) => { now = { t, u }; };
const seat = el => { const a = el.getBoundingClientRect(), b = $('#app').getBoundingClientRect(); return `inset:auto;left:${a.left - b.left}px;top:${a.top - b.top}px;width:${a.width}px;height:${a.height}px`; };
addEventListener('resize', () => { if (name === 'sea') $('#map').style.cssText = seat($('.v.pts')); });

// ---------- the live globe ----------
const time = at => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), n0 = v => Math.round(v).toLocaleString('en-US');
function hud(part) {
  if (!NOW) return; const N = NOW, kinds = new Map(); for (const w of N.alerts.list) { const [, c, label] = kind(w.what); kinds.set(label, [c, (kinds.get(label)?.[1] || 0) + 1]); }
  const live = d => (d.old ? `saved ${new Date(d.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time(d.at)}` : `updated ${time(d.at)}`), row = (n, s, small = '') => `<p><b>${n}</b><span>${s}${small && `<small>${small}</small>`}</span></p>`, near = N.near;
  const storms = `<div class="kinds">${[...kinds].sort((a, b) => b[1][1] - a[1][1]).map(([k, [c, n]]) => `<span><i style="background:${c}"></i>${esc(k)} ${n}</span>`).join('')}</div>`;
  $('#hud').innerHTML = ({
    all: () => row(n0(N.alerts.list.length), 'storm warnings on land', `National Weather Service, ${live(N.alerts)}`) + storms + row(n0(N.heat.list.length), 'hot spots seen from space', `NASA, last 24 hours, ${live(N.heat)}`),
    company: () => row(SITES.length, `sites of ${COMPANY}`, 'the company is made up, the weather is real'),
    risk: () => row(`${N.risk.length} of ${SITES.length}`, N.risk.length === 1 ? 'site is inside a storm warning' : 'sites are inside a storm warning', live(N.alerts)) + N.risk.slice(0, 4).map(r => `<p class="s"><i style="background:${kind(r.warnings[0].what)[1]}"></i><span>${esc(r.site.name)}<small>${esc(r.warnings[0].what)}</small></span></p>`).join(''),
    near: () => (near ? row(`${near.miles < 10 ? near.miles.toFixed(1) : n0(near.miles)} mi`, `from ${esc(near.site.name)} to the closest hot spot`, `NASA, ${live(N.heat)}`) : ''),
  }[part] || (() => ''))();
}
const globe = ({ renderer, w, h, now: t, dt }) => Globe.draw(renderer, w, h, t, dt);
// One camera from space to the site: the globe gets see-through at the end, with the 3D map right below it.
const TOP = 2600, LOW = 9.5, KM = 1.609;
function dive({ renderer, w, h, now: t, dt }) {
  const u = Math.min(1, now.u * 1.12), miles = Globe.fall(TOP, LOW, u);
  const k = 1 - Math.max(0, Math.min(1, (miles - 220) / 1500)), soft = k * k * (3 - 2 * k); Globe.put({ lat: 38 + (SITE.lat - 38) * soft, lon: -112 + (SITE.lon + 112) * soft, miles });
  const km = miles * KM; if (km < 34) M.put(0, 0, km, 0.0001, 0);
  const fade = Math.max(0, Math.min(1, (km - 17) / 8)); Globe.pinsEl().style.opacity = fade; if (fade < 0.004) return;
  if (fade > 0.996) renderer.clear(); // nothing of the map shows through yet
  const auto = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); Globe.draw(renderer, w, h, t, dt, fade); renderer.autoClear = auto;
}

// ---------- the drone's screen ----------
const box = el => ({ x: el.offsetLeft + el.offsetParent.offsetLeft, y: el.offsetTop + el.offsetParent.offsetTop, w: el.clientWidth, h: el.clientHeight });
function pen(cv) { const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); } const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); return g; }
const label = (g, s, x, y, bg, ink) => { g.font = '600 12px Inter, sans-serif'; const w = g.measureText(s).width + 14; g.fillStyle = bg; g.fillRect(x, y - 20, w, 20); g.fillStyle = ink; g.textAlign = 'left'; g.fillText(s, x + 7, y - 6); };
let chartF = null, chartS = null;
const only = (renderer, r, H, f) => { renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h); renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h); renderer.setScissorTest(true); f(); };
function flight({ renderer, w, h, now: ms, small, dpr }) {
  const t = now.t, a = box($('.v.cam')), b = box($('.v.pts')), m = Air.moment(t), auto = renderer.autoClear; if (a.w < 9 || a.h < 9) return;
  renderer.autoClear = false; renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.clear();
  const N = Air.drawNight(renderer, t, a.w, a.h, ms, small); only(renderer, a, h, N.render); Air.setPicture({ cv: M.canvas(), x: a.x * dpr, y: a.y * dpr, w: a.w * dpr, h: a.h * dpr });
  if (b.w > 9 && b.h > 9) { const L = Air.drawLaser(renderer, t, b.w, b.h, dpr); only(renderer, b, h, () => { renderer.clearDepth(); L.render(); }); }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.autoClear = auto;
  const g = pen($('.v.cam canvas')), q = N.box();
  if (q) { const on = m.mode === 'follow', c = on ? '#4ee08f' : '#8fb4ff'; g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(...q); label(g, `${on ? 'Following' : 'Person'} · ${m.feet} ft`, q[0] - 1, q[1] - 1, c, '#04120a'); }
  tags(['Night camera', 'Simulated flight'], ['Laser map', 'Color: height above the ground'], { ready: 'On its dock', takeoff: 'Taking off', search: 'Flying there', follow: 'Following, 30 ft away' }[m.mode], m.mode);
  drawChart($('#charts'), chartF ||= Air.flightChart(), t, tight());
}
let tagged = '';
function tags(a, b, state, cls) { const k = [a, b, state].join(); if (k === tagged) return; tagged = k; $('.v.cam .tags').innerHTML = a.map((s, i) => `<b class="${i ? 'dim' : ''}">${s}</b>`).join('') + `<b class="state ${cls}">${state}</b>`; $('.v.pts .tags').innerHTML = b.map((s, i) => `<b class="${i ? 'dim' : ''}">${s}</b>`).join(''); }
/** The flight, worked out in advance. */
export const ready = () => Air.prepare();
export const peopleReady = () => Air.peopleReady();
export function warm() { return Air.more(innerWidth < 820 ? 24 : 12, innerWidth < 820 ? 110 : undefined); }

// ---------- the heat camera at the coast ----------
const SEA = [9.25, 27], COLOR = ['#ff7a5c', '#73e2ff', '#ffd24a'];
function seaChart() {
  const c = [(FENCE[0][0] + FENCE[2][0]) / 2, (FENCE[0][1] + FENCE[2][1]) / 2], T = Array.from({ length: (SEA[1] - SEA[0]) * 4 + 1 }, (_, i) => frameAt(SEA[0] + i / 4).swarm), ids = ['A', 'B', 'C'];
  const L = f => ids.map((id, i) => [`Drone ${i + 1}`, COLOR[i], T.map((s, k) => { const d = s.find(q => q.id === id), p = T[Math.max(0, k - 2)].find(q => q.id === id); return d ? f(d, p, k) : NaN; })]);
  return { length: (SEA[1] - SEA[0]) * 15, step: 3.75, tick: 30, unit: 'seconds', bands: [{ from: 0, to: 93, name: 'radar and radio', color: 'rgba(255,170,64,.18)' }, { from: 93, to: 266, name: 'the camera sees them', color: 'rgba(64,200,110,.18)' }], rows: [
    { name: 'speed', unit: 'mph', max: 60, lines: L((d, p, k) => (p && k > 1 ? dist(d.p, p.p) / 7.5 * 3600 * 0.6214 : NaN)) }, { name: 'height', unit: 'ft', max: 420, lines: L(d => d.alt * 3.281) }, { name: 'distance', unit: 'mi', digits: 1, max: 3, lines: L(d => dist(d.p, c) * 0.6214) }] };
}
function sea({ now: ms }) {
  const g = pen($('.v.cam canvas')), W = $('.v.cam').clientWidth, H = $('.v.cam').clientHeight, { i, r, sheet } = thermal(ms), k = Math.max(W / 320, H / 256), ox = (W - 320 * k) / 2, oy = (H - 256 * k) / 2;
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, W, H); sheet.draw(g, i, ox, oy, 320 * k, 256 * k);
  for (const d of r?.list || []) { const x = ox + d.x * k, y = oy + d.y * k, w = Math.max(30, d.w * k), h = Math.max(26, d.h * k), c = d.kind ? '#7cc4ff' : '#4ee08f'; g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(x - w / 2, y - h / 2, w, h); label(g, KINDS[d.kind][0].toUpperCase() + KINDS[d.kind].slice(1), Math.min(W - 90, x - w / 2 - 1), y - h / 2 - 1, c, '#04120a'); }
  tags(['Heat camera', 'Real video, from another place'], ['The coast', 'Example night'], now.t < 15.5 ? 'Checking the echo' : 'Following each one', 'follow');
  chartS ||= seaChart(); drawChart($('#charts'), chartS, Math.max(0, Math.min(chartS.length, (now.t - SEA[0]) * 15)), tight());
}

// ---------- what it comes down to ----------
export function result(which) {
  const el = $('#result'), O = OUTCOME(), a = O.list[0], b = O.list.find(r => r.line.kv > 50), crew = { E41: 'Engine 41', E17: 'Engine 17' }[O.crews[0].id], F = Air.prepare(), there = F.track.find(s => s.t > 26.5 && Math.hypot(...Yard.guardAt(s.t).map((v, i) => v - s.person[i])) < 8), row = (n, s, small) => `<p><b>${n}</b><span>${s}<small>${small}</small></span></p>`;
  el.innerHTML = which === 'fire'
    ? row(`${a.minutes} min`, 'until the fire reaches the line to Pine Hollow', `${n0(a.customers)} homes and shops get their power through it`) + row(`${b.minutes} min`, 'until it reaches the main line', `${n0(b.customers)} homes and shops behind it`) + row(`${O.crews[0].miles.toFixed(1)} mi`, 'to the closest fire crew', crew)
    : row('75 s', 'from the first echo to the drone pilot', 'three drones, one pilot beside the road') + row(`${a.minutes} min`, 'of warning before the fire reaches a power line', `${n0(a.customers)} homes and shops`) + row(`${Math.round(there?.t || 31)} s`, 'from takeoff to a guard beside the intruder', 'on film the whole time');
  el.hidden = false;
}
