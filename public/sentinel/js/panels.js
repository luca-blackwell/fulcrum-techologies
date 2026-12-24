import { S, can, audit, act, frame, fm, SIM, END, gridState, TWR3_DOWN, toast, setLayer, computeCoverage, writeOverlay, evac, startDrawing, roleName, mountPanel, go } from './main.js';
import { PLACES, DEVICES, GRID, DRONES, TEAMS, ROLES, STAFF, SUSPECT_PLATE, place } from './world.js';
import { WIND, IGNITION, IGNITE_T, NONE, arrivalMap, arrivalNear, arrivalAlong, burnStats } from './fire.js';
import { WEIGHT, KIND_NAME } from './fusion.js';
import { drawFeed, FEED_IDS } from './feeds.js';
import { hAt } from './terrain.js';
import { esc, clock, minutes, fmtMin, fmtKm, compass, sha256, dist, polyLength, hash } from './util.js';
import { drawGraph } from './graph.js';
import { tracks as tracks2, sats, evacPanel, ensembleSection, plain } from './panels2.js';
import { evacRun, carsAt } from './evac.js';
import { personPanel, helpersPanel } from './aipanels.js';
import { threatsPanel, rulesPanel, zonesPanel, alertPanel, crewPanel, reportPanel } from './ops.js';

const ic = d => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONS = {
  overview: ic('<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>'),
  tracks: ic('<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="2"/><path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3"/>'),
  cams: ic('<rect x="2.5" y="5.5" width="11" height="9" rx="2"/><path d="M13.5 9l4-2.5v7l-4-2.5"/>'),
  drones: ic('<circle cx="5" cy="5" r="2.2"/><circle cx="15" cy="5" r="2.2"/><circle cx="5" cy="15" r="2.2"/><circle cx="15" cy="15" r="2.2"/><path d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8"/>'),
  teams: ic('<path d="M10 17s5-4.6 5-8.5a5 5 0 10-10 0C5 12.4 10 17 10 17z"/><circle cx="10" cy="8.5" r="1.8"/>'),
  fire: ic('<path d="M10 2.5s4.8 3.8 4.8 8.6A4.8 4.8 0 0110 16a4.8 4.8 0 01-4.8-4.9c0-2.4 1.6-3.9 1.6-3.9s.3 2 1.8 2.6C8.6 6.9 10 2.5 10 2.5z"/>'),
  grid: ic('<path d="M11 2L4.5 11H10l-1 7 6.5-9H10z"/>'),
  devices: ic('<rect x="5" y="5" width="10" height="10" rx="2"/><path d="M8 2v3M12 2v3M8 15v3M12 15v3M2 8h3M2 12h3M15 8h3M15 12h3"/>'),
  entities: ic('<circle cx="5" cy="6" r="2.2"/><circle cx="15" cy="5" r="2.2"/><circle cx="10" cy="15" r="2.2"/><path d="M7 7l2 6M13 7l-2 6M7.2 5.7l5.6-.5"/>'),
  cases: ic('<path d="M2.5 6.5a2 2 0 012-2h3.2l1.6 1.8h6.2a2 2 0 012 2v6.2a2 2 0 01-2 2H4.5a2 2 0 01-2-2z"/>'),
  access: ic('<path d="M10 2.5l6 2.3v4.6c0 3.7-2.6 6.6-6 8.1-3.4-1.5-6-4.4-6-8.1V4.8z"/><path d="M7.5 10l1.8 1.8 3.4-3.6"/>'),
  sats: ic('<path d="M7.5 7.5l5 5"/><rect x="2.5" y="5" width="5" height="3.2" rx=".8" transform="rotate(-45 5 6.6)"/><rect x="12.5" y="11.8" width="5" height="3.2" rx=".8" transform="rotate(-45 15 13.4)"/><circle cx="10" cy="10" r="2.2"/><path d="M14.5 2.5a3 3 0 013 3"/>'),
  evac: ic('<path d="M3 13.5h11.5l2-3.5H5z"/><circle cx="6" cy="15" r="1.4"/><circle cx="13" cy="15" r="1.4"/><path d="M10 3v4M7.5 5.5L10 3l2.5 2.5"/>'),
  ai: ic('<path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6z"/>'),
  threats: ic('<path d="M10 2.5l7.5 13H2.5z"/><path d="M10 8v3.5M10 13.6v.2"/>'),
  crew: ic('<rect x="6" y="2.5" width="8" height="15" rx="2"/><path d="M9 15h2"/>'),
  zones: ic('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.5"/><path d="M10 3v3.5"/>'),
  alert: ic('<path d="M4 14.5h12l-1.5-2V9a4.5 4.5 0 00-9 0v3.5z"/><path d="M8.5 16.5a1.6 1.6 0 003 0"/>'),
  rules: ic('<path d="M4 5h8M4 10h12M4 15h6"/><circle cx="15" cy="5" r="1.6"/><circle cx="13" cy="15" r="1.6"/>'),
  person: ic('<circle cx="10" cy="8" r="3"/><path d="M4.8 16.5c.6-3 2.6-4.5 5.2-4.5s4.6 1.5 5.2 4.5"/><path d="M2.5 5.5v-3h3M17.5 5.5v-3h-3"/>'),
  helpers: ic('<path d="M8 3l1.5 4L13.5 8.500 9.500 10 8 14l-1.500-4L2.500 8.500l4-1.500z"/><path d="M15 11.500l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
  report: ic('<path d="M5 2.5h7l3 3v12H5z"/><path d="M8 10h4M8 13h4M8 7h2"/>'),
};

const CASES = {
  'SEN-1042': { short: 'Drone over the power plant', name: 'Drone over Coastline Energy Center', steps: ['Triage', 'Responding', 'Handed off', 'Closed'] },
  'SEN-1043': { short: 'Wildfire on the ridge', name: 'Wildfire on the ridge east of Pine Hollow', steps: ['Triage', 'Confirmed', 'Responding', 'Contained', 'Closed'] },
  'SEN-1044': { short: 'Person at the power plant', name: 'Person inside Coastline Energy Center', steps: ['Triage', 'Responding', 'Handed off', 'Closed'] },
};
const pill = (txt, c = '') => `<span class="pill ${c}"><i></i>${esc(txt)}</span>`;
const SEV_PILL = { crit: 'red', warn: 'amber', ok: 'green', ai: 'violet', info: '' };
const SEV_NAME = { crit: 'Critical', warn: 'Warning', ok: 'Resolved', ai: 'Analyst', info: 'Info' };
const locked = (why) => `<div class="empty">${ICONS.access}<br>${esc(why)}</div>`;
function evRow(e) {
  const chips = [];
  if (e.track) chips.push(`<span class="chip" data-go="track:${e.track}">${e.track}</span>`);
  if (e.cam) chips.push(`<span class="chip" data-go="cam:${e.cam}">${e.cam} video</span>`);
  if (e.team) chips.push(`<span class="chip" data-go="team:${e.team}">${e.team}</span>`);
  if (e.drone) chips.push(`<span class="chip" data-go="drone:${e.drone}">${e.drone}</span>`);
  if (e.at) chips.push(`<span class="chip" data-go="at:${e.at.join(',')}">map</span>`);
  if (e.case && e.case !== 'both') chips.push(`<span class="chip" data-go="case:${e.case}">${e.case}</span>`);
  return `<div class="ev ${e.sev}"><time data-go="t:${e.t}" style="cursor:pointer">${clock(e.t)}</time><div><p>${esc(e.text)}</p>${chips.join('')}</div></div>`;
}

// ---------------- Situation ----------------
const overview = {
  title: 'Overview', sub: 'What is happening right now',
  plain: 'One screen for the whole county. Sensors report in, the system connects the dots and suggests what to do, and a person approves every action.',
  html() {
    const f = frame(), gs = gridState(S.t);
    const cases = Object.keys(CASES).map(id => [id, SIM.caseState(id, S.t)]).filter(c => c[1]);
    const open = cases.filter(c => c[1] !== 'Closed').length;
    const crews = f.teams.filter(t => t.mode !== 'idle').length + f.drones.filter(d => d.mode !== 'docked').length;
    let evac = 0;
    if (SIM.approved('P7', S.t)) { const r = evacRun(S.evacPlan === 'west' ? 'west' : 'split'), c = carsAt(r, (S.t - SIM.props.P7.dt) * 15); evac = c ? Math.round(c.c.safe / r.cars * r.people) : 0; }
    const evs = SIM.events.filter(e => e.t <= S.t).slice(-14).reverse();
    return `
    <div class="kpis">
      <div class="kpi ${open ? 'red' : ''}"><b>${open}</b><span>open cases</span></div>
      <div class="kpi ${f.tracks.some(t => t.domain === 'air') ? 'red' : ''}"><b>${f.tracks.length}</b><span>live tracks</span></div>
      <div class="kpi"><b>${crews}</b><span>units out</span></div>
      <div class="kpi ${f.fm > 0 ? 'amber' : ''}"><b>${f.fm > 0 ? burnStats(SIM.arr, f.fm).km2.toFixed(2) : '0'}</b><span>km² burned</span></div>
      <div class="kpi ${gs.out ? 'amber' : 'green'}"><b>${gs.out.toLocaleString()}</b><span>without power</span></div>
      <div class="kpi ${evac ? 'amber' : ''}"><b>${evac.toLocaleString()}</b><span>people evacuated</span></div>
    </div>
    <div class="sec">Cases</div>
    ${cases.length ? cases.map(([id, st]) => `<div class="card click" data-go="case:${id}"><div class="row"><b class="t1">${id}</b><span class="t2">${CASES[id].short}</span><span class="sp"></span>${pill(st, st === 'Closed' ? 'green' : st === 'Handed off' || st === 'Person left' || st === 'Contained' ? 'blue' : 'red')}</div></div>`).join('') : '<div class="empty">No open cases. Everything quiet.</div>'}
    <div class="sec">Live events<span class="sp"></span><span class="t3">${SIM.events.filter(e => e.t <= S.t).length} so far</span></div>
    ${evs.length ? evs.map(evRow).join('') : '<div class="empty">Nothing yet. Press play.</div>'}`;
  },
};

// ---------------- Cameras ----------------
const cams = {
  title: 'Cameras', sub: 'Live video, with what the AI recognizes boxed', wide: true,
  plain: 'Live video from the cameras. Boxes show what the AI recognizes: drones, people, cars, heat. Faces stay blurred unless they belong to staff who agreed to badge matching.',
  mount(el) {
    const allowed = can('cams');
    const list = FEED_IDS.filter(id => S.role !== 'field' || ['C-1', 'C-3', 'C-4', 'C-5', 'C-7'].includes(id));
    const drones = ['D-2', 'D-3'];
    if (!allowed) { el.innerHTML = locked('Auditors see recorded evidence in cases, not live video. Every view of a live feed is logged.'); return; }
    if (!list.includes(S.feed) && !drones.includes(S.feed) && S.feed !== 'D-1') S.feed = list[0];
    el.innerHTML = `<div class="row" style="margin-bottom:10px;gap:6px;flex-wrap:wrap">
      <div class="seg" id="fsel">${[...list, ...drones].map(id => `<button data-f="${id}" class="${S.feed === id ? 'on' : ''}">${id}</button>`).join('')}</div><span class="sp"></span>
      ${can('unmask') ? `<button class="btn sm ${S.unmasked ? 'warn' : ''}" id="unm">${S.unmasked ? 'Mask faces again' : 'Unmask for SEN-1042…'}</button>` : `<span class="t3">Faces stay masked for your role</span>`}
    </div>
    <div class="feeds"><div class="feed big"><canvas data-c="${S.feed}"></canvas></div>${list.filter(id => id !== S.feed).slice(0, 4).map(id => `<div class="feed" data-f="${id}"><canvas data-c="${id}"></canvas></div>`).join('')}</div>
    <div data-live></div>`;
    el.querySelector('#fsel').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { S.feed = b.dataset.f; audit(`Viewed live feed ${S.feed}`); mountPanel(); } };
    el.querySelectorAll('.feed[data-f]').forEach(n => n.onclick = () => { S.feed = n.dataset.f; audit(`Viewed live feed ${S.feed}`); mountPanel(); });
    const u = el.querySelector('#unm');
    if (u) u.onclick = () => {
      if (S.unmasked) { S.unmasked = false; audit('Masked faces again'); mountPanel(); return; }
      S.unmasked = true;
      audit(`Unmasked the person at the SUV for case SEN-1042. Reason: pilot of the drone that crossed the fence. Identity is still not looked up.`, 'privacy');
      toast('Unmasked for SEN-1042. Logged with your name and reason.', 'warn');
      mountPanel();
    };
    this._last = 0;
  },
  frame(el, f) {
    const now = performance.now();
    if (now - (this._last || 0) < 45) return;
    this._last = now;
    const ctx = { fireMin: f.fm, arr: SIM.arr, unmasked: S.unmasked, frame: f };
    el.querySelectorAll('canvas[data-c]').forEach((c, i) => { if (i === 0 || now % 3 < 1.5 || !c._d) { const r = drawFeed(c, c.dataset.c, S.t, f, ctx); c._d = r; } });
  },
  html() {
    if (!can('cams')) return '';
    const id = S.feed;
    const d = DEVICES.find(x => x.id === id);
    const info = id.startsWith('D-') ? `Video from drone ${id}, straight down. Thermal: hotter is whiter.` : `${esc(d.name)}. ${d.alpr ? 'Reads plates. Plates that are not part of a case are masked.' : ''} ${d.ptz ? 'Turns and zooms by itself when a track is cued to it.' : ''}`;
    return `<p class="t2" style="margin-top:10px">${info}</p>
    <div class="sec">Privacy rules</div>
    <div class="card"><p class="t2">Faces are only ever compared with the <b>${STAFF.length} staff who consented</b> to badge matching. Anyone else is masked and never identified, even when unmasked for a case. Every unmask is logged with a name and a reason.</p></div>`;
  },
};

// ---------------- Drones ----------------
const drones = {
  title: 'Our drones', sub: 'Send one anywhere, or draw it a route',
  plain: 'Our three drones live on docks. They follow an intruder from a safe distance, map a fire, or fly any route you draw. They never touch another aircraft.',
  html() {
    const f = frame();
    const dr = S.drawing;
    let plan = '';
    if (dr) {
      const d = f.drones.find(x => x.id === dr.drone), D = DRONES.find(x => x.id === dr.drone);
      const pts = [d.p, ...dr.pts];
      let L = 0, maxH = 0, minClear = Infinity;
      for (let i = 1; i < pts.length; i++) {
        L += dist(pts[i - 1], pts[i]);
        const n = Math.ceil(dist(pts[i - 1], pts[i]) / 0.03);
        for (let s = 0; s <= n; s++) {
          const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * s / n, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * s / n;
          maxH = Math.max(maxH, hAt(x, y));
        }
      }
      const cruise = Math.round(maxH + 120);
      for (let i = 1; i < pts.length; i++) { const n = 20; for (let s = 0; s <= n; s++) { const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * s / n, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * s / n; minClear = Math.min(minClear, cruise - hAt(x, y)); } }
      const mins = (L / (D.speed * 1000 / 15)) * 1000 / 60;
      const bat = Math.round(L / D.speed / 0.25 * (D.id === 'D-1' ? 0.045 : 0.03) * 2 + 4);
      plan = `<div class="card sel"><div class="row"><b class="t1">New route for ${dr.drone}</b><span class="sp"></span><span class="t3">${dr.pts.length} waypoints</span></div>
      <p class="t2" style="margin-top:6px">${dr.pts.length ? 'Click the map to add more points.' : 'Click the map to add waypoints.'} Altitude is set from the terrain under the whole route, so it never flies into a hill.</p>
      ${dr.pts.length ? `<dl class="kv"><dt>Distance</dt><dd>${fmtKm(L)}</dd><dt>Flight time</dt><dd>${Math.max(1, Math.round(mins))} min</dd><dt>Cruise altitude</dt><dd>${cruise} m above sea</dd><dt>Lowest clearance</dt><dd style="color:${minClear >= 100 ? 'var(--green)' : 'var(--amber)'}">${Math.round(minClear)} m over terrain</dd><dt>Battery use</dt><dd>~${bat}% (has ${Math.round(d.bat)}%)</dd></dl>` : ''}
      <div class="row" style="margin-top:10px;gap:6px"><button class="btn pri sm" data-fly ${dr.pts.length ? '' : 'disabled'}>Fly this route</button><button class="btn sm" data-undo ${dr.pts.length ? '' : 'disabled'}>Undo point</button><button class="btn sm" data-cancel>Cancel</button></div></div>`;
    }
    return `${plan}${f.drones.map(d => {
      const D = DRONES.find(x => x.id === d.id);
      return `<div class="card"><div class="row"><b class="t1">${d.id} · ${D.name}</b><span class="sp"></span>${pill(d.mode === 'docked' ? 'Docked' : 'Flying', d.mode === 'docked' ? '' : 'blue')}</div>
      <p class="t2" style="margin:4px 0 8px">${esc(d.task)}</p>
      <div class="row t3"><span>BAT ${Math.round(d.bat)}%</span><span>ALT ${d.alt} m</span><span>LINK ${d.mode === 'docked' ? 'DOCK' : 'MESH+LTE'}</span><span>${esc(D.model)}</span></div>
      <div class="bar ${d.bat < 30 ? 'red' : d.bat < 60 ? 'amber' : ''}" style="margin:8px 0"><i style="width:${d.bat}%"></i></div>
      <div class="row" style="gap:6px"><button class="btn sm" data-go="drone:${d.id}">Find</button><button class="btn sm" data-go="cam:${d.id}">Video</button><button class="btn sm" data-draw="${d.id}">Draw a route</button>${d.mode !== 'docked' ? `<button class="btn sm" data-recall="${d.id}">Recall</button>` : ''}</div></div>`;
    }).join('')}
    <div class="sec">Hostile drones</div>
    <p class="t2">Unknown drones are tracked by radar, radio and cameras together, and their pilot is found by timing the remote control's radio signal. Our drones follow and record from a safe distance. They never touch the other aircraft.</p>`;
  },
};
document.addEventListener('click', e => {
  const t = e.target;
  const draw = t.closest('[data-draw]');
  if (draw && t.closest('#panel')) startDrawing(draw.dataset.draw);
  const rc = t.closest('#panel [data-recall]');
  if (rc) { act({ type: 'drone.recall', drone: rc.dataset.recall }); audit(`Recalled ${rc.dataset.recall}`, 'command'); }
  if (t.closest('[data-fly]') && S.drawing) {
    act({ type: 'drone.route', drone: S.drawing.drone, pts: S.drawing.pts.slice() });
    audit(`Sent ${S.drawing.drone} on a drawn route with ${S.drawing.pts.length} waypoints`, 'command');
    toast(`${S.drawing.drone} is flying your route`, 'ok');
    S.drawing = null; document.querySelector('#map').classList.remove('picking');
  }
  if (t.closest('[data-undo]') && S.drawing) S.drawing.pts.pop();
  if (t.closest('[data-cancel]')) { S.drawing = null; document.querySelector('#map').classList.remove('picking'); }
});

// ---------------- Teams and radio ----------------
const teams = {
  title: 'Crews and radio', sub: 'Where every crew is and how their messages get through',
  plain: "Each crew's tablet finds a way to get messages through: the cell network if a tower is up, otherwise radio relays hopping over the hills, and satellite as a last resort.",
  html() {
    const f = frame();
    const msgs = SIM.msgs.filter(m => m.t <= S.t).slice(-8).reverse();
    return `${S.t >= TWR3_DOWN ? '<p class="lede"><b style="color:var(--red)">The ridge cell tower (TWR-3) is down.</b> Crews near the fire are on radio relays.</p>' : ''}
    ${f.teams.map(tm => {
      const T = TEAMS.find(x => x.id === tm.id), c = tm.comms;
      const color = c ? { cell: 'green', mesh: 'blue', sat: 'amber' }[c.via] : '';
      return `<div class="card click" data-go="team:${tm.id}"><div class="row"><b class="t1">${T.name}</b><span class="sp"></span>${c ? pill(c.label, color) : ''}</div>
      <p class="t2" style="margin-top:4px">${esc(tm.task)} · ${esc(T.who)}</p>
      ${c && c.via === 'mesh' ? `<p class="t3" style="margin-top:6px">${c.ids.map(x => x === 'ME' ? tm.id : x).join(' → ')} · ${c.ms} ms</p>` : c ? `<p class="t3" style="margin-top:6px">${c.ms < 1000 ? c.ms + ' ms' : (c.ms / 1000).toFixed(0) + ' s · text only'}</p>` : ''}</div>`;
    }).join('')}
    <div class="sec">Messages</div>
    ${msgs.length ? msgs.map(m => {
      const tm = f.teams.find(x => x.id === m.from);
      const fr = SIM.frames[Math.round(m.t / 0.25)] || SIM.frames[SIM.frames.length - 1];
      const c = fr.teams.find(x => x.id === m.from).comms;
      return `<div class="ev"><time>${clock(m.t, false)}</time><div><p><b>${m.from}</b> ${esc(m.text)}</p><span class="t3">via ${c ? esc(c.label) : '—'}${c && c.ids ? ' · ' + c.ids.slice(1).join(' → ') : ''}</span></div></div>`;
    }).join('') : '<div class="empty">No messages yet.</div>'}`;
  },
};

// ---------------- Fire and weather ----------------
const fire = {
  title: 'Fire forecast', sub: 'Where the fire will go, and when',
  mount(el) {
    el.innerHTML = `<div data-live></div>
    <div class="sec">What if the wind changes?</div>
    <p class="t2">Re-runs the model from the same ignition with your wind. Dashed blue lines on the map.</p>
    <div class="slider"><span>From</span><input type="range" id="wd" min="0" max="359" value="${S.whatif ? S.whatif.wind.from : 60}"><b id="wdv"></b></div>
    <div class="slider"><span>Speed</span><input type="range" id="ws" min="0" max="45" value="${S.whatif ? S.whatif.wind.mph : 22}"><b id="wsv"></b></div>
    <div class="row" style="gap:6px;margin-top:6px"><button class="btn sm" id="wrun">Run what-if</button>${S.whatif ? '<button class="btn sm" id="wclr">Clear</button>' : ''}</div>
    <div id="wout"></div>`;
    const wd = el.querySelector('#wd'), ws = el.querySelector('#ws');
    const lab = () => { el.querySelector('#wdv').textContent = `${compass(+wd.value)} ${wd.value}°`; el.querySelector('#wsv').textContent = `${ws.value} mph`; };
    wd.oninput = ws.oninput = lab; lab();
    const runIt = () => {
      const wind = { from: +wd.value, mph: +ws.value };
      const r = arrivalMap(wind);
      S.whatif = { wind, arr: r.arr, ms: r.ms };
      audit(`Ran fire what-if: wind from ${compass(wind.from)} at ${wind.mph} mph (${r.ms.toFixed(0)} ms)`, 'model');
      writeOverlay(); mountPanel();
    };
    el.querySelector('#wrun').onclick = runIt;
    wd.onchange = ws.onchange = runIt;
    const c = el.querySelector('#wclr'); if (c) c.onclick = () => { S.whatif = null; writeOverlay(); mountPanel(); };
    if (S.whatif) {
      const rows = targets().map(([n, f]) => [n, f(SIM.arr), f(S.whatif.arr)]);
      el.querySelector('#wout').innerHTML = `<table class="tb" style="margin-top:10px"><tr><th>Reaches</th><th>Now</th><th>What-if</th></tr>${rows.map(([n, a, b]) => `<tr><td>${n}</td><td class="mono">${a === NONE ? '—' : fmtMin(a)}</td><td class="mono" style="color:${b < a ? 'var(--red)' : 'var(--green)'}">${b === NONE ? 'never' : fmtMin(b)}</td></tr>`).join('')}</table><p class="t3" style="margin-top:6px">Model run: ${S.whatif.ms.toFixed(1)} ms for 65,536 cells</p>`;
    }
  },
  html() {
    const f = frame();
    const m = f.fm;
    const wx = [['WX-1', 'Plant', 6, 260], ['WX-2', 'Ridge', WIND.mph, WIND.from], ['WX-3', 'Valley', 11, 120]];
    const live = m >= 0 && S.t >= 80;
    const st = live ? burnStats(SIM.arr, Math.max(0, m)) : null;
    const rows = live ? targets().map(([n, fn]) => { const a = fn(SIM.arr); return `<tr><td>${n}</td><td class="mono" style="color:${a - m < 45 ? 'var(--red)' : a - m < 90 ? 'var(--amber)' : 'var(--ink2)'}">${a === NONE ? '—' : a <= m ? 'reached' : 'in ' + fmtMin(a - m)}</td></tr>`; }).join('') : '';
    const contained = SIM.contained && S.t >= SIM.contained;
    return `${live ? `<div class="kpis"><div class="kpi amber"><b>${st.km2.toFixed(2)}</b><span>km² burned</span></div><div class="kpi"><b>${st.perimKm.toFixed(1)}</b><span>km of edge</span></div><div class="kpi ${contained ? 'green' : 'red'}"><b>${contained ? 'Held' : compass(WIND.from + 180)}</b><span>${contained ? 'contained' : 'spreading to'}</span></div></div>
    ${plain('The model works out, for every patch of ground, when the fire would get there. Fire runs faster uphill, with the wind, and through dry brush. <b>Orange lines</b> on the map show where the fire will be every 15 minutes.')}
    <div class="sec">When it gets there (best guess)</div><table class="tb">${rows}</table>`
    : `<p class="lede">${S.t >= 72 ? 'Something is starting on the ridge, but no sensor has seen it yet.' : 'No fire. The model is ready and runs the moment one is detected.'}</p>`}
    ${live ? ensembleSection() : ''}
    <div class="sec">Weather masts</div>
    <table class="tb"><tr><th>Mast</th><th>Wind</th><th>Gust</th><th>Humidity</th></tr>${wx.map(([id, n, mph, from], i) => `<tr class="click" data-go="dev:${id}"><td>${id} · ${n}</td><td class="mono">${compass(from)} ${Math.round(mph + Math.sin(S.t / 7 + i) * 2)} mph</td><td class="mono">${Math.round(mph * 1.6)}</td><td class="mono">${Math.round(14 + i * 4 + Math.sin(S.t / 11) * 2)}%</td></tr>`).join('')}</table>`;
  },
};
function targets() {
  return [
    ['Pine Hollow (first homes)', a => arrivalNear(a, 2.3, -2.9, 0.6)],
    ['Pine Hollow Road', a => arrivalAlong(a, [[3.4, -3.1], [5.0, -2.9]], 0.2).min],
    ['Skyline Road', a => arrivalAlong(a, [[1.4, -2.0], [2.0, -2.8]], 0.2).min],
    ['Ridge Substation', a => arrivalNear(a, 1.6, -1.2, 0.3)],
    ['Line 1 (115 kV)', a => arrivalAlong(a, GRID.lines[0].pts, 0.2).min],
    ['Cell site TWR-3', a => arrivalNear(a, 3.9, -1.9, 0.2)],
  ];
}

// ---------------- Power grid ----------------
const grid = {
  title: 'Power', sub: 'A live model of the power lines near the fire',
  plain: 'A live model of the power lines. When the fire threatens a line, the system works out who would lose power, and which switch would keep them on.',
  mount(el) { el.innerHTML = '<div data-live></div>'; setLayer('grid', true); },
  html() {
    const gs = gridState(S.t);
    const W = 340, Hh = 210;
    const pos = { gen: [40, 150], ssn: [40, 50], ssr: [230, 150], ts4: [230, 50], pine: [300, 200], valley: [310, 105], town: [120, 20] };
    const ln = (a, b, on, label, dash) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${on ? '#a99bff' : '#4a4f57'}" stroke-width="${on ? 2.5 : 1.5}" ${dash ? 'stroke-dasharray="5 4"' : ''}/><text x="${(a[0] + b[0]) / 2 + 4}" y="${(a[1] + b[1]) / 2 - 5}" fill="#8a929b" font-size="10" font-family="JetBrains Mono">${label}</text>`;
    const nd = (p, label, kind, ok = true) => `<g><rect x="${p[0] - 7}" y="${p[1] - 7}" width="14" height="14" rx="${kind === 'load' ? 7 : 3}" fill="#0b0e12" stroke="${ok ? '#eef1f4' : '#ff5a4e'}" stroke-width="1.5"/><text x="${p[0]}" y="${p[1] + 22}" fill="#c2c8cf" font-size="10.5" text-anchor="middle">${label}</text></g>`;
    const l1t = arrivalAlong(SIM.arr, GRID.lines[0].pts, 0.2).min, m = Math.max(0, frame().fm);
    return `<svg viewBox="0 0 ${W} ${Hh + 20}" width="100%" style="display:block;margin-bottom:8px">
      ${ln(pos.gen, pos.ssr, gs.lines.L1, 'L1 115kV')}${ln(pos.gen, pos.ssn, gs.lines.L2, 'L2')}
      ${ln(pos.ssn, pos.ts4, gs.lines.L3, '')}${ln(pos.ts4, pos.ssr, gs.lines.L3, 'TS-4', !gs.ts4)}
      ${ln(pos.ssr, pos.pine, gs.lines.F1, 'R1')}${ln(pos.ssr, pos.valley, gs.lines.F2, 'R2')}${ln(pos.ssn, pos.town, gs.lines.F3, 'N1')}
      ${nd(pos.gen, 'Plant', 'gen')}${nd(pos.ssn, 'North sub', 'sub')}${nd(pos.ssr, 'Ridge sub', 'sub', gs.ssrFed)}
      ${nd(pos.ts4, gs.ts4 ? 'TS-4 closed' : 'TS-4 open', 'sw')}${nd(pos.pine, 'Pine Hollow', 'load', gs.lines.F1)}${nd(pos.valley, 'Valley East', 'load', gs.lines.F2)}${nd(pos.town, 'Calder', 'load', true)}
    </svg>
    <div class="kpis"><div class="kpi ${gs.out ? 'amber' : 'green'}"><b>${gs.out.toLocaleString()}</b><span>customers out</span></div><div class="kpi ${gs.lines.F2 ? 'green' : 'red'}"><b>${gs.lines.F2 ? 'Grid' : 'Backup'}</b><span>hospital power</span></div><div class="kpi ${l1t - m < 60 && frame().fm >= 0 ? 'red' : ''}"><b>${frame().fm >= 0 ? fmtMin(Math.max(0, l1t - m)) : '—'}</b><span>fire to Line 1</span></div></div>
    <div class="sec">Lines</div>
    <table class="tb"><tr><th>Line</th><th>State</th><th>Serves</th></tr>${GRID.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${gs.lines[l.id] ? pill('On', 'green') : pill('Off', 'red')}</td><td class="t2">${l.customers ? l.customers.toLocaleString() + ' customers' : 'Transmission'}${l.critical ? ' · ' + esc(l.critical) : ''}</td></tr>`).join('')}</table>
    <p class="t2" style="margin-top:10px">The twin knows which line feeds what. When the fire model puts Line 1 at risk, it works out who would lose power and which switch keeps them on.</p>`;
  },
};

// ---------------- Devices ----------------
const devices = {
  title: 'Equipment', sub: 'Every camera, sensor, tower and relay',
  plain: 'Every piece of equipment, whether it is working, and its software version. Out-of-date software is flagged and can be updated from here.',
  html() {
    const rows = [...DEVICES, ...DRONES.map(d => ({ id: d.id, kind: 'drone', name: d.name + ' drone', fw: '5.4.2', link: 'mesh', site: d.id === 'D-3' ? 'valley' : 'plant' }))];
    const ok = rows.filter(d => !(d.id === 'TWR-3' && S.t >= TWR3_DOWN)).length;
    const upd = S.fwDone;
    return `<div class="kpis"><div class="kpi ${ok < rows.length ? 'amber' : 'green'}"><b>${ok}/${rows.length}</b><span>healthy</span></div><div class="kpi"><b>100%</b><span>encrypted links</span></div><div class="kpi ${upd ? 'green' : 'amber'}"><b>${upd ? 0 : 1}</b><span>firmware behind</span></div></div>
    <table class="tb" style="margin-top:12px"><tr><th>Device</th><th>Link</th><th>Firmware</th><th>Health</th></tr>
    ${rows.map(d => {
      const off = d.id === 'TWR-3' && S.t >= TWR3_DOWN;
      const beat = off ? `${Math.round(minutes(S.t - TWR3_DOWN))} min ago` : `${(1 + hash(d.id, Math.floor(S.t)) * 4).toFixed(0)} s ago`;
      const behind = d.outdated && !upd;
      return `<tr class="click" data-go="dev:${d.id}"><td><b class="mono">${d.id}</b><div class="t3">${esc(d.name)}</div></td><td class="t2">${d.link}<div class="t3">${d.kind === 'tower' ? 'carrier' : 'mTLS · AES-256'}</div></td><td class="mono" style="color:${behind ? 'var(--amber)' : 'inherit'}">${behind ? d.fw + ' → 6.1.4' : d.fw}</td><td>${off ? pill('Offline', 'red') : pill('OK', 'green')}<div class="t3">${beat}</div></td></tr>`;
    }).join('')}</table>
    ${upd ? '' : `<div class="card" style="margin-top:10px"><div class="row"><span class="t2">C-4 is one firmware version behind. Updates roll out one device at a time and roll back on failure.</span><button class="btn sm" id="fwup">Update</button></div></div>`}`;
  },
};
document.addEventListener('click', e => {
  if (!e.target.closest('#fwup')) return;
  if (!can('approve')) { toast('Only the watch officer can push firmware.', 'warn'); return; }
  S.fwDone = true; audit('Pushed firmware 6.1.4 to C-4 (signed, staged, verified)', 'command'); toast('C-4 updated to 6.1.4 · signature verified', 'ok');
});

// ---------------- Entities ----------------
const entities = {
  title: 'Connections', sub: 'How the drone was tied to the SUV',
  plain: 'How the system tied the drone to the SUV: the same place, the same time, and the same remote control heard three nights earlier. It never identifies anyone by their face.',
  mount(el) {
    if (S.role === 'field') { el.innerHTML = locked('Link analysis is for the watch officer and analysts.'); return; }
    el.innerHTML = `<canvas class="graph" id="gcv"></canvas><div class="legend"><span><i style="background:#ff5a4e"></i>Drone</span><span><i style="background:#ffb547"></i>Vehicle</span><span><i style="background:#ff8fa0"></i>Signal</span><span><i style="background:#a99bff"></i>Analyst link</span><span><i style="background:#7cc4ff"></i>Our side</span><span><i style="background:#8a929b"></i>History</span></div><div data-live></div>`;
  },
  frame(el) { const c = el.querySelector('#gcv'); if (c) drawGraph(c, S.t); },
  html() {
    if (S.role === 'field') return '';
    return SIM.linkedAt && S.t >= SIM.linkedAt ? `<div class="sec">Why they are linked</div>
    <div class="card"><p class="t2"><b>1. Place.</b> The radio fix on the remote control is within ${Math.max(5, Math.round((frame().pilot ? dist(frame().pilot.p, [-3.73, -2.3]) : 0.02) * 1000))} m of where SUV ${SUSPECT_PLATE} is parked.<br><b>2. Time.</b> It parked 1 minute before the control link appeared and left 10 minutes after the drone landed beside it.<br><b>3. History.</b> On Dec 18 at 02:31 the same plate was read by C-9, and 9 minutes later RF-2 heard controller 7F:2C:91 near the port for 6 minutes.</p></div>
    <p class="t3" style="margin-top:8px">No face was used. The driver is never identified by the system. That is for the Sheriff.</p>` : '<div class="empty">Nothing linked yet. The graph grows as the night goes on.</div>';
  },
};

// ---------------- Cases ----------------
const hashes = new Map();
async function hashOf(s) { if (!hashes.has(s)) hashes.set(s, await sha256(s)); return hashes.get(s); }
const cases = {
  title: 'Cases and evidence', sub: 'From alert to sealed evidence pack',
  plain: 'Every incident becomes a case. Everything that happened (video, tracks, decisions, approvals) is kept in order and sealed, so nobody can change it later.',
  html() {
    const sel = S.caseSel || 'SEN-1042';
    const items = SIM.evidence.filter(e => e.t <= S.t && (e.case === sel));
    const st = SIM.caseState(sel, S.t);
    const steps = CASES[sel].steps.map(s => s === 'Handed off' && st === 'Person left' ? st : s);
    const idx = steps.indexOf(st);
    const decisions = Object.values(SIM.props).filter(p => (p.case === sel || p.case === 'both') && p.at <= S.t);
    let chain = '';
    let prev = '0'.repeat(64);
    const rows = items.map((e, i) => {
      const body = JSON.stringify({ i, t: clock(e.t), case: e.case, kind: e.kind, title: e.title, src: e.src, prev });
      const h = hashes.get(body);
      if (!h) hashOf(body);
      prev = h || prev;
      return `<tr><td class="mono t3">${clock(e.t, false)}</td><td>${esc(e.title)}<div class="t3">${e.src} → evidence store → ${sel}</div></td><td class="mono t3">${h ? h.slice(0, 10) : '…'}</td></tr>`;
    }).join('');
    chain = prev;
    const sealed = SIM.approved('P8', S.t);
    return `<div class="seg" style="margin-bottom:10px">${Object.keys(CASES).map(id => `<button data-case="${id}" class="${sel === id ? 'on' : ''}">${id}</button>`).join('')}</div>
    ${st ? `<div class="card"><div class="row"><b class="t1">${CASES[sel].name}</b><span class="sp"></span>${pill(st, st === 'Closed' ? 'green' : 'amber')}</div>
    <div class="row" style="margin-top:10px;gap:4px">${steps.map((s, i) => `<div style="flex:1"><div class="bar ${i <= idx ? '' : ''}"><i style="width:${i <= idx ? 100 : 0}%;background:${i <= idx ? 'var(--violet)' : ''}"></i></div><div class="t3" style="margin-top:4px">${s}</div></div>`).join('')}</div></div>
    <div class="sec">Decisions</div>
    ${decisions.map(p => `<div class="ev"><time>${clock(p.at, false)}</time><div><p>${esc(p.title)}</p><span class="t3">${p.status === 'pending' || p.dt > S.t ? 'waiting for approval' : `${p.status} by ${p.by} at ${clock(p.dt, false)}`}</span></div></div>`).join('') || '<div class="empty">None yet.</div>'}
    <div class="sec">Evidence · chain of custody<span class="sp"></span>${sealed ? pill('Sealed', 'green') : ''}</div>
    <table class="tb"><tr><th>Time</th><th>Item</th><th>SHA-256</th></tr>${rows}</table>
    <p class="t2" style="margin-top:8px">Each item's hash includes the one before it, so changing any clip or note breaks every hash after it.${sealed ? ` Pack sealed with head <span class="mono">${chain.slice(0, 16)}…</span>` : ''}</p>
    <div class="row" style="margin-top:10px"><button class="btn sm" id="exp" ${can('export') ? '' : 'disabled'}>Download evidence pack</button>${can('export') ? '' : '<span class="t3">Your role cannot export</span>'}</div>` : '<div class="empty">This case has not been opened yet.</div>'}`;
  },
};
document.addEventListener('click', async e => {
  const c = e.target.closest('[data-case]');
  if (c) { S.caseSel = c.dataset.case; return; }
  if (e.target.closest('#exp')) {
    const sel = S.caseSel || 'SEN-1042';
    const items = SIM.evidence.filter(x => x.t <= S.t && x.case === sel);
    let prev = '0'.repeat(64);
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const body = JSON.stringify({ i, t: clock(it.t), case: it.case, kind: it.kind, title: it.title, src: it.src, prev });
      const h = await sha256(body);
      out.push({ i, time: clock(it.t), kind: it.kind, title: it.title, source: it.src, prev, sha256: h });
      prev = h;
    }
    const pack = { case: sel, exported: clock(S.t), by: roleName(), note: 'Synthetic demo data. Recompute each sha256 over {i,t,case,kind,title,src,prev} to verify.', head: prev, items: out };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
    a.download = `${sel}-evidence-pack.json`; a.click();
    audit(`Exported evidence pack ${sel} (${out.length} items, head ${prev.slice(0, 12)})`, 'export');
  }
});

// ---------------- Access and audit ----------------
const access = {
  title: 'Who did what', sub: 'Who is allowed to do what, and a record of every action',
  plain: 'Each person sees only what their job needs. Every action, by anyone, is written down here.',
  html() {
    const role = ROLES.find(r => r.id === S.role);
    const perms = [['approve', 'Approve actions'], ['unmask', 'Unmask faces for a case'], ['cams', 'Watch live video'], ['drones', 'Fly drones'], ['export', 'Export evidence'], ['audit', 'Read the audit log']];
    if (!can('audit')) return `<div class="card"><b class="t1">${esc(role.name)} · ${esc(role.title)}</b><p class="t2" style="margin-top:4px">Your role cannot read the audit log. Switch to Maya Ortega or Sam Whitfield at the top.</p></div>${permTable(perms)}`;
    const sys = SIM.events.filter(e => e.t <= S.t).map(e => ({ t: e.t, who: 'Sentinel', what: e.text, kind: e.sev === 'ai' ? 'analyst' : 'system' }));
    const dec = Object.values(SIM.props).filter(p => p.status !== 'pending' && p.dt <= S.t).map(p => ({ t: p.dt, who: p.by, what: `${p.status === 'approved' ? 'Approved' : 'Declined'}: ${p.title}`, kind: 'decision' }));
    const all = [...sys, ...dec, ...S.audit.filter(a => a.t <= S.t)].sort((a, b) => a.t - b.t);
    return `${permTable(perms)}
    <div class="sec">Audit log<span class="sp"></span><span class="t3">${all.length} entries · append-only</span></div>
    ${all.slice(-40).reverse().map(a => `<div class="ev"><time>${clock(a.t)}</time><div><p><b>${esc(a.who)}</b> ${esc(a.what)}</p><span class="t3">${a.kind}</span></div></div>`).join('')}`;
  },
};
function permTable(perms) {
  return `<table class="tb"><tr><th></th>${ROLES.map(r => `<th style="text-align:center;${r.id === S.role ? 'color:var(--ink)' : ''}">${esc(r.title.split(' ')[0])}</th>`).join('')}</tr>
  ${perms.map(([k, n]) => `<tr><td class="t2">${n}</td>${ROLES.map(r => `<td style="text-align:center;color:${r.can.includes(k) ? 'var(--green)' : 'var(--faint)'}">${r.can.includes(k) ? '●' : '—'}</td>`).join('')}</tr>`).join('')}</table>
  <p class="t3" style="margin-top:6px">Plant security lead sees plant cameras only.</p>`;
}

export const PANELS = { overview, person: personPanel, helpers: helpersPanel, threats: threatsPanel, tracks: tracks2, cams, drones, teams, crew: crewPanel, sats, fire, zones: zonesPanel, evac: evacPanel, alert: alertPanel, grid, devices, rules: rulesPanel, entities, cases, report: reportPanel, access };
