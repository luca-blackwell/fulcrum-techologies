// Sentinel: one night, run by the AI, shown as a story. Nothing here can be
// changed by a visitor. The map plays the night, the card beside it shows how
// each part works (how.js), and the shared guide tells it (guide/script.json).

import { loadTerrain, G } from './terrain.js';
import * as M from './map.js';
import { run, frameAt, END, SIM, TWR3_DOWN, SATPASS } from './engine.js';
import { PLACES, DEVICES, ROADS, GRID, FENCE, TEAMS, SUSPECT_PLATE } from './world.js';
import { IGNITION, WIND, NONE, burnStats } from './fire.js';
import { evacMask } from './evac-area.js';
import { $, esc, clock, compass } from './util.js';
import { ENS } from './ensemble.js';
import { WINNER, carsAt } from './evac.js';
import { look, toLocal } from './sat.js';
import { INSIDE } from './intruder.js';
import { mountCard, forecast, warmUp, loadAI, wind, MAST } from './how.js';
import { createGuide } from '/guide/guide.js';

const S = { t: 1, u: 0, spot: null, card: null, layers: {} };
const LAYERS = { sensors: true, tracks: true, fire: true, odds: false, wind: true, grid: false, comms: false, contours: true };
// Narrow screens and phones held sideways: the card sits above the map.
const small = () => innerWidth < 820;
let dirty = true;

(async function boot() {
  await Promise.all([loadTerrain(), loadAI()]);
  M.init($('#map'));
  run();
  buildStatics();
  $('#loading').classList.add('gone');
  card('steps', 'see');
  M.flyTo(...COUNTY);
  requestAnimationFrame(loop);
  guide.open();
  forecast().then(e => { M.setProb(e.prob); dirty = true; });
  warmUp();
  if (new URLSearchParams(location.search).has('debug')) window.__sentinel = { S, SIM, M, frameAt, guide };
})();

// ---------------- the story ----------------
const COUNTY = [-1.2, 0.2, 17, 0.75, -0.45];
const PLANT = [-4.4, -1.6], CAR = [-3.73, -2.3], HOMES = [2.0, -2.8], RELAY = [2.2, -2.3], HOSPITAL = [1.6, -1.2];
const YARD = [-4.42, -1.93, 1.7, 0.75, -0.1], SEA = [-6.4, -1.0, 4.6, 0.8, -1.1], AREA = [-3.9, -1.5, 5.4, 0.6, -0.5];
const FIRE = [3.6, -3.4, 7, 0.8, -0.3], TOWN = [1.4, -2.6, 7, 0.8, -0.35], ENGINE = [4.2, 0.4, 13, 0.7, -0.3], LINE = [-0.6, -0.8, 11, 0.7, -0.3];
const PASS = [1.6, -2.6, 13, 0.7, -0.35], SPREAD = [2.0, -3.0, 9, 0.8, -0.3], RIDGE = [3.7, -2.2, 9, 0.8, -0.3], EDGE = [4.3, -3.4, 4.2, 0.8, -0.3], FOLLOW = [-4.0, -1.0, 6, 0.8, -0.5], COMMS = [-0.8, -0.8, 11, 0.8, -0.2];
const WX = DEVICES.find(d => d.id === 'WX-2').p;
const walker = f => f.person?.p;
const middle = a => (a.length ? [a.reduce((s, x) => s + x.p[0], 0) / a.length, a.reduce((s, x) => s + x.p[1], 0) / a.length] : null);
const drones = f => middle(f.tracks.filter(x => x.domain === 'air'));
const ours = f => { const d = f.drones.find(x => x.id === 'D-2'); return d.alt > 0 ? d.p : f.vehicle?.p; };
const mapper = f => f.drones.find(x => x.id === 'D-3').p;
const engine = f => f.teams.find(x => x.id === 'E41').p;

// One line of the story: which card, which part of it, which minutes of the
// night to play, and where the camera is.
function line(id, part, from, to, shot, spot, layers = {}) {
  return {
    // The light sits on the thing on the map, or on the part of the card she explains.
    round: spot ? 170 : 0,
    point: () => (spot ? shown($('.mk.spot')) : null),
    enter: async ({ sleep }) => {
      S.spot = spot; S.t = from; S.u = 0; dirty = true;
      Object.assign(S.layers, LAYERS, layers);
      card(id, part);
      const [x, y, d, tilt, az] = shot, off = small() ? 0 : 0.13 * d * Math.sin(tilt); // the subject stays above the guide
      M.flyTo(x + Math.sin(az) * off, y - Math.cos(az) * off, small() ? d * 1.15 : d, tilt, az);
      await sleep(700); // let the camera arrive
    },
    tick: u => { S.u = u; S.t = from + (to - from) * u; dirty = true; },
  };
}
const shown = el => (el?.style.display === 'none' ? null : el);
const ODDS = { odds: true }, POWER = { grid: true }, RADIO = { comms: true };
const stage = {
  what: [
    line('steps', 'see', 1, 2, COUNTY),
    line('steps', 'see', 2, 3, COUNTY, () => PLANT),
    line('steps', 'all', 3, 4, COUNTY),
    line('bus', 'see', 4, 5, COUNTY),
    line('bus', 'math', 5, 6, COUNTY),
    line('bus', 'code', 6, 7, COUNTY),
  ],
  find: [
    line('radar', 'see', 11.5, 12.4, SEA, drones),
    line('radar', 'see', 12.4, 13.2, SEA, drones),
    line('radar', 'math', 13.2, 14.2, SEA, drones),
    line('radar', 'code', 14.2, 15, SEA, drones),
    line('doppler', 'see', 15, 15.4, SEA, drones),
    line('doppler', 'math', 15.4, 15.8, SEA, drones),
    line('doppler', 'math', 15.8, 16.1, SEA, drones),
    line('doppler', 'code', 16.1, 16.4, SEA, drones),
    line('flicker', 'see', 16.4, 16.8, SEA, drones),
    line('flicker', 'math', 16.8, 17.2, SEA, drones),
    line('flicker', 'code', 17.2, 17.8, SEA, drones),
    line('sound', 'see', 17.8, 18.4, SEA, drones),
  ],
  track: [
    line('track', 'see', 17, 18.5, SEA, drones),
    line('track', 'see', 18.5, 19.6, SEA, drones),
    line('track', 'math', 19.6, 20.8, SEA, drones),
    line('track', 'code', 20.8, 22, SEA, drones),
    line('track', 'see', 22, 23.5, SEA, drones),
  ],
  pilot: [
    line('pilot', 'see', 20, 21.5, AREA, () => CAR),
    line('pilot', 'see', 21.5, 23, AREA, () => CAR),
    line('pilot', 'math', 23, 25, AREA, () => CAR),
    line('pilot', 'code', 25, 27, AREA, () => CAR),
    line('pilot', 'see', 27, 64, FOLLOW, ours),
  ],
  heat: [
    line('heat', 'see', 77, 79.5, PASS, () => IGNITION),
    line('heat', 'math', 79.8, 80.4, PASS, () => IGNITION),
    line('heat', 'code', 80.4, 81, PASS, () => IGNITION),
    line('pixels', 'see', 81, 82, FIRE, () => IGNITION),
    line('pixels', 'math', 82, 83, FIRE, () => IGNITION),
    line('pixels', 'code', 83, 84, FIRE, () => IGNITION),
    line('sky', 'see', 84, 85, FIRE, () => IGNITION),
    line('sky', 'math', 85, 86, FIRE, () => IGNITION),
    line('sky', 'code', 86, 88, FIRE, () => IGNITION),
    line('smoke', 'see', 88, 89, FIRE, () => IGNITION),
    line('smoke', 'code', 89, 90, FIRE, () => IGNITION),
    line('watch', 'see', 90, 90.2, FIRE, () => IGNITION),
    line('watch', 'math', 90.2, 90.3, FIRE, () => IGNITION),
    line('watch', 'code', 90.3, 90.4, FIRE, () => IGNITION),
    line('geo', 'see', 90.4, 90.5, RIDGE, () => IGNITION),
    line('geo', 'math', 90.5, 90.6, RIDGE, () => IGNITION),
    line('geo', 'code', 90.6, 90.7, RIDGE, () => IGNITION),
  ],
  wind: [
    line('mast', 'see', 90.7, 91.2, FIRE, () => WX),
    line('mast', 'see', 91.2, 91.5, FIRE, () => IGNITION),
    line('mast', 'math', 91.5, 91.8, FIRE, () => IGNITION),
    line('mast', 'code', 91.8, 92.2, FIRE, () => IGNITION),
    line('patch', 'code', 92.2, 92.4, FIRE),
    line('patch', 'see', 92.4, 92.7, FIRE),
    line('patch', 'math', 92.7, 93, FIRE),
  ],
  spread: [
    line('spread', 'see', 92, 93, FIRE),
    line('spread', 'math', 93, 93.8, FIRE),
    line('spread', 'math', 93.8, 94.4, FIRE),
    line('spread', 'code', 94.4, 95, FIRE),
    line('spread', 'see', 95, 95.2, FIRE),
    line('odds', 'see', 95.2, 95.4, SPREAD, null, ODDS),
    line('odds', 'code', 95.4, 95.6, SPREAD, null, ODDS),
    line('odds', 'math', 95.6, 95.8, SPREAD, () => HOMES, ODDS),
  ],
  decide: [
    line('road', 'see', 93, 93.9, ENGINE, engine),
    line('road', 'math', 94, 97, ENGINE, engine),
    line('road', 'code', 97, 104, ENGINE, engine),
    line('leave', 'see', 95, 96, TOWN, () => HOMES),
    line('leave', 'code', 96, 99, TOWN, () => HOMES),
    line('leave', 'code', 99, 103, TOWN, () => HOMES),
    line('leave', 'math', 103, 108, TOWN, () => HOMES),
    line('leave', 'see', 108, 118, TOWN, () => HOMES),
    line('when', 'see', 95, 96, TOWN, () => HOMES),
    line('when', 'math', 96, 97, TOWN, () => HOMES),
    line('power', 'see', 118, 121, LINE, () => HOSPITAL, POWER),
    line('power', 'math', 121, 124, LINE, () => HOSPITAL, POWER),
    line('power', 'code', 124, 127, LINE, () => HOSPITAL, POWER),
    line('power', 'see', 156, 162, LINE, () => HOSPITAL, POWER),
  ],
  update: [
    line('survey', 'see', 108, 112, EDGE, mapper),
    line('survey', 'code', 112, 114, EDGE, mapper),
    line('survey', 'math', 114, 116, EDGE, mapper),
    line('hover', 'see', 116, 117, EDGE, mapper),
    line('hover', 'math', 117, 118, EDGE, mapper),
    line('hover', 'code', 118, 119, EDGE, mapper),
    line('correct', 'see', 119, 119.5, SPREAD, mapper),
    line('correct', 'math', 119.5, 120, SPREAD, mapper),
    line('correct', 'code', 120, 120.5, SPREAD, mapper),
    line('correct', 'see', 120.5, 121, SPREAD, () => HOMES),
  ],
  radio: [
    line('radio', 'see', 140, 142, COMMS, () => RELAY, RADIO),
    line('radio', 'math', 142, 144, COMMS, () => RELAY, RADIO),
    line('radio', 'code', 144, 146, COMMS, () => RELAY, RADIO),
    line('radio', 'see', 146, 149, COMMS, () => RELAY, RADIO),
  ],
  notice: [
    line('walk', 'see', 122, 126, YARD, walker),
    line('walk', 'math', 126, 130, YARD, walker),
    line('walk', 'code', 130, 134, YARD, walker),
    line('view', 'see', 134, 135.5, YARD, walker),
    line('view', 'math', 135.5, 137, YARD, walker),
    line('view', 'code', 137, 138, YARD, walker),
    line('follow', 'see', 138, 139, YARD, walker),
    line('follow', 'math', 139, 140, YARD, walker),
    line('follow', 'code', 140, 141, YARD, walker),
  ],
  face: [
    line('points', 'see', 141.5, 142.4, YARD, walker),
    line('points', 'see', 142.4, 142.9, YARD, walker),
    line('points', 'math', 142.9, 143.4, YARD, walker),
    line('points', 'code', 143.4, 144, YARD, walker),
    line('compare', 'see', 144, 144.6, YARD, walker),
    line('compare', 'math', 144.6, 145.4, YARD, walker),
    line('compare', 'code', 145.4, 146.4, YARD, walker),
    line('photo', 'see', 147, 149.4, YARD, walker),
    line('photo', 'math', 149.4, 149.8, YARD, walker),
    line('photo', 'code', 149.8, 156, YARD, walker),
  ],
  proof: [
    line('seal', 'see', 160, 161.5, YARD, walker),
    line('seal', 'code', 161.5, 163, YARD, walker),
    line('merkle', 'see', 163, 164.5, YARD, walker),
    line('merkle', 'math', 164.5, 166, YARD, walker),
    line('gap', 'see', 178, 179, YARD),
    line('gap', 'math', 179, 180, YARD),
    line('gap', 'code', 180, 181, YARD),
  ],
  end: [
    line('steps', 'see', 181, 182, COUNTY),
    line('steps', 'see', 182, 183, COUNTY),
    line('steps', 'all', 183, 185, COUNTY),
    line('steps', 'all', 185, 187, COUNTY),
  ],
};
const guide = createGuide({
  id: 'sentinel',
  base: '/sentinel/guide/',
  watch: true,
  steps: [['what', 'What this is'], ['find', 'Finding the drones'], ['track', 'Telling them apart'], ['pilot', 'Finding the pilot'], ['heat', 'Seeing the fire'], ['wind', 'Fixing its own code'], ['spread', 'Predicting the fire'], ['decide', 'Choosing what to do'], ['update', 'Correcting the forecast'], ['radio', 'Staying in touch'], ['notice', 'Noticing an intruder'], ['face', 'Checking the face'], ['proof', 'Proving it'], ['end', 'That was the night']],
  kicker: 'Live demo · Built by Fulcrum · all data is made up',
  sentence: '<b>Sentinel</b> is an AI that runs emergencies. Watch one night, with the equations and the code behind every step.',
  length: 'Twelve minutes, with sound and subtitles',
  hood: false,   // she says the technical part herself
  stage,
  built: '/sentinel/how-its-built/',
  more: [{ href: '/sentinel/how-its-built/', label: 'How it works' }],
  onEnd: () => { S.spot = null; guide.open(); },
});

function card(id, part) {
  if (S.card?.id !== id) S.card = mountCard($('#how'), id);
  S.card.part(part);
}
// The last thing the AI decided, on the map.
function decided() {
  const L = SIM.events.filter(e => e.sev === 'ai' && e.kind === 'decision' && e.t <= S.t && S.t - e.t < 12).slice(-2);
  const h = L.map(e => `<p><time>${clock(e.t, false)}</time>${esc(e.text)}</p>`).join('');
  const el = $('#did'); if (el._h !== h) { el._h = h; el.innerHTML = h ? `<b>The AI decided</b>${h}` : ''; el.hidden = !h; }
}
const droneName = (tr, f) => `Drone ${f.tracks.filter(x => x.domain === 'air').findIndex(x => x.id === tr.id) + 1}`;

// ---------------- the map ----------------
function buildStatics() {
  for (const r of ROADS) M.addStatic('roads', M.line(M.drape(r.pts, 4, 0.05), 0x56606b, 0.9));
  M.addStatic('fence', M.line(M.drape([...FENCE, FENCE[0]], 6, 0.03), 0xffffff, 0.85));
  for (const l of GRID.lines) M.addStatic('grid', M.line(M.drape(l.pts, l.kv > 50 ? 40 : 18, 0.06), l.kv > 50 ? 0xa99bff : 0x7d6fe0, l.kv > 50 ? 0.9 : 0.6));
  for (const d of DEVICES.filter(d => d.kind === 'radar')) M.addStatic('sensors', M.line(M.drape(M.circle(d.p, d.range, 96), 30, 0.08), 0xffdf8a, 0.25, true));
  Object.assign(S.layers, LAYERS);
  const area = evacMask(SIM.arr);
  M.setOverlay((i, j) => { const k = j * G + i, a = SIM.arr[k]; return [a === NONE ? 255 : Math.min(254, Math.round(a)), 255, 128, area[k] ? 255 : 0]; });
}

// ---------------- per-frame map update ----------------
function mapUpdate(f) {
  const L = S.layers;
  const u = M.uniforms();
  const known = S.t >= SATPASS.t; // nobody knows about the fire before the satellite sees it
  u.uFire.value = L.fire && known ? f.fm : -1;
  u.uPred.value = L.fire ? 1 : 0;
  u.uCov.value = 0; u.uWhat.value = 0;
  u.uEvac.value = SIM.approved('P7', S.t) ? 1 : 0;
  u.uEvacOk.value = SIM.approved('P7', S.t) ? 1 : 0;
  u.uContours.value = L.contours ? 1 : 0;
  u.uEns.value = L.odds && ENS && f.fm >= 0 && S.t >= 90 ? 1 : 0;
  M.windField(L.wind, WIND.from, WIND.mph);
  for (const k of ['sensors', 'grid']) M.showLayer(k, L[k]);

  M.beginMarks(); M.beginDyn();
  // places
  for (const p of PLACES) {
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
        : tr.domain === 'ground' ? `${tr.tag ? 'SUV ' + tr.tag : 'Vehicle'}<small>${Math.round(tr.conf * 100)}% sure · ${esc(tr.cls)}</small>` : `${esc(tr.tag)}<small>${esc(tr.cls.split(' · ')[0])}</small>`;
      M.mark('tr-' + tr.id, `<span class="g"></span><span class="l">${label}</span>`, cls);
      M.placeMark('tr-' + tr.id, tr.p[0], tr.p[1], tr.domain === 'air' ? tr.alt : 4);
      if (tr.hist.length > 1) M.dline('trail-' + tr.id, tr.hist.map(p => M.v3(p[0], p[1], tr.domain === 'air' ? tr.alt : 8)), tr.domain === 'air' ? 0xff5a4e : tr.domain === 'ground' ? 0xffb547 : 0x7cc4ff, 0.75, false, tr.id + tr.hist.length + tr.hist[tr.hist.length - 1][0].toFixed(3));
      if (tr.domain === 'air' && tr.ell) {
        // 95 % position ellipse from the Kalman covariance.
        const [ea, eb, th] = tr.ell, pts = [];
        for (let i = 0; i <= 36; i++) { const w = i / 36 * Math.PI * 2, x = Math.cos(w) * Math.max(ea, 0.02), y = Math.sin(w) * Math.max(eb, 0.02); pts.push(M.v3(tr.p[0] + x * Math.cos(th) - y * Math.sin(th), tr.p[1] + x * Math.sin(th) + y * Math.cos(th), tr.alt)); }
        M.dline('ell-' + tr.id, pts, 0xff5a4e, 0.9, false, tr.id + tr.p[0].toFixed(3) + tr.p[1].toFixed(3) + ea.toFixed(3));
      }
      if (tr.domain === 'air') {
        const k = 3; // predicted path: next 45 s of scenario time
        const pr = [tr.p, [tr.p[0] + tr.v[0] * k, tr.p[1] + tr.v[1] * k]];
        M.dline('pred-' + tr.id, pr.map(p => M.v3(p[0], p[1], tr.alt)), 0xff5a4e, 0.6, true, tr.p[0].toFixed(3) + tr.v[0].toFixed(3));
      }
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
    M.mark('person', `<span class="g"></span><span class="l">${f.person.held ? 'Stopped by guards' : no ? 'Not staff' : 'Unknown person'}<small>${f.person.held ? 'waiting for the Sheriff' : no ? 'face matches nobody on the list' : 'walking by the fence'}</small></span>`, 'hostile walker' + (f.person.held ? '' : ' pulse'));
    M.placeMark('person', f.person.p[0], f.person.p[1], 2);
  }
  // friendlies
  for (const d of f.drones) {
    const up = d.mode !== 'docked';
    M.mark('dr-' + d.id, `<span class="g"></span><span class="l">${d.id}<small>${up ? Math.round(d.bat) + '% · ' + d.alt + ' m' : 'docked'}</small></span>`, `friend drone${up ? '' : ' idle'}`);
    M.placeMark('dr-' + d.id, d.p[0], d.p[1], up ? d.alt : 3);
    if (up) M.dline('stalk-' + d.id, [M.v3(d.p[0], d.p[1], 0), M.v3(d.p[0], d.p[1], d.alt)], 0x7cc4ff, 0.45, false, d.p[0].toFixed(3) + d.p[1].toFixed(3) + d.alt);
    if (d.route) M.dline('droute-' + d.id, d.route.map(p => M.v3(p[0], p[1], 120)), 0x7cc4ff, 0.7, true, d.route.length + 'r' + d.route[0][0]);
  }
  for (const tm of f.teams) {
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
  if (S.t >= SATPASS.t - 6 && S.t <= SATPASS.t + 14) {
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
  // Evacuation: every simulated car.
  if (WINNER && SIM.approved('P7', S.t)) {
    const r = WINNER.run, c = carsAt(r, (S.t - SIM.props.P7.dt) * 15);
    M.setCars(c && c.c.out < r.cars ? c.pos : null);
    if (c && c.c.out < r.cars) { M.mark('evl', `<span class="l">${r.cars - c.c.home - c.c.out} cars on the road<small>${Math.round(c.c.out / r.cars * 100)}% safe so far</small></span>`, 'place evac'); M.placeMark('evl', 0.9, -2.2, 60); }
  } else M.setCars(null);
  spotlight(f);
  M.endMarks(); M.endDyn();
}

function spotlight(f) {
  const p = S.spot?.(f);
  if (p) { M.mark('spot', '<span class="ring"></span>', 'spot'); M.placeMark('spot', p[0], p[1], 30); }
}

function loop(now) {
  const f = frameAt(Math.min(END, S.t));
  if (dirty) { mapUpdate(f); decided(); $('#clk').textContent = clock(S.t); }
  M.setBusy(dirty || guide.active());
  dirty = false;
  M.render(now);
  S.card?.draw(S.t, S.u, now);
  requestAnimationFrame(loop);
}
