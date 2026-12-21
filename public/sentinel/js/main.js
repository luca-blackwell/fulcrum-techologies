import { loadTerrain, G, cellX, cellY } from './terrain.js';
import * as M from './map.js';
import { run, frameAt, END, SIM, PROPOSALS, gridState, TWR3_DOWN, inside } from './engine.js';
import { PLACES, DEVICES, ROADS, GRID, FENCE, ROLES, DRONES, TEAMS, SUSPECT_PLATE } from './world.js';
import { IGNITION, IGNITE_T, WIND, NONE, arrivalMap, burnStats } from './fire.js';
import { coverage, evacMask } from './analysis.js';
import { $, $$, esc, clock, minutes, clamp, compass, fmtKm } from './util.js';
import { PANELS, ICONS } from './panels.js';
import { initAnalyst, openAnalyst } from './analyst.js';
import { renderHood } from './hood.js';

export const S = {
  t: 0, playing: false, speed: 1, actions: [], role: 'officer', panel: 'overview', sel: null,
  layers: { roads: true, sensors: true, tracks: true, fire: true, wind: true, grid: false, comms: false, coverage: false, airspace: false, contours: true },
  whatif: null, cov: null, covBusy: false, unmasked: false, audit: [], drawing: null, feed: 'C-3', story: true, intro: true, seen: 0,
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
  drawTicks();
  dirty = true;
}
export const frame = () => frameAt(S.t);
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
  if (innerWidth < 820) S.panel = null;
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
  initAnalyst();
  $('#loading').classList.add('gone');
  M.onPick(onPick);
  $('#go').onclick = () => { closeIntro(); S.story = true; $('#story').checked = true; S.playing = true; setPlayIcon(); };
  $('#explore').onclick = () => { closeIntro(); seek(96); M.flyTo(0.2, -1.8, 9, 0.85); };
  $('#hoodb').onclick = () => toggleHood();
  $('#askb').onclick = () => openAnalyst();
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    if (e.key === '/') { e.preventDefault(); openAnalyst(); }
    if (e.key === 'Escape') { select(null); $('#analyst').hidden = true; $('#hood').hidden = true; S.drawing = null; $('#map').classList.remove('picking'); }
    if (e.key === 'ArrowRight') seek(S.t + 5);
    if (e.key === 'ArrowLeft') seek(S.t - 5);
  });
  $$('.views3d button').forEach(b => b.onclick = () => view(b.dataset.v));
  requestAnimationFrame(loop);
})();

function closeIntro() { $('#intro').classList.add('gone'); S.intro = false; }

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

// ---------------- layers ----------------
const LAYERS = [['tracks', 'Tracks'], ['sensors', 'Sensors'], ['fire', 'Fire model'], ['wind', 'Wind'], ['grid', 'Power grid'], ['comms', 'Radio mesh'], ['coverage', 'Coverage'], ['airspace', 'Airspace'], ['roads', 'Roads'], ['contours', 'Contours']];
function buildLayers() {
  const el = $('#layers');
  el.classList.add('glass');
  el.innerHTML = [['all', 'County'], ['plant', 'Plant'], ['ridge', 'Ridge'], ['top', '2D']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('') + '<span class="vsep"></span>' +
    LAYERS.map(([k, n]) => `<button data-l="${k}" class="${S.layers[k] ? 'on' : ''}"><i></i>${n}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.v) { S.userMoved = true; view(b.dataset.v); return; }
    setLayer(b.dataset.l, !S.layers[b.dataset.l]);
  };
}
export function setLayer(k, on) {
  S.layers[k] = on;
  const b = $(`#layers [data-l="${k}"]`); if (b) b.classList.toggle('on', on);
  M.showLayer(k, on);
  if (k === 'coverage' && on) computeCoverage();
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
  ['overview', 'Situation'], ['tracks', 'Tracks and fusion'], ['cams', 'Cameras'], ['drones', 'Drones'], ['teams', 'Teams and radio'], '-',
  ['fire', 'Fire and weather'], ['grid', 'Power grid'], ['devices', 'Devices'], '-',
  ['entities', 'Entities'], ['cases', 'Cases and evidence'], ['access', 'Access and audit'],
];
export function renderRail() {
  const f = frame();
  const hot = { overview: Object.values(SIM.props).some(p => p.at <= S.t && (p.status === 'pending' || p.dt > S.t)), cams: f.hostile || (S.t > 88 && S.t < 120), fire: S.t >= 80 && !(SIM.contained && S.t > SIM.contained) };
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
  el.querySelector('.x').onclick = () => setPanel(null);
  mounted = P; lastHtml = '';
  if (P.mount) P.mount($('#pb'));
  updatePanel(true);
}
let busy = false;
document.addEventListener('pointerdown', e => { if (e.target.closest('#panel input,#panel select')) busy = true; });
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
      <div class="k">${ICONS.ai}<span>Analyst suggests · ${p.case === 'both' ? 'both cases' : p.case}</span><span class="sp"></span><span class="t3">${clock(p.at, false)}</span></div>
      <h4>${esc(p.title)}</h4><p>${esc(p.why)}</p>
      <div class="acts">${allowed ? `<button class="btn pri sm" data-ok="${p.id}">Approve</button><button class="btn sm" data-no="${p.id}">Decline</button>` : `<span class="lockn">Only the watch officer can approve. You're signed in as ${esc(ROLES.find(r => r.id === S.role).title.toLowerCase())}.</span>`}<span class="sp"></span>${auto ? `<span class="lockn">Maya approves in ${Math.ceil(p.dt - S.t)}s</span>` : ''}</div>
      ${auto ? `<div class="cd"><i style="width:${(1 - left) * 100}%"></i></div>` : ''}
    </div>`;
  }).join('');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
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
      h = `<h3>${tr.id}<span class="pill ${tr.domain === 'air' ? 'red' : tr.domain === 'ground' ? 'amber' : 'blue'}">${tr.domain}</span><span class="sp"></span><button class="x">×</button></h3>
      <p class="t2" style="margin-top:4px">${esc(tr.cls || 'Unclassified')}${tr.tag ? ' · ' + esc(tr.tag) : ''}</p>
      ${kv({ Confidence: Math.round(tr.conf * 100) + '%', Sensors: tr.sensors.join(', '), Speed: Math.round(sp) + ' mph', Altitude: tr.domain === 'air' ? tr.alt + ' m' : '—', Position: tr.p.map(v => v.toFixed(3)).join(', ') })}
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
    h = `<h3>Pilot location<span class="sp"></span><button class="x">×</button></h3><p class="t2">Where two RF direction finders' bearings cross. The dashed circle is the uncertainty.</p>
    ${f.pilot ? kv({ Uncertainty: '± ' + Math.round(f.pilot.err * 1000) + ' m', From: 'RF-1 + RF-2 bearings' }) : ''}`;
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
  $('#reset').onclick = () => { S.actions = []; S.audit = []; S.t = 0; S.unmasked = false; S.story = true; $('#story').checked = true; S.whatif = null; rerun(); writeOverlay(); S.playing = true; setPlayIcon(); S.seen = 0; select(null); view('all'); };
  new ResizeObserver(drawTicks).observe(tr);
}
export function togglePlay() { if (S.t >= END) S.t = 0; S.playing = !S.playing; setPlayIcon(); if (S.intro) closeIntro(); }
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

// ---------------- story captions ----------------
const STORY = [
  [0, 'A quiet night. Radar, cameras, RF scanners, weather masts and three drones on their docks, all on one map of real terrain.'],
  [3, 'The Gate 2 camera reads a plate: an SUV pulls onto the shoulder. It is not on the visitor list, so the system notes it and keeps watching.'],
  [9, 'Radar picks up something small and low over the water. One sensor alone is not enough to raise an alarm.'],
  [11, 'RF scanners hear a drone control link at the same moment. Radar plus RF: fusion makes them one track, TRK-0107.'],
  [15, 'Two RF direction finders cross bearings. The drone came in from the sea, but its pilot is on land, right next to that SUV.'],
  [17, 'The north fence camera turns to the track on its own and confirms a quadcopter. Three kinds of sensor agree: 97%.'],
  [26, 'It crosses the fence. A case opens and the analyst suggests two moves. A person approves each one.'],
  [31, 'Our drone D-2 follows it from a distance. Guards hold Gate 2. The Sheriff gets the plate, the photos and a live position.'],
  [50, 'The intruder lands next to the SUV. D-2 keeps watching from 120 m up, and the pilot starts packing.'],
  [58, 'The SUV drives off with D-2 overhead, and the Sheriff closes in using its live position.'],
  [66, 'Stopped on the Coast Highway. Drone and controller in the back seat. The case is handed off with its evidence.'],
  [80, 'A satellite passes over and flags a heat spot on the ridge. Low confidence, so the ridge camera is pointed at it automatically.'],
  [90, 'Confirmed: smoke and flame. The fire model runs on the real terrain with live wind, and draws where the fire will be every 15 minutes.'],
  [97, 'D-3 maps the real fire edge. The grid model spots a risk: if Line 1 is cut, the hospital substation goes dark.'],
  [104, 'Switching approved: the hospital gets a second feed. Engine 41 would drive into the fire\'s path, so it is rerouted by Skyline.'],
  [110, 'The ridge cell tower goes down. Crews keep talking over mesh radio, hop by hop across the hills, with satellite as the last resort.'],
  [120, 'The evacuation zone is drawn from the model\'s 75-minute line. Approved: 1,860 residents get the order.'],
  [160, 'The utility cuts Line 1 ahead of the fire. Ridge Substation stays on through the switch approved earlier. The hospital never notices.'],
  [190, 'Engine 41 reaches Pine Hollow. With both crews in place, the fire stops at Skyline Road.'],
  [212, 'Both cases close. Every clip, track, decision and approval is sealed into an evidence pack with a hash chain.'],
  [226, 'That\'s the night. Scrub back, turn off auto-approve and decide differently. The rest of the night changes with you.'],
];
function renderCaption() {
  const el = $('#caption');
  const on = S.playing && S.story && SIM.storyAt(S.t) && !S.actions.some(a => a.type === 'decide');
  if (!on) { el.hidden = true; return; }
  let k = -1;
  for (let i = 0; i < STORY.length; i++) if (STORY[i][0] <= S.t) k = i;
  if (k < 0) { el.hidden = true; return; }
  el.hidden = false;
  if (el.dataset.k !== String(k)) { el.dataset.k = k; $('#capstep').textContent = clock(STORY[k][0], false); $('#captext').textContent = STORY[k][1]; el.style.animation = 'none'; el.offsetHeight; el.style.animation = ''; }
}
const CAMERA_SHOTS = [[0, 'all'], [8, [-5.6, -1.0, 6.5, 0.95, -1.1]], [24, [-4.3, -1.8, 3.6, 0.92, -0.7]], [56, [-4.2, -0.6, 6, 0.9, -0.6]], [72, 'all'], [86, [3.4, -3.4, 7.5, 0.9, -0.3]], [118, [2.2, -2.4, 6.5, 0.85, -0.15]], [150, [1.2, -1.6, 9, 0.8, -0.45]], [208, 'all']];
let shot = -1;
function directCamera() {
  if (!S.playing || !S.story || S.userMoved) return;
  let k = -1;
  for (let i = 0; i < CAMERA_SHOTS.length; i++) if (CAMERA_SHOTS[i][0] <= S.t) k = i;
  if (k !== shot && k >= 0) {
    shot = k;
    const v = CAMERA_SHOTS[k][1];
    if (typeof v === 'string') view(v); else M.flyTo(...v);
  }
}
$('#map').addEventListener('wheel', () => { S.userMoved = true; }, { passive: true });
$('#map').addEventListener('pointerdown', () => { if (S.playing) S.userMoved = true; });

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
  u.uFire.value = L.fire ? f.fm : -1;
  u.uPred.value = L.fire ? 1 : 0;
  u.uCov.value = L.coverage && S.cov ? 1 : 0;
  u.uWhat.value = S.whatif && L.fire ? 1 : 0;
  const p7 = SIM.props.P7;
  u.uEvac.value = p7 && p7.at <= S.t && p7.status !== 'declined' ? 1 : 0;
  u.uEvacOk.value = SIM.approved('P7', S.t) ? 1 : 0;
  u.uContours.value = L.contours ? 1 : 0;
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
    for (const [id, b] of Object.entries(f.bearings)) {
      const r = b.b * Math.PI / 180, L2 = 4;
      M.dline('brg-' + id, M.drape([b.from, [b.from[0] + Math.sin(r) * L2, b.from[1] + Math.cos(r) * L2]], 40, 0.1), 0xff8fa0, 0.5, true, id + b.b.toFixed(1));
    }
  }
  // tracks
  if (L.tracks) {
    for (const tr of f.tracks) {
      const cls = tr.domain === 'air' ? 'hostile pulse' : tr.domain;
      const label = tr.domain === 'air' ? `${tr.id} · ${tr.cls || 'Unknown'}<small>${Math.round(tr.conf * 100)}% · ${Object.keys(tr.kinds).filter(k => tr.kinds[k] < 3).join(' + ')} · ${tr.alt} m</small>`
        : tr.domain === 'ground' ? `${tr.tag || tr.id}<small>${Math.round(tr.conf * 100)}% · ${esc(tr.cls)}</small>` : `${esc(tr.tag)}<small>${esc(tr.cls.split(' · ')[0])} · AIS</small>`;
      M.mark('tr-' + tr.id, `<span class="g"></span><span class="l">${label}</span>`, cls + (sel.id === tr.id ? ' sel' : ''));
      M.placeMark('tr-' + tr.id, tr.p[0], tr.p[1], tr.domain === 'air' ? tr.alt : 4);
      if (tr.hist.length > 1) M.dline('trail-' + tr.id, tr.hist.map(p => M.v3(p[0], p[1], tr.domain === 'air' ? tr.alt : 8)), tr.domain === 'air' ? 0xff5a4e : tr.domain === 'ground' ? 0xffb547 : 0x7cc4ff, 0.75, false, tr.id + tr.hist.length + tr.hist[tr.hist.length - 1][0].toFixed(3));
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
      M.mark('pilot', `<span class="g"></span><span class="l">Pilot location<small>± ${Math.round(f.pilot.err * 1000)} m</small></span>`, 'pilot' + (sel.type === 'pilot' ? ' sel' : ''));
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
  if (L.fire && f.fm > 0) {
    const st = burnStats(SIM.arr, f.fm);
    M.mark('fire', `<span class="g"></span><span class="l">Fire · ${st.km2.toFixed(2)} km²<small>${SIM.contained && S.t >= SIM.contained ? 'contained' : 'spreading ' + compass(WIND.from + 180)}</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
  } else if (L.fire && S.t >= 80) {
    M.mark('fire', `<span class="g"></span><span class="l">Heat anomaly<small>satellite · 62%</small></span>`, 'fire');
    M.placeMark('fire', IGNITION[0], IGNITION[1], 40);
  }
  // satellite pass swath
  if (S.t >= 74 && S.t <= 86) {
    const k = (S.t - 74) / 12, y = 12 - k * 24, x = -3 + k * 6;
    M.dline('sat', M.drape([[x - 6, y + 0.4], [x + 6, y - 0.4]], 300, 0.2), 0xffffff, 0.35, false, y.toFixed(2));
    M.mark('satl', `<span class="l">Satellite pass<small>thermal · 375 m pixels</small></span>`, 'place');
    M.placeMark('satl', x + 5, y - 0.2, 600);
  }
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
    S.t = Math.min(END, S.t + dt * S.speed);
    if (S.t >= END) { S.playing = false; setPlayIcon(); }
    dirty = true;
  }
  const f = frame();
  mapUpdate(f);
  M.render(now);
  if (S.playing) directCamera();
  // clock + scrubber
  $('#clk').textContent = clock(S.t);
  $('#tplus').textContent = S.playing ? `Replay ${S.speed}×` : 'Paused';
  $('#fill').style.width = (S.t / END * 100) + '%';
  $('#knob').style.left = (S.t / END * 100) + '%';
  // toasts for events crossed while playing
  if (S.playing) {
    for (const e of SIM.events) if (e.t > lastEvT && e.t <= S.t && e.sev !== 'info') toast(e.text, e.sev);
  }
  lastEvT = S.t;
  slow += dt;
  if (slow > 0.2 || dirty) {
    slow = 0; dirty = false;
    renderProps(); renderCaption(); updatePanel(); renderInspector();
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
