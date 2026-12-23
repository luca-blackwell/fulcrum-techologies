import { loadTerrain, G, cellX, cellY } from './terrain.js';
import * as M from './map.js';
import { run, frameAt, END, SIM, PROPOSALS, gridState, TWR3_DOWN, inside } from './engine.js';
import { PLACES, DEVICES, ROADS, GRID, FENCE, ROLES, DRONES, TEAMS, SUSPECT_PLATE } from './world.js';
import { IGNITION, IGNITE_T, WIND, NONE, arrivalMap, burnStats } from './fire.js';
import { coverage, evacMask } from './analysis.js';
import { $, $$, esc, clock, minutes, clamp, compass, fmtKm } from './util.js';
import { PANELS, ICONS } from './panels.js';
import { renderHood } from './hood.js';
import { runEnsemble } from './ensemble.js';
import { evacRun, carsAt } from './evac.js';
import { SATS, look, toLocal } from './sat.js';
import { SATPASS } from './engine.js';
import { restoreTech, trackName } from './panels2.js';
import { drawZones, drawTrails, saveForReport } from './ops.js';
import { CHAPTERS, chapterAt, textOf, readTime, val } from './story.js';
import { createGuide } from '/guide/guide.js';
import { whatWasClicked, nameFor, explainHtml, INTRO } from './guide.js';

export const S = {
  t: 0, playing: false, speed: 1, actions: [], role: 'officer', panel: 'overview', sel: null,
  layers: { roads: true, sensors: true, tracks: true, fire: true, odds: false, wind: true, grid: false, comms: false, coverage: false, airspace: false, contours: true, zones: false, trails: false },
  ens: null, ensProg: null, evacPlan: 'split', guided: true, chap: -1, hold: null,
  whatif: null, cov: null, covBusy: false, unmasked: false, audit: [], drawing: null, feed: 'C-3', story: true, intro: true, seen: 0, tour: null,
};
export const can = what => ROLES.find(r => r.id === S.role).can.includes(what);
export const roleName = () => ROLES.find(r => r.id === S.role).name;
export function audit(what, kind = 'user') { S.audit.push({ t: S.t, who: roleName(), role: S.role, what, kind }); }
export function act(a) {
  S.actions.push({ ...a, t: S.t, by: roleName() });
  rerun();
}
export function rerun() {
  run(S.actions);
  saveForReport();
  drawTicks();
  dirty = true;
}
export const frame = () => frameAt(S.t);
// Phone layout: narrow screens, and phones held sideways (short screens).
const small = () => innerWidth < 820 || innerHeight < 500;
export const fm = () => SIM.fireMin(S.t);
export function select(sel) { S.sel = sel; dirty = true; renderInspector(); }
export function setPanel(p) {
  if (S.panel === p) p = null;
  S.panel = p; dirty = true;
  if (p === 'cams') audit('Opened live camera wall');
  renderRail(); mountPanel();
}
export function focus(x, y, d = 5) { M.flyTo(x, y, d); }
export function seek(t) { S.t = clamp(t, 0, END); dirty = true; }

let dirty = true;

// ---------------- boot ----------------
(async function boot() {
  if (small()) S.panel = null;
  await loadTerrain();
  M.init($('#map'));
  run([]);
  buildStatics();
  writeOverlay();
  buildLayers();
  buildRoles();
  renderRail();
  mountPanel();
  bindTimeline();
  $('#loading').classList.add('gone');
  initGuide();
  M.onPick(onPick);
  $('#tourb').onclick = () => guide.start();
  if (!guide.welcome()) { closeIntro(); exploreMode(); }
  $('#guideb').onclick = () => { S.guided = !S.guided; S.chap = -1; S.hold = null; S.userMoved = false; dirty = true; };
  bindChapter();
  $('#hoodb').onclick = () => toggleHood();
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    if (e.key === 'Escape') { select(null); $('#hood').hidden = true; S.drawing = null; $('#map').classList.remove('picking'); }
    if (e.key === 'ArrowRight') seek(S.t + 5);
    if (e.key === 'ArrowLeft') seek(S.t - 5);
  });
  $$('.views3d button').forEach(b => b.onclick = () => view(b.dataset.v));
  requestAnimationFrame(loop);
})();

function exploreMode() { S.guided = false; S.chap = -1; S.hold = null; S.playing = false; setPlayIcon(); seek(96); lastEvT = S.t; M.flyTo(0.2, -1.8, 9, 0.85); if (!small() && !S.panel) setPanel('overview'); if (small()) { $('#guide').classList.add('min'); $('#gmin').textContent = '+'; } }
function fullStory() { S.story = true; S.guided = true; $('#story').checked = true; S.t = 0; lastEvT = 0; S.playing = true; S.chap = -1; S.hold = null; S.userMoved = 0; setPlayIcon(); dirty = true; }

<<<<<<< Updated upstream
// ---------------- the guide ----------------
// What the map shows while the guide talks. Her words are in guide/script.json.
// Each line plays the real simulation from one moment to another while the
// camera holds on the subject. Everything else is hidden.
const COUNTY = [-1.2, 0.2, 17, 0.75, -0.45];
const PLANT = [-4.4, -1.6], VEH = [-3.73, -2.3], RIDGE = [4.75, -4.05], HOMES = [2.0, -2.8];
const middle = a => a.length ? [a.reduce((s, x) => s + x.p[0], 0) / a.length, a.reduce((s, x) => s + x.p[1], 0) / a.length] : null;
const intruders = f => middle(f.tracks.filter(x => x.domain === 'air'));
const ourDrone = f => { const d = f.drones.find(x => x.id === 'D-2'); return d && d.alt > 0 ? d.p : null; };
const asked = () => { const p = SIM.props.P1; return p && p.status === 'pending'; };
=======
// ---------------- 60-second tour ----------------
// Six steps. Each one plays the real simulation from t0 to t1 while the
// camera holds on the subject. Everything else is hidden or dimmed.
function startTour() {
  S.story = true; $('#story').checked = true; S.guided = false; S.playing = false; setPlayIcon();
  S.tour = { k: -1, start: 0, paused: false, pausedAt: 0 };
  document.body.classList.add('touring');
  $('#tourend').hidden = true;
  tourGo(0);
}
function tourGo(k) {
  if (k >= TOUR.length) { finishTour(); return; }
  k = Math.max(0, k);
  const st = TOUR[k];
  S.tour.k = k; S.tour.start = performance.now(); S.tour.paused = false;
  S.t = st.t0; lastEvT = S.t; dirty = true;
  const [x, y, d, tilt, az] = st.shot, off = (small() ? 0.22 : 0.08) * d * Math.sin(tilt);
  M.flyTo(x + Math.sin(az) * off, y - Math.cos(az) * off, d, tilt, az);
  for (const [k2, on] of Object.entries(st.layers || {})) if (S.layers[k2] !== on) setLayer(k2, on);
  document.body.classList.toggle('tourprops', !!st.props);
  renderTour(true);
}
function tourElapsed() { const T = S.tour; return T.paused ? T.pausedAt - T.start : performance.now() - T.start; }
function tourPause(p = !S.tour.paused) {
  const T = S.tour; if (p === T.paused) return;
  if (p) T.pausedAt = performance.now(); else T.start += performance.now() - T.pausedAt;
  T.paused = p; renderTour(true);
}
function stepTour() {
  const T = S.tour; if (!T || T.k < 0) return;
  const st = TOUR[T.k], u = Math.min(1, tourElapsed() / TOUR_STEP_MS);
  S.t = st.t0 + (st.t1 - st.t0) * u;
  if (u >= 1 && !T.paused) tourGo(T.k + 1);
  else renderTour();
}
function renderTour(force) {
  const el = $('#tourbar'), T = S.tour;
  if (!T || T.k < 0) { el.hidden = true; return; }
  el.hidden = false;
  if (force || el.dataset.k !== String(T.k)) {
    const st = TOUR[T.k];
    el.dataset.k = T.k;
    el.innerHTML = `<div class="tb-top"><span class="tb-n">${T.k + 1}/${TOUR.length}</span><span class="sp"></span>
      <button data-tb="prev" ${T.k ? '' : 'disabled'}>← Back</button><button data-tb="pause">${T.paused ? 'Play' : 'Pause'}</button><button data-tb="next">${T.k === TOUR.length - 1 ? 'Finish' : 'Next →'}</button><button data-tb="exit" class="tb-x" aria-label="Exit tour">×</button></div>
      <h3>${esc(st.title)}</h3><p>${esc(val(st.line))}</p><p class="tb-why">${esc(val(st.why))}</p><div class="tb-bar"><i></i></div>`;
    el.style.animation = 'none'; el.offsetHeight; el.style.animation = '';
  } else {
    const b = el.querySelector('[data-tb="pause"]'); if (b && b.textContent !== (T.paused ? 'Play' : 'Pause')) b.textContent = T.paused ? 'Play' : 'Pause';
  }
  const bar = el.querySelector('.tb-bar i');
  if (bar) bar.style.width = (Math.min(1, tourElapsed() / TOUR_STEP_MS) * 100).toFixed(1) + '%';
}
function bindTour() {
  $('#tourbar').addEventListener('click', e => {
    const b = e.target.closest('[data-tb]'); if (!b) return;
    const v = b.dataset.tb;
    if (v === 'pause') tourPause();
    else if (v === 'next') tourGo(S.tour.k + 1);
    else if (v === 'prev') tourGo(S.tour.k - 1);
    else if (v === 'exit') { endTour(); exploreMode(); }
  });
}
function tourKey(e) {
  if (!S.tour) return false;
  if (S.tour.k < 0) { if (e.key === 'Escape') { endTour(); exploreMode(); return true; } return false; }
  if (e.key === 'ArrowRight') tourGo(S.tour.k + 1);
  else if (e.key === 'ArrowLeft') tourGo(S.tour.k - 1);
  else if (e.key === ' ') { e.preventDefault(); tourPause(); }
  else if (e.key === 'Escape') { endTour(); exploreMode(); }
  else return false;
  return true;
}
function finishTour() {
  S.tour.k = -1; $('#tourbar').hidden = true;
  document.body.classList.remove('tourprops');
  view('all');
  $('#tourend').hidden = false;
}
function endTour() {
  S.tour = null; $('#tourbar').hidden = true; $('#tourend').hidden = true;
  document.body.classList.remove('touring', 'tourprops');
  M.unmark && M.unmark('spot');
  dirty = true;
}
>>>>>>> Stashed changes

function line({ from, to, shot, hold, spot, round = 190, layers = {}, enter, ...rest }) {
  return {
    round: spot && round,
    point: spot && (() => { const el = $('.mk.spot'); return el?.style.display === 'none' ? null : el; }),
    enter: async o => {
      S.tour = { spot }; S.playing = false; S.t = lastEvT = val(from); dirty = true;
      document.body.classList.remove('tourprops');
      const small = innerWidth < 820, [X, Y, d, tilt, az] = shot, off = (small ? 0.22 : 0.13) * d * Math.sin(tilt);
      const [x, y] = small && hold || [X, Y]; // a phone is narrow, so the subject goes in the middle
      M.flyTo(x + Math.sin(az) * off, y - Math.cos(az) * off, d, tilt, az);
      for (const [k, on] of Object.entries({ odds: false, ...layers })) if (S.layers[k] !== on) setLayer(k, on);
      await enter?.(o);
      await o.sleep(700); // let the camera arrive
    },
    tick: u => { const t = val(from) + (val(to) - val(from)) * u; if (t !== S.t) { S.t = lastEvT = t; dirty = true; } },
    ...rest,
  };
}
// The drones reach the fence and the system asks to send ours. It keeps
// waiting until the visitor approves, then the night goes on by itself.
const asking = () => { S.actions = [{ type: 'mode', story: false, t: 0, by: roleName() }]; rerun(); };
const autoApprove = () => { if (!S.actions.some(a => a.type === 'mode' && a.story)) { S.actions.push({ type: 'mode', story: true, t: askAt() + 0.1, by: roleName() }); rerun(); } };
const askAt = () => SIM.props.P1.at + 1;
const guideStage = {
  what: [
    line({ from: 1, to: 2, shot: COUNTY, hold: [-2.6, -0.4] }),
    line({ from: 2, to: 3, shot: COUNTY, hold: [-2.6, -0.4], spot: () => PLANT }),
  ],
  problem: [
    line({ from: 12, to: 16, shot: [-6.7, -0.95, 4.6, 0.8, -1.1], spot: intruders }),
    line({ from: 16, to: 19, shot: [-6.4, -0.95, 3.4, 0.8, -1.1], spot: intruders }),
  ],
  does: [
    line({ from: 19, to: 23.5, shot: [-3.9, -2.0, 3.6, 0.6, -0.6], hold: VEH, spot: () => VEH }),
    line({ from: 23.5, to: 25.5, shot: [-3.9, -2.0, 3.6, 0.6, -0.6], hold: VEH, spot: () => VEH }),
  ],
  decide: [
    line({ from: askAt, to: askAt, shot: [-4.1, -1.9, 3.6, 0.88, -0.6], round: 0,
      enter: () => { asking(); document.body.classList.add('tourprops'); renderProps(); },
      point: () => $('#props [data-ok="P1"]'),
      wait: { done: () => !asked(), press: () => $('#props [data-ok="P1"]')?.click() } }),
  ],
  result: [
    line({ from: 34, to: 68, enter: autoApprove, shot: [-4.0, -1.0, 6, 0.8, -0.5], hold: [-3.7, -1.6], spot: f => ourDrone(f) || f.vehicle?.p || VEH }),
    line({ from: 72, to: 88, shot: [1.6, -2.6, 12, 0.7, -0.35], hold: RIDGE, spot: () => RIDGE }),
    line({ from: 90, to: 104, shot: [3.2, -3.4, 8, 0.85, -0.3], hold: RIDGE, spot: () => RIDGE, round: 300, layers: { odds: true } }),
    line({ from: 118, to: 175, shot: [0.6, -2.4, 6.5, 0.8, -0.35], hold: HOMES, spot: () => HOMES, round: 260 }),
  ],
  yours: [line({ from: 175, to: 176, shot: COUNTY, hold: [1.5, -1.5] })],
};
const guide = createGuide({
  id: 'sentinel',
  base: '/sentinel/guide/',
  kicker: 'Live demo · Built by Fulcrum · all data is made up',
  sentence: '<b>Sentinel</b> is a control room that spots drones and fires, and lets a person decide.',
  stage: guideStage,
  built: '/sentinel/how-its-built/',
  more: [{ key: 'full', label: 'Full story' }, { href: '/sentinel/how-its-built/', label: "How it's built" }],
  // What the tracker knows right now, as it is stored.
  live: () => { const k = frame().tracks.find(x => x.domain === 'air') || frame().tracks[0]; return k ? `// track ${k.id} at ${clock(S.t)}\n${JSON.stringify({ p: k.p, v: k.v, conf: k.conf, sensors: k.sensors, alt: k.alt }, (_, v) => typeof v === 'number' ? +v.toFixed(3) : v)}` : ''; },
  onStart: () => {
    if (S.intro) closeIntro();
    S.story = true; $('#story').checked = true; S.guided = false; setPlayIcon();
    S.role = 'officer'; $('#role').value = 'officer'; asking();
    if (S.sel) select(null);
    $('#hood').hidden = true;
  },
  onSkip: () => { closeIntro(); exploreMode(); },
  onEnd: how => {
    S.tour = null; document.body.classList.remove('tourprops');
    if (S.layers.odds) setLayer('odds', false);
    S.actions = []; rerun(); // the whole night, as it runs on its own
    if (how === 'full') fullStory(); else exploreMode();
  },
});

function closeIntro() { S.intro = false; }

export function view(v) {
  if (v === 'all') M.flyTo(-1.2, 1.0, 17, 0.75, -0.45);
  if (v === 'plant') M.flyTo(-4.2, -1.7, 3.6, 0.95, -0.9);
  if (v === 'ridge') M.flyTo(2.4, -2.4, 7, 0.95, -0.2);
  if (v === 'top') M.flyTo(-0.5, 0, 22, 0.02, 0);
}

// ---------------- static map content ----------------
function buildStatics() {
  for (const r of ROADS) M.addStatic('roads', M.line(M.drape(r.pts, 4, 0.05), 0x56606b, 0.9));
  M.addStatic('fence', M.line(M.drape([...FENCE, FENCE[0]], 6, 0.03), 0xffffff, 0.85));
  for (const l of GRID.lines) M.addStatic('grid', M.line(M.drape(l.pts, l.kv > 50 ? 40 : 18, 0.06), l.kv > 50 ? 0xa99bff : 0x7d6fe0, l.kv > 50 ? 0.9 : 0.6));
  for (const d of DEVICES.filter(d => d.kind === 'radar')) M.addStatic('sensors', M.line(M.drape(M.circle(d.p, d.range, 96), 30, 0.08), 0xffdf8a, 0.25, true));
  // Restricted airspace: 1 nautical mile around the plant, 0.5 nm around the port
  M.addStatic('airspace', M.line(M.drape(M.circle([-4.43, -1.61], 1.852, 96), 120, 0.08), 0xff5a4e, 0.55, true));
  M.addStatic('airspace', M.line(M.drape(M.circle([-8.6, 3.4], 0.926, 64), 120, 0.08), 0xff5a4e, 0.4, true));
  M.showLayer('grid', S.layers.grid); M.showLayer('airspace', S.layers.airspace);
}

export function writeOverlay() {
  const arr = SIM.arr, wa = S.whatif && S.whatif.arr;
  const ev = evac();
  M.setOverlay((i, j) => {
    const k = j * G + i;
    const a = arr[k] === NONE ? 255 : Math.min(254, Math.round(arr[k]));
    const w = wa ? (wa[k] === NONE ? 255 : Math.min(254, Math.round(wa[k]))) : 255;
    const c = S.cov && S.cov.watch[k] ? (S.cov.cov[k] ? 255 : 0) : 128;
    return [a, w, c, ev.mask[k] ? 255 : 0];
  });
}
let evCache = null;
export function evac() { if (!evCache) evCache = evacMask(SIM.arr); return evCache; }

export function computeCoverage() {
  if (S.covPromise) return S.covPromise;
  S.covBusy = true; dirty = true;
  S.covPromise = coverage(id => { S.covProg = id; dirty = true; }).then(c => {
    S.cov = c; S.covBusy = false;
    writeOverlay();
    dirty = true;
    return c;
  });
  return S.covPromise;
}

export function startEnsemble() {
  if (S.ensProg != null || S.ens) return;
  S.ensProg = 0;
  runEnsemble((k, n) => { S.ensProg = k; dirty = true; }).then(e => {
    S.ens = e; M.setProb(e.prob); dirty = true;
    audit(`Fire forecast ran ${e.n} times on the ${e.how} in ${(e.ms / 1000).toFixed(1)} s`, 'model');
  });
}

// ---------------- layers ----------------
const LAYERS = [['tracks', 'Moving things'], ['sensors', 'Sensors'], ['fire', 'Fire forecast'], ['odds', 'Fire odds'], ['wind', 'Wind'], ['grid', 'Power lines'], ['comms', 'Radio relays'], ['coverage', 'Camera coverage'], ['airspace', 'No-fly zones'], ['zones', 'Evacuation zones'], ['trails', 'Trails'], ['roads', 'Roads'], ['contours', 'Height lines']];
function buildLayers() {
  const el = $('#layers');
  el.classList.add('glass');
  el.innerHTML = [['all', 'County'], ['plant', 'Plant'], ['ridge', 'Ridge'], ['top', '2D']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('') + '<span class="vsep"></span>' +
    '<button class="lyb" data-more>Map layers ▾</button><div class="lypop" hidden>' +
    LAYERS.map(([k, n]) => `<button data-l="${k}" class="${S.layers[k] ? 'on' : ''}"><i></i>${n}</button>`).join('') + '</div>';
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.more != null) { el.querySelector('.lypop').hidden = !el.querySelector('.lypop').hidden; return; }
    if (b.dataset.v) { S.userMoved = performance.now(); view(b.dataset.v); return; }
    setLayer(b.dataset.l, !S.layers[b.dataset.l]);
  };
}
export function setLayer(k, on) {
  S.layers[k] = on;
  const b = $(`#layers [data-l="${k}"]`); if (b) b.classList.toggle('on', on);
  M.showLayer(k, on);
  if (k === 'coverage' && on) computeCoverage();
  if (k === 'odds' && on) startEnsemble();
  dirty = true;
}

function buildRoles() {
  const sel = $('#role');
  sel.innerHTML = ROLES.map(r => `<option value="${r.id}">${esc(r.name)} · ${esc(r.title)}</option>`).join('');
  sel.onchange = () => {
    S.role = sel.value;
    audit(`Signed in as ${roleName()} (${ROLES.find(r => r.id === S.role).title})`, 'access');
    if (!can('unmask')) S.unmasked = false;
    renderRail(); mountPanel(); dirty = true;
  };
}

// ---------------- rail + panels ----------------
const RAIL = [
  ['overview', 'Overview'], ['threats', 'Threat queue'], ['tracks', "What's moving"], ['cams', 'Cameras'], ['drones', 'Our drones'], ['teams', 'Crews and radio'], ['crew', 'Crew phone'], '-',
  ['sats', 'Satellites'], ['fire', 'Fire forecast'], ['zones', 'Evacuation zones'], ['evac', 'Evacuation traffic'], ['alert', 'Public alert'], ['grid', 'Power'], ['devices', 'Equipment'], '-',
  ['rules', 'Rules'], ['entities', 'Connections'], ['cases', 'Cases and evidence'], ['report', 'Report and export'], ['access', 'Who did what'],
];
export function renderRail() {
  const f = frame();
  const hot = { overview: Object.values(SIM.props).some(p => p.at <= S.t && (p.status === 'pending' || p.dt > S.t)), cams: f.hostile || (S.t > 88 && S.t < 120), fire: S.t >= 80 && !(SIM.contained && S.t > SIM.contained), evac: SIM.approved('P7', S.t) && S.t < SIM.props.P7.dt + 170, tracks: f.tracks.some(t => t.domain === 'air') };
  $('#rail').classList.add('glass');
  $('#rail').innerHTML = RAIL.map(r => r === '-' ? '<hr>' : `<button data-p="${r[0]}" class="${S.panel === r[0] ? 'on' : ''}" aria-label="${r[1]}">${ICONS[r[0]]}${hot[r[0]] ? '<span class="dot"></span>' : ''}<span class="tipr">${r[1]}</span></button>`).join('');
  $('#rail').onclick = e => { const b = e.target.closest('button'); if (b) setPanel(b.dataset.p); };
}
let mounted = null, lastHtml = '';
export function mountPanel() {
  const el = $('#panel');
  const P = PANELS[S.panel];
  el.classList.add('glass');
  el.classList.toggle('closed', !P);
  if (!P) { mounted = null; return; }
  el.classList.toggle('wide', !!P.wide);
  el.innerHTML = `<div class="ph"><div><h2>${P.title}</h2>${P.sub ? `<p>${P.sub}</p>` : ''}</div><span class="sp"></span><button class="x" aria-label="Close panel">×</button></div><div class="pb" id="pb"></div>`;
  if (P.plain) $('#pb').insertAdjacentHTML('beforebegin', `<div class="plain ptop"><span class="pl">In plain words</span><p>${P.plain}</p></div>`);
  el.querySelector('.x').onclick = () => setPanel(null);
  mounted = P; lastHtml = '';
  if (P.mount) P.mount($('#pb'));
  updatePanel(true);
}
let busy = false;
document.addEventListener('pointerdown', e => { if (e.target.closest('#panel input,#panel select,#panel summary,#panel button')) busy = true; });
document.addEventListener('pointerup', () => { busy = false; });
function updatePanel(force) {
  if (!mounted || (busy && !force)) return;
  const pb = $('#pb');
  if (mounted.update) mounted.update(pb);
  if (mounted.html) {
    const h = mounted.html();
    if (h !== lastHtml) {
      const st = pb.scrollTop;
      if (mounted.mount) { const live = pb.querySelector('[data-live]'); if (live) live.innerHTML = h; }
      else pb.innerHTML = h;
      restoreTech(pb);
      pb.scrollTop = st; lastHtml = h;
    }
  }
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-go]');
  if (!c) return;
  const [kind, id] = c.dataset.go.split(':');
  go(kind, id);
});
export function go(kind, id) {
  const f = frame();
  if (kind === 't') { seek(+id); return; }
  if (kind === 'panel') { S.panel = null; setPanel(id); return; }
  if (kind === 'cam') { S.feed = id; if (S.panel !== 'cams') setPanel('cams'); else mountPanel(); return; }
  if (kind === 'track') { const tr = f.tracks.find(x => x.id === id); if (tr) { select({ type: 'track', id }); focus(tr.p[0], tr.p[1], 3); } return; }
  if (kind === 'drone') { const d = f.drones.find(x => x.id === id); select({ type: 'drone', id }); focus(d.p[0], d.p[1], 3.5); return; }
  if (kind === 'team') { const d = f.teams.find(x => x.id === id); select({ type: 'team', id }); focus(d.p[0], d.p[1], 4); return; }
  if (kind === 'dev') { const d = DEVICES.find(x => x.id === id); select({ type: 'dev', id }); focus(d.p[0], d.p[1], 3.5); return; }
  if (kind === 'place') { const p = PLACES.find(x => x.id === id); focus(p.p[0], p.p[1], 4); return; }
  if (kind === 'at') { const [x, y] = id.split(',').map(Number); focus(x, y, 3); return; }
  if (kind === 'fire') { focus(IGNITION[0] - 1, IGNITION[1] + 0.5, 6); return; }
  if (kind === 'vehicle') { if (f.vehicle) { select({ type: 'vehicle' }); focus(f.vehicle.p[0], f.vehicle.p[1], 2.5); } return; }
  if (kind === 'case') { S.caseSel = id; if (S.panel !== 'cases') setPanel('cases'); return; }
}

// ---------------- proposals ----------------
function renderProps() {
  const el = $('#props');
  const list = Object.values(SIM.props).filter(p => p.at <= S.t && (p.status === 'pending' || p.dt > S.t));
  const html = list.slice(-3).map(p => {
    const auto = p.auto && p.dt > S.t;
    const left = auto ? clamp((p.dt - S.t) / 4, 0, 1) : 0;
    const allowed = can('approve');
    return `<div class="prop" data-id="${p.id}">
      <div class="k">${ICONS.ai}<span>System suggests · ${p.case === 'both' ? 'both cases' : p.case}</span><span class="sp"></span><span class="t3">${clock(p.at, false)}</span></div>
      <h4>${esc(p.title)}</h4><p>${esc(p.why)}</p>
      <div class="acts">${allowed ? `<button class="btn pri sm" data-ok="${p.id}">Approve</button><button class="btn sm" data-no="${p.id}">Decline</button>` : `<span class="lockn">Only the watch officer can approve. You're signed in as ${esc(ROLES.find(r => r.id === S.role).title.toLowerCase())}.</span>`}<span class="sp"></span>${auto ? `<span class="lockn">Maya approves in <b class="cdn">${Math.ceil(p.dt - S.t)}</b>s</span>` : ''}</div>
      ${auto ? `<div class="cd"><i data-w="${((1 - left) * 100).toFixed(1)}"></i></div>` : ''}
    </div>`;
  }).join('');
  const sig = html.replace(/ data-w="[^"]*"/g, '').replace(/<b class="cdn">\d+<\/b>/g, '');
  if (el.dataset.h !== sig) { el.innerHTML = html; el.dataset.h = sig; }
  else { const ws = [...html.matchAll(/data-w="([^"]*)"/g)].map(m => m[1]); el.querySelectorAll('.cd i').forEach((i, n) => { i.style.width = (ws[n] || 0) + '%'; }); const cs = [...html.matchAll(/<b class="cdn">(\d+)<\/b>/g)].map(m => m[1]); el.querySelectorAll('.cdn').forEach((b, n) => { if (cs[n] && b.textContent !== cs[n]) b.textContent = cs[n]; }); }
  el.querySelectorAll('.cd i').forEach(i => { if (!i.style.width) i.style.width = i.dataset.w + '%'; });
}
$('#props').addEventListener('click', e => {
  const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]');
  if (!ok && !no) return;
  const id = (ok || no).dataset[ok ? 'ok' : 'no'];
  act({ type: 'decide', id, ok: !!ok });
  audit(`${ok ? 'Approved' : 'Declined'}: ${PROPOSALS[id].title}`, 'decision');
  toast(`${ok ? 'Approved' : 'Declined'}: ${PROPOSALS[id].title}`, ok ? 'ok' : 'warn');
});

// ---------------- inspector ----------------
export function renderInspector() {
  const el = $('#insp');
  const s = S.sel;
  if (!s) { el.hidden = true; return; }
  const f = frame();
  let h = '';
  const kv = o => `<dl class="kv">${Object.entries(o).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  if (s.type === 'track') {
    const tr = f.tracks.find(x => x.id === s.id);
    if (!tr) { h = `<h3>${s.id}<span class="sp"></span><button class="x">×</button></h3><p class="t2">Track no longer active. It stays in the case and the event log.</p>`; }
    else {
      const sp = Math.hypot(tr.v[0], tr.v[1]) * 1000 / 15 * 2.237;
      h = `<h3>${esc(trackName(tr, f))}<span class="pill ${tr.domain === 'air' ? 'red' : tr.domain === 'ground' ? 'amber' : 'blue'}">${tr.id}</span><span class="sp"></span><button class="x">×</button></h3>
      <p class="t2" style="margin-top:4px">${esc(tr.cls || 'Unclassified')}${tr.tag ? ' · ' + esc(tr.tag) : ''}</p>
      ${kv({ 'How sure': Math.round(tr.conf * 100) + '%', 'Seen by': tr.sensors.join(', '), Speed: Math.round(sp) + ' mph', Height: tr.domain === 'air' ? tr.alt + ' m up' : '—', 'Position ±': Math.round(tr.ell[0] * 1000) + ' m (95%)' })}
      <div class="row" style="margin-top:10px;gap:6px">${tr.domain !== 'surface' ? `<button class="btn sm" data-send="${tr.p.join(',')}">Send D-1 here</button>` : ''}<button class="btn sm" data-go="panel:tracks">Fusion details</button></div>`;
    }
  } else if (s.type === 'drone') {
    const d = f.drones.find(x => x.id === s.id), D = DRONES.find(x => x.id === s.id);
    h = `<h3>${d.id} · ${D.name}<span class="sp"></span><button class="x">×</button></h3><p class="t2">${esc(D.model)}</p>
    ${kv({ Task: esc(d.task), Battery: Math.round(d.bat) + '%', Altitude: d.alt + ' m AGL', Link: d.mode === 'docked' ? 'Dock · fiber' : 'Mesh + LTE bonded · AES-256' })}
    <div class="row" style="margin-top:10px;gap:6px"><button class="btn sm" data-go="cam:${d.id}">Video</button><button class="btn sm" data-draw="${d.id}">Draw a route</button>${d.mode !== 'docked' ? `<button class="btn sm" data-recall="${d.id}">Recall</button>` : ''}</div>`;
  } else if (s.type === 'team') {
    const t = f.teams.find(x => x.id === s.id), T = TEAMS.find(x => x.id === s.id);
    h = `<h3>${T.name}<span class="sp"></span><button class="x">×</button></h3><p class="t2">${esc(T.who)}</p>
    ${kv({ Status: esc(t.task), Radio: t.comms ? esc(t.comms.label) + ' · ' + t.comms.ms + ' ms' : '—', Position: t.p.map(v => v.toFixed(3)).join(', ') })}
    <div class="row" style="margin-top:10px"><button class="btn sm" data-go="panel:teams">Messages</button></div>`;
  } else if (s.type === 'dev') {
    const d = DEVICES.find(x => x.id === s.id);
    const off = d.id === 'TWR-3' && S.t >= TWR3_DOWN;
    h = `<h3>${d.id}<span class="pill ${off ? 'red' : 'green'}"><i></i>${off ? 'Offline' : 'Healthy'}</span><span class="sp"></span><button class="x">×</button></h3><p class="t2">${esc(d.name)}</p>
    ${kv({ Firmware: d.fw, Link: d.link, Range: d.range ? d.range + ' km' : '—', Mount: d.agl + ' m above ground' })}
    ${d.kind === 'cam' ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-go="cam:${d.id}">Open feed</button></div>` : ''}`;
  } else if (s.type === 'vehicle') {
    const v = f.vehicle;
    h = `<h3>SUV · ${SUSPECT_PLATE}<span class="sp"></span><button class="x">×</button></h3><p class="t2">Gray SUV. Not on the visitor list. Linked to case SEN-1042.</p>
    ${v ? kv({ State: v.stopped ? 'Stopped by Sheriff' : v.moving ? 'Moving' : 'Parked', Position: v.p.map(x => x.toFixed(3)).join(', ') }) : ''}
    <div class="row" style="margin-top:10px;gap:6px"><button class="btn sm" data-go="panel:entities">Link chart</button><button class="btn sm" data-go="cam:C-7">Gate camera</button></div>`;
  } else if (s.type === 'pilot') {
    h = `<h3>Pilot location<span class="sp"></span><button class="x">×</button></h3><p class="t2">Found by timing the remote control's radio at three receivers. Each pink curve is one time gap; the pilot is where they cross.</p>
    ${f.pilot ? kv({ 'Accurate to': '± ' + Math.round(f.pilot.err * 1000) + ' m', 'Radio bursts': f.pilot.n, Receivers: 'RF-1, RF-2, RF-3' }) : ''}`;
  } else if (s.type === 'place') {
    const p = PLACES.find(x => x.id === s.id);
    h = `<h3>${esc(p.name)}<span class="sp"></span><button class="x">×</button></h3>${p.pop ? `<p class="t2">${p.pop.toLocaleString()} residents</p>` : ''}`;
  }
  el.hidden = false; el.classList.add('glass');
  if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
}
$('#insp').addEventListener('click', e => {
  if (e.target.closest('.x')) select(null);
  const send = e.target.closest('[data-send]');
  if (send) { const p = send.dataset.send.split(',').map(Number); act({ type: 'drone.goto', drone: 'D-1', p }); audit(`Sent D-1 to ${p.map(v => v.toFixed(2)).join(', ')}`, 'command'); toast('D-1 launched to the selected track', 'ok'); }
  const rc = e.target.closest('[data-recall]');
  if (rc) { act({ type: 'drone.recall', drone: rc.dataset.recall }); audit(`Recalled ${rc.dataset.recall}`, 'command'); }
  const dr = e.target.closest('[data-draw]');
  if (dr) startDrawing(dr.dataset.draw);
});
export function startDrawing(id) {
  S.drawing = { drone: id, pts: [] };
  $('#map').classList.add('picking');
  toast(`Click the map to add waypoints for ${id}. Altitude is set automatically to clear the terrain.`, 'ai');
  if (S.panel !== 'drones') setPanel('drones');
  dirty = true;
}
function onPick(p) {
  if (S.drawing) { S.drawing.pts.push(p); dirty = true; return; }
}

// ---------------- toasts ----------------
export function toast(text, sev = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + sev;
  el.innerHTML = `<i></i><span>${esc(text)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
}

// ---------------- timeline ----------------
function bindTimeline() {
  const tr = $('#track');
  let drag = false;
  const at = e => { const r = tr.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * END; };
  tr.addEventListener('pointerdown', e => { drag = true; tr.setPointerCapture(e.pointerId); seek(at(e)); });
  tr.addEventListener('pointermove', e => {
    if (drag) seek(at(e));
    const t = at(e);
    const ev = SIM.events.filter(x => x.sev !== 'info').reduce((b, x) => Math.abs(x.t - t) < Math.abs((b?.t ?? 1e9) - t) ? x : b, null);
    const tip = $('#tip');
    if (ev && Math.abs(ev.t - t) < END * 0.012) { tip.hidden = false; tip.style.left = (ev.t / END * 100) + '%'; tip.innerHTML = `<time>${clock(ev.t)}</time>${esc(ev.text)}`; }
    else tip.hidden = true;
  });
  tr.addEventListener('pointerup', () => { drag = false; });
  tr.addEventListener('pointerleave', () => { $('#tip').hidden = true; });
  $('#play').onclick = togglePlay;
  $('#spd').onclick = () => { S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : S.speed === 4 ? 0.5 : 1; $('#spd').textContent = S.speed + '×'; };
  $('#story').onchange = e => { S.story = e.target.checked; act({ type: 'mode', story: S.story }); audit(`Auto-approve ${S.story ? 'on' : 'off'}`, 'access'); };
  $('#reset').onclick = () => { S.actions = []; S.audit = []; S.t = 0; S.unmasked = false; S.story = true; $('#story').checked = true; S.whatif = null; rerun(); writeOverlay(); S.playing = true; setPlayIcon(); S.seen = 0; select(null); view('all'); S.chap = -1; S.hold = null; S.userMoved = false; };
  new ResizeObserver(drawTicks).observe(tr);
}
export function togglePlay() { if (S.tour) return; if (S.t >= END) S.t = 0; S.playing = !S.playing; setPlayIcon(); if (S.intro) closeIntro(); }
function setPlayIcon() { $('#playi').setAttribute('d', S.playing ? 'M4 2.5h3v11H4zM9 2.5h3v11H9z' : 'M4 2.5v11l9-5.5z'); }
function drawTicks() {
  const cv = $('#ticks'), r = cv.getBoundingClientRect();
  if (!r.width) return;
  cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio;
  const g = cv.getContext('2d'); g.scale(devicePixelRatio, devicePixelRatio);
  const W = r.width;
  g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.roundRect(0, 15, W, 4, 2); g.fill();
  // case spans
  const span = (a, b, c, y) => { g.fillStyle = c; g.fillRect(a / END * W, y, Math.max(2, (b - a) / END * W), 2); };
  const c1 = SIM.events.find(e => e.kind === 'fence'), c1e = SIM.events.find(e => e.kind === 'close' || e.kind === 'stop');
  if (c1) span(c1.t, c1e ? c1e.t : END, 'rgba(255,90,78,.6)', 24);
  const c2 = SIM.events.find(e => e.kind === 'sat'), c2e = SIM.events.find(e => e.kind === 'contain');
  if (c2) span(c2.t, c2e ? c2e.t : END, 'rgba(255,181,71,.6)', 28);
  for (const e of SIM.events) {
    const x = e.t / END * W;
    g.fillStyle = { crit: '#ff5a4e', warn: '#ffb547', ok: '#4ec98a', ai: '#a99bff', info: 'rgba(255,255,255,.35)' }[e.sev];
    const h = e.sev === 'info' ? 5 : 9;
    g.fillRect(x - 0.75, 12 - h + 3, 1.5, h);
  }
  g.font = '10px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(255,255,255,.3)';
  for (let m = 0; m <= 60; m += W < 600 ? 20 : 10) { const t = m * 4; g.fillText(clock(t, false), Math.min(W - 30, t / END * W + 2), 33); }
}

// ---------------- guided story ----------------
// Chapters in plain words. Entering one moves the camera, opens the panel
// that explains it, rings the thing to look at, and slows the clock while
// you read. Back / Next jump between chapters.
function enterChapter(k, manual) {
  const c = CHAPTERS[k];
  S.chap = k;
  S.hold = { k, until: performance.now() + readTime(c) * 1000 / Math.max(1, S.speed), len: readTime(c) * 1000 / Math.max(1, S.speed) };
  if (manual || !S.userMoved || performance.now() - S.userMoved > 6000) {
    S.userMoved = 0;
    if (c.shot === 'all') view('all');
    else if (c.shot) { const [x, y, d, tilt, az] = c.shot, k = (small() ? 0.26 : 0) * d * Math.sin(tilt); M.flyTo(x + Math.sin(az) * k, y - Math.cos(az) * k, d, tilt, az); }
  }
  if (c.panel && !small() && S.panel !== c.panel) { S.panel = null; setPanel(c.panel); }
  if (c.layers) for (const [k2, on] of Object.entries(c.layers)) if (S.layers[k2] !== on) setLayer(k2, on);
  renderChapter(true);
}
function guideOn() { return S.guided && !S.intro; }
function renderChapter(force) {
  const el = $('#caption');
  $('#guideb').classList.toggle('on', S.guided);
  const g = $('#guide');
  g.hidden = S.intro;
  g.classList.toggle('panelopen', small() && !!S.panel);
  if (S.chap < 0) { el.innerHTML = '<p class="ghint">Press play to start the night.</p>'; el.dataset.k = ''; return; }
  const c = CHAPTERS[S.chap];
  el.hidden = false;
  const left = S.hold ? Math.max(0, (S.hold.until - performance.now()) / S.hold.len) : 0;
  if (force || el.dataset.k !== String(S.chap) || el.dataset.p !== String(S.playing)) {
    el.dataset.k = S.chap; el.dataset.p = S.playing;
    el.innerHTML = `<div class="ch-top"><span class="ch-n">${S.chap + 1} / ${CHAPTERS.length}</span><span class="ch-t">${clock(c.t, false)}</span><span class="sp"></span>
      <button data-ch="prev" aria-label="Previous chapter" ${S.chap ? '' : 'disabled'}>‹</button><button data-ch="play" aria-label="${S.playing ? 'Pause' : 'Play'}">${S.playing ? '❚❚' : '▶'}</button><button data-ch="next" aria-label="Next chapter" ${S.chap < CHAPTERS.length - 1 ? '' : 'disabled'}>›</button></div>
      <h3>${esc(c.title)}</h3><p>${esc(textOf(c))}</p>${c.look ? `<div class="ch-look"><i></i>Look at: ${esc(c.look)}</div>` : ''}<div class="ch-bar"><i></i></div>`;
    el.style.animation = 'none'; el.offsetHeight; el.style.animation = '';
  }
  const bar = el.querySelector('.ch-bar i');
  if (bar) bar.style.width = ((1 - left) * 100).toFixed(1) + '%';
}
function bindChapter() {
  $('#caption').addEventListener('click', e => {
    const b = e.target.closest('[data-ch]'); if (!b) return;
    const v = b.dataset.ch;
    if (v === 'play') { togglePlay(); renderChapter(true); return; }
    const k = v === 'next' ? Math.min(CHAPTERS.length - 1, S.chap + 1) : Math.max(0, S.chap - 1);
    S.t = CHAPTERS[k].t; lastEvT = S.t; dirty = true;
    enterChapter(k, true);
    if (!S.playing) { S.playing = true; setPlayIcon(); }
  });
}
function stepChapter() {
  if (!guideOn()) { const k = chapterAt(S.t); if (k !== S.chap) S.chap = k; S.hold = null; renderChapter(); return; }
  const k = chapterAt(S.t);
  if (k !== S.chap && S.playing) enterChapter(k);
  else if (k !== S.chap && !S.playing) { S.chap = k; renderChapter(true); }
  if (S.hold && performance.now() > S.hold.until) S.hold = null;
  renderChapter();
}
// ---------------- guide box: explain whatever was clicked ----------------
function initGuide() {
  $('#gintro').textContent = INTRO;
  $('#gmin').onclick = () => { const g = $('#guide'); g.classList.toggle('min'); $('#gmin').textContent = g.classList.contains('min') ? '+' : '–'; };
  document.addEventListener('click', e => {
    if (e.target.closest('#guide')) return;
    const k = whatWasClicked(e.target, frame());
    if (!k) return;
    S.explain = { k, name: nameFor(e.target) };
    if (!e.target.closest('.mk') && S.sel) select(null);
    $('#gclick').innerHTML = explainHtml(k, S.explain.name);
    const g = $('#guide'); g.classList.remove('min'); $('#gmin').textContent = '–';
    const sec = $('#gclicksec'); sec.classList.remove('flash'); sec.offsetHeight; sec.classList.add('flash');
    sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, true);
}
// Rings the thing the chapter is about.
function spotlight(f) {
  if (S.tour) {
    const p = S.tour.spot?.(f);
    if (p) { M.mark('spot', '<span class="ring"></span>', 'spot'); M.placeMark('spot', p[0], p[1], 30); }
    return;
  }
  if (S.chap < 0 || S.intro) return;
  const c = CHAPTERS[S.chap];
  const p = typeof c.spot === 'function' ? c.spot(f) : c.spot;
  if (!p) return;
  M.mark('spot', '<span class="ring"></span>', 'spot');
  M.placeMark('spot', p[0], p[1], 30);
}
$('#map').addEventListener('wheel', () => { S.userMoved = performance.now(); }, { passive: true });
$('#map').addEventListener('pointerdown', () => { if (S.playing) S.userMoved = performance.now(); });

// ---------------- hood ----------------
function toggleHood() {
  const h = $('#hood');
  h.hidden = !h.hidden;
  $('#hoodb').classList.toggle('on', !h.hidden);
  if (!h.hidden) { audit('Opened Under the hood'); renderHood(h, true); }
}

// ---------------- per-frame map update ----------------
function mapUpdate(f) {
  const L = S.layers;
  const u = M.uniforms();
  const known = S.t >= SATPASS.t; // nobody knows about the fire before the satellite sees it
  u.uFire.value = L.fire && known ? f.fm : -1;
  u.uPred.value = L.fire ? 1 : 0;
  u.uCov.value = L.coverage && S.cov ? 1 : 0;
  u.uWhat.value = S.whatif && L.fire ? 1 : 0;
  const p7 = SIM.props.P7;
  u.uEvac.value = p7 && p7.at <= S.t && p7.status !== 'declined' ? 1 : 0;
  u.uEvacOk.value = SIM.approved('P7', S.t) ? 1 : 0;
  u.uContours.value = L.contours ? 1 : 0;
  u.uEns.value = L.odds && S.ens && f.fm >= 0 && S.t >= 90 ? 1 : 0;
  M.windField(L.wind, WIND.from, WIND.mph);
  M.showLayer('roads', L.roads); M.showLayer('sensors', L.sensors); M.showLayer('grid', L.grid); M.showLayer('airspace', L.airspace);

  M.beginMarks(); M.beginDyn();
  const sel = S.sel || {};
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
    M.mark('dv-' + d.id, `<span class="g"></span><span class="l">${d.id}</span>`, `dev ${d.kind}${off ? ' off' : ''}${sel.type === 'dev' && sel.id === d.id ? ' sel' : ''}`);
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
      const label = S.tour && tr.domain === 'air' ? trackName(tr, f) : tr.domain === 'air' ? `${trackName(tr, f)} · ${Math.round(tr.conf * 100)}% sure<small>${tr.id} · ${tr.alt} m up · ${Object.keys(tr.kinds).filter(k => tr.kinds[k] < 3).map(k => ({ radar: 'radar', rf: 'radio', cam: 'camera', drone: 'our drone' })[k] || k).join(' + ')}</small>`
        : tr.domain === 'ground' ? `${tr.tag ? 'SUV ' + tr.tag : 'Vehicle'}<small>${Math.round(tr.conf * 100)}% sure · ${esc(tr.cls)}</small>` : `${esc(tr.tag)}<small>${esc(tr.cls.split(' · ')[0])}</small>`;
      M.mark('tr-' + tr.id, `<span class="g"></span><span class="l">${label}</span>`, cls + (sel.id === tr.id ? ' sel' : ''));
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
      M.mark('veh', `<span class="g"></span><span class="l">${SUSPECT_PLATE}<small>${f.vehicle.stopped ? 'Stopped' : 'Last seen'}</small></span>`, 'ground' + (sel.type === 'vehicle' ? ' sel' : ''));
      M.placeMark('veh', f.vehicle.p[0], f.vehicle.p[1], 4);
    }
    if (f.pilot) {
      M.mark('pilot', `<span class="g"></span><span class="l">Drone pilot is here<small>found by radio timing · ± ${Math.round(f.pilot.err * 1000)} m</small></span>`, 'pilot' + (sel.type === 'pilot' ? ' sel' : ''));
      M.placeMark('pilot', f.pilot.p[0], f.pilot.p[1], 2);
      M.dline('pilot-err', M.drape(M.circle(f.pilot.p, f.pilot.err, 40), 8, 0.05), 0xff5a4e, 0.7, true, f.pilot.p[0].toFixed(3) + f.pilot.err.toFixed(3));
    }
  }
  // friendlies
  for (const d of f.drones) {
    const up = d.mode !== 'docked';
    M.mark('dr-' + d.id, `<span class="g"></span><span class="l">${d.id}<small>${up ? Math.round(d.bat) + '% · ' + d.alt + ' m' : 'docked'}</small></span>`, `friend drone${up ? '' : ' idle'}${sel.id === d.id ? ' sel' : ''}`);
    M.placeMark('dr-' + d.id, d.p[0], d.p[1], up ? d.alt : 3);
    if (up) M.dline('stalk-' + d.id, [M.v3(d.p[0], d.p[1], 0), M.v3(d.p[0], d.p[1], d.alt)], 0x7cc4ff, 0.45, false, d.p[0].toFixed(3) + d.p[1].toFixed(3) + d.alt);
    if (d.route) M.dline('droute-' + d.id, d.route.map(p => M.v3(p[0], p[1], 120)), 0x7cc4ff, 0.7, true, d.route.length + 'r' + d.route[0][0]);
  }
  for (const tm of f.teams) {
    const T = TEAMS.find(x => x.id === tm.id);
    const short = { BRAVO: 'Bravo', E41: 'E41', E17: 'E17', S12: 'Sheriff 12' }[tm.id];
    M.mark('tm-' + tm.id, `<span class="g"></span><span class="l">${short}<small>${tm.comms ? tm.comms.label : ''}</small></span>`, `friend team ${T.kind}${tm.mode === 'idle' ? ' idle' : ''}${sel.id === tm.id ? ' sel' : ''}`);
    M.placeMark('tm-' + tm.id, tm.p[0], tm.p[1], 6);
    if (tm.route) M.dline('route-' + tm.id, M.drape(tm.route, 14, 0.08), T.kind === 'fire' ? 0xff9c5b : T.kind === 'police' ? 0xa99bff : 0x7cc4ff, 0.75, true, tm.id + tm.route.length + tm.route[tm.route.length - 1][0].toFixed(2) + tm.route[0][0].toFixed(2));
    if (L.comms && tm.comms && tm.comms.via === 'mesh' && tm.mode !== 'idle') M.dline('hop-' + tm.id, tm.comms.hops.flatMap((p, i, a) => i ? M.drape([a[i - 1], p], 50, 0.3) : []), 0x73e2ff, 0.8, false, tm.id + tm.comms.ids.join());
  }
  // fire label
  if (L.fire && f.fm > 0 && known) {
    const st = burnStats(SIM.arr, f.fm);
    M.mark('fire', `<span class="g"></span><span class="l">Fire · ${st.km2.toFixed(2)} km²<small>${SIM.contained && S.t >= SIM.contained ? 'contained' : 'spreading ' + compass(WIND.from + 180)}</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
  } else if (L.fire && known && S.t < 90) {
    M.mark('fire', `<span class="g"></span><span class="l">Hot spot seen from space<small>could be a fire · checking</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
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
  if (SIM.approved('P7', S.t)) {
    const r = evacRun(S.evacPlan === 'west' ? 'west' : 'split'), c = carsAt(r, (S.t - SIM.props.P7.dt) * 15);
    M.setCars(c && c.c.left > c.c.safe - 1 ? c.pos : null);
    if (c && c.c.left - c.c.safe > 0) { M.mark('evl', `<span class="l">${c.c.left - c.c.safe} cars leaving<small>${Math.round(c.c.safe / r.cars * 100)}% safe so far</small></span>`, 'place evac'); M.placeMark('evl', 0.9, -2.2, 60); }
  } else M.setCars(null);
  spotlight(f);
  drawZones(M); drawTrails(M);
  // waypoint drawing preview
  if (S.drawing && S.drawing.pts.length) {
    const d = f.drones.find(x => x.id === S.drawing.drone);
    const pts = [d.p, ...S.drawing.pts];
    M.dline('draw', pts.map(p => M.v3(p[0], p[1], 120)), 0xffffff, 0.9, true, 'd' + pts.length + pts[pts.length - 1][0]);
    S.drawing.pts.forEach((p, i) => { M.mark('wp-' + i, `<span class="g"></span><span class="l">${i + 1}</span>`, 'raw drone'); M.placeMark('wp-' + i, p[0], p[1], 120); });
  }
  // mesh radio links (static set, quality by line of sight)
  M.endMarks(); M.endDyn();
}

// Clickable markers
$('#map').addEventListener('click', e => {
  const m = e.target.closest('.mk');
  if (!m) return;
  const id = m.dataset.id;
  if (id.startsWith('tr-')) select({ type: 'track', id: id.slice(3) });
  else if (id.startsWith('dr-')) select({ type: 'drone', id: id.slice(3) });
  else if (id.startsWith('tm-')) select({ type: 'team', id: id.slice(3) });
  else if (id.startsWith('dv-')) select({ type: 'dev', id: id.slice(3) });
  else if (id === 'veh') select({ type: 'vehicle' });
  else if (id === 'pilot') select({ type: 'pilot' });
  else if (id === 'fire') { setPanel('fire'); }
  else if (id.startsWith('pl-')) select({ type: 'place', id: id.slice(3) });
});

// ---------------- loop ----------------
let lastT = performance.now(), slow = 0, lastEvT = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (S.playing) {
    S.t = Math.min(END, S.t + dt * S.speed * (S.hold && guideOn() ? 0.08 : 1));
    if (S.t >= END) { S.playing = false; setPlayIcon(); }
    dirty = true;
  }
  const f = frame();
  mapUpdate(f);
  M.setBusy(S.playing || dirty || !!S.hold || !!S.tour);
  M.render(now);
  stepChapter();
  if (!S.ens && S.ensProg == null && S.t >= 90) startEnsemble();
  // clock + scrubber
  $('#clk').textContent = clock(S.t);
  $('#tplus').textContent = S.tour ? 'Guided' : !S.playing ? 'Paused' : S.hold && guideOn() ? 'Slowed while you read' : `Replay ${S.speed}×`;
  $('#fill').style.width = (S.t / END * 100) + '%';
  $('#knob').style.left = (S.t / END * 100) + '%';
  // toasts for events crossed while playing
  if (S.playing) {
    if (!guideOn()) for (const e of SIM.events) if (e.t > lastEvT && e.t <= S.t && e.sev !== 'info') toast(e.text, e.sev);
  }
  lastEvT = S.t;
  slow += dt;
  if (slow > 0.2 || dirty) {
    slow = 0; dirty = false;
    renderProps(); updatePanel(); renderInspector();
    if (!$('#hood').hidden) renderHood($('#hood'));
    renderRailDots();
  }
  if (mounted && mounted.frame) mounted.frame($('#pb'), f);
  requestAnimationFrame(loop);
}
let railSig = '';
function renderRailDots() {
  const f = frame();
  const sig = [S.panel, f.hostile ? 1 : 0, S.t >= 80 && !(SIM.contained && S.t > SIM.contained), Object.values(SIM.props).some(p => p.at <= S.t && (p.status === 'pending' || p.dt > S.t))].join();
  if (sig !== railSig) { railSig = sig; renderRail(); }
}

export { SIM, END, PROPOSALS, gridState, TWR3_DOWN, inside, minutes, fmtKm };
if (new URLSearchParams(location.search).has('debug')) window.__sentinel = { S, seek, setPanel, setLayer, view, M, get SIM() { return SIM; } };
