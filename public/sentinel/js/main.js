// Sentinel: a short film. It opens on the real Earth of this moment (globe.js),
// dives to one made-up site, and plays an example night there. Nothing here can
// be changed by a visitor. The big screen shows the story (map.js, screens.js), the
// card beside it how each part works with its code (how.js), and the shared guide
// tells it (guide/script.json).

import { loadTerrain, G } from './terrain.js';
import * as M from './map.js';
import { run, frameAt, END, SIM, TWR3_DOWN, SATPASS } from './engine.js';
import { PLACES, DEVICES, GRID, TEAMS, SUSPECT_PLATE } from './world.js';
import { IGNITION, WIND, NONE, burnStats } from './fire.js';
import { $, esc, clock, compass } from './util.js';
import { ENS } from './ensemble.js';
import { look, toLocal } from './sat.js';
import { INSIDE } from './intruder.js';
import { mountCard, forecast, warmUp, loadAI, wind, MAST, OUTCOME } from './how.js';
import * as Globe from './globe.js';
import * as Screen from './screens.js';
import { load } from './live.js';
import { COAST } from './sites.js';
import { createGuide } from '/guide/guide.js';

const S = { t: 1, u: 0, spot: null, card: null, layers: {} };
const LAYERS = { sensors: false, tracks: true, fire: true, odds: false, wind: false, grid: false, comms: false, clean: false };
// Narrow screens and phones held sideways: the card sits above the map.
const small = () => innerWidth < 820, phone = () => small() && innerHeight > 500;
// On a phone there is room for one thing: these cards show their picture, all others the map.
const PICTURE = new Set(['flicker', 'sky', 'smoke', 'points', 'compare', 'photo']);
let dirty = true;

(async function boot() {
  const [, , world] = await Promise.all([loadTerrain(), loadAI(), load()]);
  await M.init($('#map')); const people = Promise.all([M.peopleReady(), Screen.peopleReady()]);
  run();
  buildStatics();
  await Globe.build(world); $('#map').append(Globe.pinsEl());
  $('#loading').classList.add('gone');
  await people; rehearse(); opening();
  requestAnimationFrame(loop);
  guide.open();
  forecast().then(e => { M.setProb(e.prob); dirty = true; });
  warmUp();
  (function laser() { if (!Screen.warm()) setTimeout(laser, 30); })(); // the drone's laser map, a little at a time
  if (new URLSearchParams(location.search).has('debug')) window.__sentinel = { S, SIM, M, frameAt, guide, stage, Globe, Screen, dirty: () => { dirty = true; } };
})();

// ---------------- the story ----------------
// A camera: place, km away, how far it leans back, compass angle, then how much it
// turns and how much closer it comes during the line.
const YARD = [-4.42, -1.80, 0.95, 1.12, 0.35, -0.10, 0.08], SEA = [-6.0, -1.15, 5.2, 1.02, -1.1, 0.06, 0.05], AREA = [-3.95, -1.85, 2.1, 1.08, -0.75, 0.10, 0.06];
const FIRE = [3.9, -3.2, 3.5, 1.14, -0.55, 0.10, 0.08], PASS = [2.2, -3.0, 8.5, 1.0, -0.35, 0.06, 0.06], SPREAD = [2.4, -3.1, 6.6, 0.92, -0.35, 0.08, 0.05], LINES = [1.3, -2.4, 8.2, 0.95, -0.25, 0.06, 0.04];
// Close to whoever walks along the fence.
const WALK = (u, t) => { const p = frameAt(t).person?.p || [-4.42, -2.1]; return [p[0], p[1] + 0.008, 0.19 - 0.03 * u, 1.22, 0.42 - 0.22 * u]; };
// Low over the water, right behind the three drones.
const chase = (u, t) => { const s = frameAt(t).swarm, m = k => s.reduce((v, d) => v + d.p[k], 0) / s.length, az = -1.74 + 0.14 * u; return [m(0) - 0.36 * Math.sin(az), m(1) + 0.36 * Math.cos(az), 1.30 - 0.15 * u, 1.36, az, 0, 0, 92]; };
const CAR = [-3.73, -2.3];
// They walk, wait and turn back at the speed of a real walk.
const PACE = u => (u < 0.55 ? 135.35 + u / 0.55 * 0.65 : u < 0.8 ? 136 + (u - 0.55) / 0.25 : 137 + (u - 0.8) / 0.2 * 0.25);
const walker = f => f.person?.p;
const mapper = f => f.drones.find(x => x.id === 'D-3').p;
// Over which place the globe is seen, how many miles up, and how far back the camera leans.
const PLANET = { lat: 27, lon: -98, miles: 6400, lean: 8 }, COUNTRY = { lat: 37.5, lon: -100, miles: 2900, lean: 16 };

// One line of the story: which card, which part of it, which minutes of the
// night to play, and where the camera is.
function line(id, part, from, to, shot, spot, layers = {}, o = {}) {
  const when = o.when || (u => from + (to - from) * u);
  const fly = (u, first) => {
    let [x, y, d, tilt, az, turn = 0, push = 0, alt = 0] = typeof shot === 'function' ? shot(u, when(u)) : shot; az += turn * (u - 0.5); d *= 1 - push * u;
    const mid = phone() && spot?.(frameAt(when(0.5))); if (mid) [x, y] = mid; // a narrow map keeps the thing itself in the middle
    const off = small() || o.sea ? 0 : 0.13 * d * Math.sin(tilt); // the subject stays above the guide
    M.aim(x + Math.sin(az) * off, y - Math.cos(az) * off, small() ? d * 1.15 : d, tilt, az, alt, first && !o.swoop && M.isFar(x, y, d));
  };
  return {
    // The light sits on the thing on the map, or on the part of the card she explains.
    round: spot ? 170 : 0,
    point: () => (spot && !(phone() && PICTURE.has(id)) ? shown($('.mk.spot')) : null),
    enter: async ({ sleep }) => {
      Screen.show(o.sea ? 'sea' : 'map', o); S.lines = !!o.result; if (o.result) Screen.result(o.result);
      S.spot = spot; S.t = when(0); S.u = 0; dirty = true;
      Object.assign(S.layers, LAYERS, layers);
      card(id, part, o.sea || o.map);
      M.settle(); fly(0, true);
      await sleep(300); // let the camera arrive
    },
    tick: u => { S.u = u; S.t = when(u); dirty = true; fly(u); Screen.tick(S.t, u); },
  };
}
// One line over the live globe. `to` is where the camera goes, `o` what lights up.
function world(id, part, to, seconds, o) {
  return {
    enter: () => { S.spot = null; S.u = 0; const far = Screen.current() === 'globe'; Screen.show('globe', o); Globe.fly(to, far ? seconds : 0); card(id, part, true); },
    tick: u => { S.u = u; Screen.tick(0, u); },
  };
}
// One line with the drone's own screen. `from` and `to` are seconds of its flight.
function flight(id, part, from, to) {
  return {
    enter: () => { S.spot = null; S.t = from; S.u = 0; Screen.show('flight'); Screen.tick(from, 0); card(id, part, true); },
    tick: u => { S.u = u; S.t = from + (to - from) * u; Screen.tick(S.t, u); },
  };
}
const dive = { enter: () => { S.spot = null; S.u = 0; Screen.show('dive'); Screen.tick(0, 0); card('dive', 'code', true); }, tick: u => { S.u = u; Screen.tick(0, u); } };
const shown = el => (el?.style.display === 'none' ? null : el);
const sea = { sea: true };
const stage = {
  live: [
    world('feeds', 'code', COUNTRY, 5, { warnings: 1, heat: 1, light: true, hud: 'all' }),
    dive,
  ],
  drones: [
    line('flicker', 'code', 14.3, 17.8, chase, null, { tracks: false, clean: true }, { map: true, swoop: true }),
    line('attend', 'code', 15.5, 20, SEA, null, {}, sea),
    line('pilot', 'code', 20, 24, AREA, () => CAR),
    line('track', 'code', 24, 27, SEA, null, {}, sea),
  ],
  fire: [
    line('heat', 'code', 77, 81, PASS, () => IGNITION),
    line('smoke', 'code', 88, 90, FIRE, () => IGNITION),
    line('odds', 'code', 95.2, 95.6, SPREAD, null, { odds: true }),
    line('correct', 'code', 118, 121, SPREAD, mapper),
    line('outcome', 'code', 121, 121.4, LINES, null, { grid: true, sensors: false }, { result: 'fire' }),
  ],
  fence: [
    line('walk', 'code', 0, 1, WALK, walker, {}, { when: PACE }),
    line('points', 'code', 141.5, 144, YARD, walker),
    line('compare', 'code', 144, 147, YARD, walker),
    line('photo', 'code', 147, 152, YARD, walker),
  ],
  flight: [
    flight('scan', 'see', 1.5, 10.5),
    flight('scan', 'code', 10.5, 17.5),
    flight('steer', 'code', 17.5, 24.5),
    flight('guard', 'code', 24.5, 34),
  ],
  end: [
    line('steps', 'see', 181, 184, LINES, null, { grid: true }, { result: 'all' }),
    line('steps', 'more', 184, 185, LINES, null, { grid: true }, { result: 'all' }),
    world('points', 'more', PLANET, 0, { warnings: 0.5, heat: 1 }),
    world('feeds', 'see', { ...PLANET, lon: -88 }, 8, { warnings: 0.5, heat: 1 }),
  ],
};
const guide = createGuide({
  id: 'sentinel',
  base: '/sentinel/guide/',
  watch: true,
  steps: [['live', 'Right now'], ['drones', 'Drones from the sea'], ['fire', 'A fire in the hills'], ['fence', 'Someone at the fence'], ['flight', 'The drone follows'], ['end', 'What you get']],
  kicker: 'Live demo · Built by Fulcrum · made-up company',
  sentence: '<b>Sentinel</b> watches over every site of a power company with AI. It opens on the real storms of this minute, then follows one night at one site, with the code beside every scene.',
  length: 'Two and a half minutes, with sound and subtitles',
  hood: false,   // the technical part is on the card beside the map
  stage,
  built: '/sentinel/how-its-built/',
  more: [{ href: '/sentinel/how-its-built/', label: 'How it works' }],
  onEnd: () => { opening(); guide.open(); },
});

// Every scene once, behind the loading screen: whatever is drawn for the first time takes a moment.
function rehearse() {
  const at = (t, x, y, d, tilt, layers = {}) => () => { S.t = t; Object.assign(S.layers, LAYERS, layers); mapUpdate(frameAt(t)); M.put(x, y, d, tilt, -0.5); };
  Screen.ready(); M.rehearse([() => { Screen.show('flight'); Screen.tick(5, 0); }, () => { Screen.show('map'); at(20, -4.4, -1.6, 2, 1.1)(); }, at(130, -4.4, -2, 0.5, 1.1, { grid: true }), at(118, 3, -3, 5, 1.1), at(16, -6.4, -1, 1.3, 1.36)]);
  S.t = 1; dirty = true;
}

// Before the film starts, and after it: the live Earth.
function opening() { S.spot = null; card('feeds', 'all', true); Screen.show('globe', { warnings: 0.5, heat: 1 }); Globe.fly(PLANET, 0); }

function card(id, part, big = false) {
  if ($('#app').classList.contains('code')) { stopped = false; code(false); }
  if (S.card?.id !== id) S.card = mountCard($('#how'), id);
  S.card.part(part);
  $('#app').dataset.view = !big && PICTURE.has(id) ? 'picture' : 'map';
}
// On a phone the code waits behind a small button. The film pauses while it is open.
let stopped = false;
function code(open) {
  $('#app').classList.toggle('code', open);
  $('#codeb').textContent = open ? 'Close' : 'See the code'; $('#codeb').setAttribute('aria-expanded', open);
  const p = $('.fg-box [data-c=pause]');
  if (open) { $('#how').scrollTop = 0; stopped = p?.getAttribute('aria-label') === 'Pause'; }
  if (stopped && p && p.getAttribute('aria-label') === (open ? 'Pause' : 'Play')) p.click();
}
$('#codeb').onclick = () => code(!$('#app').classList.contains('code'));
const droneName = (tr, f) => `Drone ${f.tracks.filter(x => x.domain === 'air').findIndex(x => x.id === tr.id) + 1}`;

// ---------------- the map ----------------
function buildStatics() {
  for (const l of GRID.lines) M.addStatic('grid', M.line(M.drape(l.pts, l.kv > 50 ? 40 : 18, 0.06), l.kv > 50 ? 0xa99bff : 0x7d6fe0, l.kv > 50 ? 0.34 : 0.22));
  for (const d of DEVICES.filter(d => d.kind === 'radar')) M.addStatic('sensors', M.line(M.drape(M.circle(d.p, d.range, 96), 30, 0.08), 0xffdf8a, 0.25, true));
  Object.assign(S.layers, LAYERS);
  M.setOverlay((i, j) => { const k = j * G + i, a = SIM.arr[k]; return [a === NONE ? 255 : Math.min(254, Math.round(a)), 255, 128, 0]; });
}

let paths = null;
const PATHS = () => (paths ||= (() => { const o = { A: [], B: [], C: [] }; for (let k = 0; k <= 45 * 8; k++) for (const d of frameAt(k / 8).swarm || []) o[d.id][k] = [...d.p, d.alt]; return o; })());

// ---------------- per-frame map update ----------------
function mapUpdate(f) {
  const L = S.layers;
  const u = M.uniforms();
  const known = S.t >= SATPASS.t; // nobody knows about the fire before the satellite sees it
  u.uFire.value = L.fire && known ? f.fm : -1;
  u.uPred.value = L.fire ? 1 : 0;
  u.uCov.value = 0; u.uWhat.value = 0;
  u.uEns.value = L.odds && ENS && f.fm >= 0 && S.t >= 90 ? 1 : 0;
  M.windField(L.wind, WIND.from, WIND.mph);
  for (const k of ['sensors', 'grid']) M.showLayer(k, L[k]);

  M.beginMarks(); M.beginDyn();
  M.setDrones([...(f.swarm || []).map(d => ({ id: 's' + d.id, p: d.p, alt: d.alt, size: L.tracks ? 0.05 : 0.13, v: [-4.43 - d.p[0], -1.6 - d.p[1]] })), ...f.drones.filter(d => d.mode !== 'docked').map(d => ({ id: d.id, p: d.p, alt: d.alt, ours: true }))]);
  M.setPerson(f.person && !L.clean ? f.person.p : null);
  // places
  for (const p of L.clean ? [] : PLACES) {
    if (['eoc', 'st17', 'st41', 'hosp'].includes(p.id) && M.cameraDistance() > 12) continue;
    M.mark('pl-' + p.id, `<span class="l">${esc(p.short)}</span>`, 'place' + (['plant', 'pine', 'town', 'port'].includes(p.id) ? ' big' : ''));
    M.placeMark('pl-' + p.id, p.p[0], p.p[1] + (p.kind === 'plant' ? 0.55 : 0.25), 30);
  }
  // devices
  if (L.sensors) for (const d of DEVICES) {
    if (d.kind === 'tower' && !L.comms && d.id !== 'TWR-3') continue;
    const off = d.id === 'TWR-3' && S.t >= TWR3_DOWN;
    M.mark('dv-' + d.id, `<span class="g"></span><span class="l">${d.id}</span>`, `dev ${d.kind}${off ? ' off' : ''}`);
    M.placeMark('dv-' + d.id, d.p[0], d.p[1], d.agl);
  }
  // raw detections + tentative tracks
  if (L.tracks && L.sensors) {
    f.raws.forEach((r, i) => { if (r.k === 'ais' || r.k === 'alpr') return; M.mark('rw-' + i, '<span class="g"></span>', 'raw ' + r.k); M.placeMark('rw-' + i, r.p[0], r.p[1], 60); });
    f.tentative.forEach((p, i) => { M.mark('tn-' + i, '<span class="g"></span>', 'tent'); M.placeMark('tn-' + i, p[0], p[1], 60); });
    // Pilot finding: one hyperbola per time difference, drawn while the remote control is transmitting.
    if (f.tdoa) {
      f.tdoa.hyp.forEach((h, i) => { if (h.length > 1) M.dline('hyp-' + i, M.drape(h, 25, 0.06), 0xff7ad9, 0.75, false, 'h' + i + h[24][0].toFixed(3) + h[24][1].toFixed(3)); });
      for (const r of f.tdoa.rx) M.dline('rx-' + r.id, M.drape(M.circle(r.p, 0.08 + 0.04 * Math.sin(S.t * 6), 24), 12, 0.03), 0xff7ad9, 0.8, false, r.id + (S.t * 6 | 0));
    }
  }
  // tracks
  if (L.tracks) {
    for (const tr of f.tracks) {
      const cls = tr.domain === 'air' ? 'hostile pulse' : tr.domain;
      const label = tr.domain === 'air' ? droneName(tr, f)
        : tr.domain === 'ground' ? `${tr.tag ? 'SUV ' + tr.tag : 'Vehicle'}<small>${esc(tr.cls)}</small>` : `${esc(tr.tag)}<small>${esc(tr.cls.split(' · ')[0])}</small>`;
      M.mark('tr-' + tr.id, `<span class="g"></span><span class="l">${label}</span>`, cls);
      M.placeMark('tr-' + tr.id, tr.p[0], tr.p[1], tr.domain === 'air' ? tr.alt : 4);
      if (tr.hist.length > 1 && tr.domain !== 'air') M.dline('trail-' + tr.id, tr.hist.map(p => M.v3(p[0], p[1], 8)), tr.domain === 'ground' ? 0xffb547 : 0x7cc4ff, 0.6, false, tr.id + tr.hist.length + tr.hist[tr.hist.length - 1][0].toFixed(3));
    }
    // The way each drone has come, and where it is heading.
    for (const d of f.swarm || []) {
      const P = PATHS()[d.id], k = Math.floor(S.t * 8), back = P.slice(Math.max(0, k - 90), k + 1).filter(Boolean); if (back.length < 2) continue;
      M.dline('trail-' + d.id, [...back, [...d.p, d.alt]].map(p => M.v3(p[0], p[1], p[2])), 0xff3a22, 0.85, false, d.id + S.t.toFixed(2));
    }
    if (f.vehicle && !f.tracks.some(tr => tr.domain === 'ground')) {
      M.mark('veh', `<span class="g"></span><span class="l">${SUSPECT_PLATE}<small>${f.vehicle.stopped ? 'Stopped' : 'Last seen'}</small></span>`, 'ground');
      M.placeMark('veh', f.vehicle.p[0], f.vehicle.p[1], 4);
    }
    if (f.pilot) {
      M.mark('pilot', `<span class="g"></span><span class="l">Drone pilot is here<small>found by radio timing · ± ${Math.round(f.pilot.err * 1000)} m</small></span>`, 'pilot');
      M.placeMark('pilot', f.pilot.p[0], f.pilot.p[1], 2);
      M.dline('pilot-err', M.drape(M.circle(f.pilot.p, f.pilot.err, 40), 8, 0.05), 0xff5a4e, 0.7, true, f.pilot.p[0].toFixed(3) + f.pilot.err.toFixed(3));
    }
  }
  // the person at the plant
  if (L.tracks && f.person && SIM.alarmAt != null && S.t >= SIM.alarmAt) {
    const no = S.t >= INSIDE;
    M.mark('person', `<span class="g"></span><span class="l">${no ? 'Not staff' : 'Unknown person'}<small>${no ? 'face matches nobody on the list' : 'walking by the fence'}</small></span>`, 'hostile walker' + (f.person.held ? '' : ' pulse'));
    M.placeMark('person', f.person.p[0], f.person.p[1], 13);
  }
  // friendlies
  for (const d of L.clean ? [] : f.drones) {
    const up = d.mode !== 'docked';
    M.mark('dr-' + d.id, `<span class="g"></span><span class="l">${d.id}<small>${up ? Math.round(d.bat) + '% · ' + d.alt + ' m' : 'docked'}</small></span>`, `friend drone${up ? '' : ' idle'}`);
    M.placeMark('dr-' + d.id, d.p[0], d.p[1], up ? d.alt : 3);
    if (up) M.dline('stalk-' + d.id, [M.v3(d.p[0], d.p[1], 0), M.v3(d.p[0], d.p[1], d.alt)], 0x7cc4ff, 0.45, false, d.p[0].toFixed(3) + d.p[1].toFixed(3) + d.alt);
    if (d.route) M.dline('droute-' + d.id, d.route.map(p => M.v3(p[0], p[1], 120)), 0x7cc4ff, 0.7, true, d.route.length + 'r' + d.route[0][0]);
  }
  for (const tm of L.clean ? [] : f.teams) {
    const T = TEAMS.find(x => x.id === tm.id);
    const short = { BRAVO: 'Bravo', E41: 'E41', E17: 'E17', S12: 'Sheriff 12' }[tm.id];
    M.mark('tm-' + tm.id, `<span class="g"></span><span class="l">${short}<small>${tm.comms ? tm.comms.label : ''}</small></span>`, `friend team ${T.kind}${tm.mode === 'idle' ? ' idle' : ''}`);
    M.placeMark('tm-' + tm.id, tm.p[0], tm.p[1], 6);
    if (tm.route) M.dline('route-' + tm.id, M.drape(tm.route, 14, 0.08), T.kind === 'fire' ? 0xff9c5b : T.kind === 'police' ? 0xa99bff : 0x7cc4ff, 0.75, true, tm.id + tm.route.length + tm.route[tm.route.length - 1][0].toFixed(2) + tm.route[0][0].toFixed(2));
    if (L.comms && tm.comms && tm.comms.via === 'mesh' && tm.mode !== 'idle') M.dline('hop-' + tm.id, tm.comms.hops.flatMap((p, i, a) => i ? M.drape([a[i - 1], p], 50, 0.3) : []), 0x73e2ff, 0.8, false, tm.id + tm.comms.ids.join());
  }
  // fire label
  if (L.fire && f.fm > 0 && known) {
    const st = burnStats(SIM.arr, f.fm);
    M.mark('fire', `<span class="g"></span><span class="l">Fire · ${st.km2.toFixed(2)} km²<small>${SIM.contained && S.t >= SIM.contained ? 'stopped' : 'spreading ' + compass(WIND.from + 180)}</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
  } else if (L.fire && known && S.t < 90) {
    M.mark('fire', `<span class="g"></span><span class="l">Hot spot seen from space<small>could be a fire · checking</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
  }
  // The stuck wind sensor, and the wind the AI uses instead.
  if (S.t >= 90.5 && S.t < 96) {
    const fixed = S.t >= 92.5, w = fixed ? wind().use : MAST;
    M.mark('mast', `<span class="l">${fixed ? 'Wind read from the fire' : 'Wind sensor'}<small>${Math.round(Math.hypot(w.x, w.y))} mph${fixed ? '' : ' · stuck'}</small></span>`, 'place'); M.placeMark('mast', ...DEVICES.find(d => d.id === 'WX-2').p, 40);
  }
  // Real ground track of the heat-sensing satellite around its pass.
  if (S.t >= SATPASS.t - 6 && S.t < 86) {
    const s = SATPASS.sat, pts = [];
    for (let k = -1.6; k <= 2.4; k += 0.01) { const l = look(s, SATPASS.t + k); pts.push(toLocal(l.lat, l.lon)); }
    const inMap = pts.filter(p => Math.abs(p[0]) < 11.6 && Math.abs(p[1]) < 11.6);
    if (inMap.length > 1) {
      M.dline('sat', M.drape(inMap, 400, 0.3), 0xffd36b, S.t < SATPASS.t ? 0.35 : 0.7, true, 'sat' + (S.t < SATPASS.t));
      const mid = inMap[Math.floor(inMap.length * 0.25)];
      const l = look(s, S.t);
      M.mark('satl', `<span class="l">${s.name}'s path<small>${S.t < SATPASS.t ? 'coming from the north · ' + Math.round(l.el) + '° up' : 'passed ' + clock(SATPASS.t, false) + ' · 830 km up'}</small></span>`, 'place sat');
      M.placeMark('satl', mid[0], mid[1], 900);
    }
  }
  // The lines the fire will reach, and how soon.
  if (S.lines) for (const r of OUTCOME().list) { M.dline('risk-' + r.line.id, M.drape(r.line.pts, r.line.kv > 50 ? 42 : 20, 0.06), 0xff5a4e, 1, false, r.line.id); if (r.line.id === 'F1' || r.line.id === 'L1') { M.mark('risk-' + r.line.id, `<span class="g"></span><span class="l">${r.minutes} min</span>`, 'hostile'); M.placeMark('risk-' + r.line.id, r.at[0], r.at[1], 30); } }
  spotlight(f);
  M.endMarks(); M.endDyn();
}

function spotlight(f) {
  const p = S.spot?.(f);
  if (p) { M.mark('spot', '<span class="ring"></span>', 'spot'); M.placeMark('spot', p[0], p[1], S.spot === walker ? 7 : 30); }
}

const localTime = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
function loop(now) {
  const scene = Screen.current(), globe = scene === 'globe', air = scene === 'flight';
  if (!globe && !air) { const f = frameAt(Math.min(END, S.t)); if (dirty) mapUpdate(f); }
  const live = globe || (scene === 'dive' && S.u < 0.45), text = live ? localTime() : clock(air ? 150 + S.t / 15 : scene === 'dive' ? 1 : S.t);
  if ($('#clk').textContent !== text) $('#clk').textContent = text;
  if ($('#when').textContent !== (live ? 'Live' : 'Example night')) { $('#when').textContent = live ? 'Live' : 'Example night'; $('#when').className = live ? 'live' : ''; }
  M.setBusy(dirty || guide.active());
  dirty = false;
  M.render(now);
  S.card?.draw(air || globe || scene === 'dive' ? (air ? S.t : 0) : S.t, S.u, now);
  requestAnimationFrame(loop);
}
