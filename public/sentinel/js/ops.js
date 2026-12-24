// Operator features that real command centers sell on: a ranked threat queue,
// the rules behind every suggestion, evacuation zones, the public alert, a
// crew's phone, trails, response times, the after-action report and exports.
// All of it reads the same simulation and action log as the rest of the demo.

import { S, frame, SIM, act, audit, toast, setLayer, END } from './main.js';
import { RULES, SATPASS } from './engine.js';
import { DRONES, TEAMS, ROADS } from './world.js';
import { tech } from './panels2.js';
import { esc, clock, dist, polyLength } from './util.js';
import { threats, ZONES, STATUS, zoneStatus as zoneAt, alertText, kpis, geojson as gj, kml as km, cot as ct, capXml as cap, download, fmtDur, realMin } from './opsdata.js';
export { ZONES };
const zoneStatus = () => zoneAt(S.t);
const geojson = () => gj(S.t), kml = () => km(S.t), cot = () => ct(S.t), capXml = () => cap(S.t);

const pill = (txt, c = '') => `<span class="pill ${c}"><i></i>${esc(txt)}</span>`;

// ================= threat queue =================
const level = s => s >= 70 ? ['High', 'red'] : s >= 40 ? ['Medium', 'amber'] : ['Low', ''];

export const threatsPanel = {
  title: 'Threat queue', sub: 'Every drone, ranked by how dangerous it is',
  plain: 'Unknown drones go to the top of the list, ranked by risk. The score adds up simple reasons you can read, so a person can check it.',
  html() {
    const f = frame(), q = threats(f);
    const ours = f.drones.filter(d => d.mode !== 'docked');
    const rows = q.map((x, i) => {
      const [lv, c] = level(x.score);
      return `<div class="card click thr" data-go="track:${x.tr.id}">
        <div class="row"><span class="rank">${i + 1}</span><b class="t1">${esc(x.name)}</b><span class="sp"></span>${pill(lv + ' risk', c)}<b class="mono score ${c}">${x.score}</b></div>
        <div class="bar ${c}" style="margin:7px 0"><i style="width:${x.score}%"></i></div>
        <p class="t2">${esc(x.model.name)} · ${esc(x.model.mass)} · ${esc(x.model.band)} control · ${Math.round(x.speed)} m/s · ${x.alt} m up</p>
        <ul class="why">${x.reasons.map(([w, p]) => `<li><span>${esc(w)}</span><b class="mono">${p > 0 ? '+' : ''}${p}</b></li>`).join('')}</ul>
      </div>`;
    }).join('');
    return `${rows || '<div class="empty">No unknown drones in the air.</div>'}
    <div class="sec">Ours, not a threat</div>
    ${DRONES.map(d => { const fd = f.drones.find(x => x.id === d.id); return `<div class="card click" data-go="drone:${d.id}"><div class="row"><b class="t1">${d.id} · ${esc(d.name)}</b><span class="sp"></span>${pill(fd.mode === 'docked' ? 'Docked' : 'Flying', fd.mode === 'docked' ? '' : 'blue')}</div><p class="t3" style="margin-top:4px">${esc(d.model)} · broadcasts its ID, so it is never scored</p></div>`; }).join('')}
    ${ours.length ? '' : ''}
    ${tech('How the score and the type are worked out', `<p>The score is a sum of plain reasons, capped at 100: inside the fence +35 (or inside the no-fly zone +18), closeness to the plant up to +15, speed toward the plant up to +12, how sure the tracker is up to +15, a radio signature already linked to an earlier case +10, and −12 for a drone that keeps outside while another goes in (a decoy pattern).</p>
    <p style="margin-top:6px">The type comes from a small library matched on top speed, altitude band and the radio band of its control link. Our own drones broadcast their ID, so they are listed but never scored. Real products such as Dedrone use a library of about 300 models.</p>`)}`;
  },
};

// ================= rules =================
export const rulesPanel = {
  title: 'Rules', sub: 'Why each suggestion appears, and what happens without it',
  plain: 'Every suggestion comes from a rule written in plain words. Switch a rule off and the whole night plays again without it, so you can see what it was worth.',
  html() {
    const off = SIM.rulesOff;
    return RULES.map(r => {
      const on = !off.has(r.id);
      const ps = r.props.map(id => SIM.props[id]).filter(Boolean);
      const sk = r.props.find(id => SIM.skipped[id] != null);
      let state;
      if (!on && sk) state = `<p class="t2 rstate"><b style="color:var(--amber)">Off.</b> At ${clock(SIM.skipped[sk], false)} it would have suggested this. Nothing was suggested.</p>`;
      else if (!on) state = `<p class="t3 rstate">Off. Hasn't come up yet tonight.</p>`;
      else if (ps.length && ps[0].at <= S.t) state = `<p class="t2 rstate">Fired at ${clock(ps[0].at, false)}: ${ps.map(p => esc(p.title)).join('; ')}. ${ps[0].status === 'approved' ? (ps[0].dt <= S.t ? `Approved by ${esc(ps[0].by)}.` : 'Waiting for a person.') : ps[0].status === 'declined' ? 'Declined.' : 'Waiting for a person.'}</p>`;
      else state = `<p class="t3 rstate">Waiting. Hasn't come up yet.</p>`;
      return `<div class="card rule ${on ? '' : 'off'}"><div class="row"><span class="mono t3">${r.id}</span><span class="sp"></span><label class="sw"><input type="checkbox" data-rule="${r.id}" ${on ? 'checked' : ''}><i></i><span>${on ? 'On' : 'Off'}</span></label></div>
        <p class="rwhen"><b>When</b> ${esc(r.when.charAt(0).toLowerCase() + r.when.slice(1))}</p>
        <p class="rthen"><b>Then</b> ${esc(r.then.charAt(0).toLowerCase() + r.then.slice(1))}</p>
        ${state}</div>`;
    }).join('') + `<p class="t3" style="margin-top:8px">Try it: switch off R5 and Engine 41 drives into the fire. Switch off R4 and the hospital goes onto backup power.</p>
    ${tech('How switching a rule replays the night', `<p>A rule change is written to the same action log as approvals. The engine is deterministic, so it replays all ${END * 4} steps of the night from the start with that rule off (about ${Math.round(SIM.ms)} ms) and every later event, number and map layer follows from it.</p>`)}`;
  },
  mount(el) {
    el.innerHTML = '<div data-live></div>';
    el.addEventListener('change', e => {
      const c = e.target.closest('[data-rule]'); if (!c) return;
      const id = c.dataset.rule, r = RULES.find(x => x.id === id);
      act({ type: 'rule', id, on: c.checked });
      audit(`Rule ${id} switched ${c.checked ? 'on' : 'off'}: ${r.then}`, 'decision');
      toast(`Rule ${id} ${c.checked ? 'on' : 'off'}. The night was replayed.`, c.checked ? 'ok' : 'warn');
    });
  },
};

// ================= evacuation zones =================
export const zonesPanel = {
  title: 'Evacuation zones', sub: 'Each neighborhood, its people, and what to tell them',
  plain: "The county is split into zones. Each zone's status comes from the fire forecast: <b>Ready</b> if the fire could arrive within 4 hours, <b>Warning</b> within 2, <b>Order</b> within 1. A person still sends every order.",
  html() {
    const zs = zoneStatus();
    const tot = s => zs.filter(z => z.st === s).reduce((a, z) => a + z.people, 0);
    return `<div class="kpis"><div class="kpi ${tot('Order') ? 'red' : ''}"><b>${tot('Order').toLocaleString()}</b><span>people in Order zones</span></div><div class="kpi ${tot('Warning') ? 'amber' : ''}"><b>${tot('Warning').toLocaleString()}</b><span>in Warning</span></div><div class="kpi"><b>${tot('Ready').toLocaleString()}</b><span>in Ready</span></div></div>
    <table class="tb zt"><tr><th>Zone</th><th>People</th><th>Fire could arrive</th><th>Status</th></tr>
    ${zs.map(z => `<tr class="click" data-go="at:${z.c.join(',')}"><td><b>${z.id}</b> <span class="t2">${esc(z.name)}</span></td><td class="mono">${z.people.toLocaleString()}</td><td class="mono t2">${S.t < SATPASS.t ? '—' : z.left === Infinity ? 'not in forecast' : z.left <= 0 ? 'burning now' : 'in ' + (z.left < 90 ? Math.round(z.left) + ' min' : (z.left / 60).toFixed(1) + ' h')}</td><td>${pill(z.st, STATUS[z.st][1])}${z.sent ? ' <span class="t3">sent</span>' : ''}</td></tr>`).join('')}</table>
    <p class="t3" style="margin-top:6px">${S.t < SATPASS.t ? 'No fire known yet, so every zone is Clear.' : 'Statuses update as the fire grows. Turn on the Zones map layer to see them.'}</p>
    ${tech('How the statuses are set', `<p>For each zone the system takes the earliest time the fire forecast reaches any 91 m cell inside it, and subtracts how long the fire has burned so far. Thresholds follow the Ready, Set, Go levels many US counties use. Resident and home counts are fixed numbers for this made-up county.</p>`)}`;
  },
  mount(el) { el.innerHTML = '<div data-live></div>'; if (!S.layers.zones) setLayer('zones', true); },
};
const ZCOL = { Clear: 0x5fe0a0, Ready: 0x7cc4ff, Warning: 0xffb547, Order: 0xff5a4e };
export function drawZones(M) {
  if (!S.layers.zones) return;
  for (const z of zoneStatus()) {
    M.dline('zone-' + z.id, M.drape(M.circle(z.c, z.r, 72), 30, 0.08), ZCOL[z.st], z.st === 'Clear' ? 0.35 : 0.85, z.st === 'Clear' || z.st === 'Ready', 'z' + z.st);
    M.mark('zl-' + z.id, `<span class="l">${z.id} · ${z.st}<small>${z.people.toLocaleString()} people</small></span>`, 'place zone z' + z.st.toLowerCase());
    M.placeMark('zl-' + z.id, z.c[0], z.c[1] + z.r, 40);
  }
}

// ================= public alert =================
async function qrSvg(text) {
  const { default: qrcode } = await import('./vendor/qrcode.js');
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" width="132" height="132" shape-rendering="crispEdges" aria-label="QR code for the resident page"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${d}" fill="#0b0b0c"/></svg>`;
}
const QR = { url: '', svg: '', busy: false };
const residentUrl = () => new URL(`alert/?z=PH-1&t=${Math.round(SIM.props.P7 && SIM.props.P7.dt ? SIM.props.P7.dt : 122)}`, location.href.split('?')[0].replace(/[^/]*$/, '')).href;
export const alertPanel = {
  title: 'Public alert', sub: 'What residents get on their phones',
  plain: 'When a person approves the evacuation order, residents in that zone get an emergency alert on their phone, in English and Spanish, with a link to a page that shows them where to go.',
  html() {
    const p7 = SIM.props.P7, sent = SIM.approved('P7', S.t), a = alertText();
    const when = sent ? clock(p7.dt, false) : null;
    const lim = s => `<span class="mono ${s.length > 360 ? 'red' : 't3'}">${s.length} / 360 characters</span>`;
    return `<div class="phone"><div class="ph-notch"></div><div class="ph-time">${clock(S.t, false)}</div>
      ${sent ? `<div class="wea"><div class="wea-h"><b>Emergency Alert</b><span>now</span></div><p>${esc(a.en)}</p></div><div class="wea es"><div class="wea-h"><b>Alerta de Emergencia</b><span>now</span></div><p>${esc(a.es)}</p></div>`
      : `<div class="ph-idle">${p7 && p7.at <= S.t ? (p7.status === 'declined' ? 'The order was declined. No alert sent.' : 'Order suggested. Waiting for a person to approve it.') : 'No alert. Nothing has been ordered yet.'}</div>`}
    </div>
    <div class="row" style="margin-top:10px;gap:6px">${sent ? pill(`Sent ${when} to zone PH-1`, 'red') : pill('Not sent', '')}<span class="sp"></span>${lim(a.en)}</div>
    <table class="tb" style="margin-top:8px"><tr><td>Who gets it</td><td class="t2">Every phone in zone PH-1, about ${a.people.toLocaleString()} people</td></tr><tr><td>Languages</td><td class="t2">English and Spanish, as the rules require</td></tr><tr><td>Also sent by</td><td class="t2">Text, reverse 911 call, door-to-door by Sheriff units</td></tr></table>
    <div class="sec">The page residents open</div>
    <div class="row" style="gap:12px;align-items:center"><div class="qrbox">${QR.svg}</div><div><p class="t2">Scan with your phone, or <a href="${esc(residentUrl())}" target="_blank" rel="noopener">open it here</a>. It shows the zone, the way out and the shelters.</p><button class="btn sm" data-dl="cap" style="margin-top:8px">Download as CAP alert (XML)</button></div></div>
    ${tech('About the format', `<p>Wireless Emergency Alerts allow up to 360 characters and Spanish versions. Alerts reach phones through FEMA's IPAWS, which takes messages in the Common Alerting Protocol (CAP 1.2). The download is a valid CAP message for this order. Nothing is ever sent from this demo.</p>`)}`;
  },
  mount(el) {
    el.innerHTML = '<div data-live></div>';
    el.addEventListener('click', e => { if (e.target.closest('[data-dl="cap"]')) download('sentinel-alert-PH-1.cap.xml', capXml(), 'application/xml'); });
  },
  update() {
    const u = residentUrl();
    if (QR.url !== u && !QR.busy) { QR.busy = true; qrSvg(u).then(svg => Object.assign(QR, { url: u, svg, busy: false })); }
  },
};

// ================= a crew's phone =================
export const crewPanel = {
  title: 'Crew phone', sub: 'What the crew sees on their tablet',
  plain: 'The same system runs on each crew\'s phone or tablet: their job, the safest road, how their radio gets through, and their messages.',
  html() {
    const f = frame();
    const id = S.crew || 'E41';
    const tm = f.teams.find(x => x.id === id), T = TEAMS.find(x => x.id === id);
    const c = tm.comms;
    let eta = '';
    if (tm.route && tm.mode === 'moving') {
      const left = Math.max(0, polyLength(tm.route) - tm.s);
      eta = `${Math.max(1, Math.round(realMin(left / T.speed)))} min`;
    }
    const roads = tm.route ? [...new Set(tm.route.map(p => { let best = null, bd = 0.25; for (const r of ROADS) for (const q of r.pts) { const d = dist(p, q); if (d < bd) { bd = d; best = r.name; } } return best; }).filter(Boolean))] : [];
    const msgs = SIM.msgs.filter(m => m.t <= S.t && m.from === id).slice(-4).reverse();
    const blocked = tm.mode === 'blocked';
    return `<div class="seg" style="margin-bottom:10px">${TEAMS.map(x => `<button data-crew="${x.id}" class="${x.id === id ? 'on' : ''}">${x.id}</button>`).join('')}</div>
    <div class="phone crew"><div class="ph-notch"></div><div class="ph-time">${clock(S.t, false)}<span class="sp"></span>${c ? esc(c.via === 'cell' ? 'LTE' : c.via === 'mesh' ? 'Relay' : 'SAT') : ''}</div>
      <div class="cr-h"><b>${esc(T.name)}</b><span>${esc(T.who)}</span></div>
      ${blocked ? '<div class="cr-alert">Fire across the road ahead. Stop. Waiting for a safe route.</div>' : ''}
      <div class="cr-card"><span class="t3">Job</span><p>${esc(tm.task)}</p>${eta ? `<p class="t2">Arrive in about <b>${eta}</b></p>` : ''}</div>
      ${roads.length ? `<div class="cr-card"><span class="t3">Route</span><p>${roads.map(esc).join(' → ')}</p>${tm.task.includes('Rerouted') ? '<p class="cr-ok">Safer route sent by ops. Avoids the fire.</p>' : ''}</div>` : ''}
      <div class="cr-card"><span class="t3">Radio</span><p>${c ? esc(c.label) : '—'}${c && c.ids && c.via === 'mesh' ? `<br><span class="t3">${c.ids.map(x => x === 'ME' ? id : x).join(' → ')}</span>` : ''}</p></div>
      <div class="cr-card"><span class="t3">Messages</span>${msgs.length ? msgs.map(m => `<p class="cr-msg"><time>${clock(m.t, false)}</time> ${esc(m.text)}</p>`).join('') : '<p class="t3">None yet.</p>'}</div>
    </div>`;
  },
  mount(el) {
    el.innerHTML = '<div data-live></div>';
    el.addEventListener('click', e => { const b = e.target.closest('[data-crew]'); if (b) { S.crew = b.dataset.crew; el.querySelector('[data-live]').innerHTML = crewPanel.html(); } });
  },
};

// ================= trails =================
export function drawTrails(M) {
  if (!S.layers.trails) return;
  const F = SIM.frames, n = Math.min(F.length - 1, Math.floor(S.t / 0.25));
  const step = 4, sig = 'n' + Math.floor(n / step);
  const path = get => { const pts = []; for (let i = 0; i <= n; i += step) { const p = get(F[i]); if (p) pts.push(p); } return pts; };
  for (let k = 0; k < DRONES.length; k++) {
    const pts = path(fr => fr.drones[k].alt > 0 ? fr.drones[k].p : null);
    if (pts.length > 1) M.dline('trail-d' + k, M.drape(pts, 90, 0.1), 0x7cc4ff, 0.55, false, sig);
  }
  TEAMS.forEach((T, k) => {
    const pts = path(fr => fr.teams[k].mode !== 'idle' ? fr.teams[k].p : null);
    if (pts.length > 1) M.dline('trail-t' + k, M.drape(pts, 8, 0.1), 0x5fe0a0, 0.5, false, sig);
  });
  const vp = path(fr => fr.vehicle ? fr.vehicle.p : null);
  if (vp.length > 1) M.dline('trail-v', M.drape(vp, 8, 0.1), 0xffb547, 0.7, false, sig);
  const hp = path(fr => fr.hostile ? fr.hostile.p : null);
  if (hp.length > 1) M.dline('trail-h', M.drape(hp, 80, 0.1), 0xff5a4e, 0.6, true, sig);
}

// ================= response times =================
const span = (a, b) => a != null && b != null && b >= a ? fmtDur(b - a) : '—';
export const reportPanel = {
  title: 'Report and export', sub: 'How fast each step happened, and the files to share',
  plain: 'Every number here is read from the event log: when something was first seen, when a person decided, and when the response happened. The full report prints to PDF, and the map exports to the formats other tools open.',
  html() {
    const { drone: d, fire: f, person: q } = kpis();
    const row = (what, a, b, until) => `<tr><td>${what}</td><td class="mono">${a != null && b != null && b <= S.t + 1e-6 ? span(a, b) : until && a != null && a <= S.t ? '<span class="t3">running</span>' : '—'}</td></tr>`;
    return `<div class="sec">Drone case · SEN-1042</div>
    <table class="tb"><tr><th>Step</th><th>Took</th></tr>
      ${row('First seen → case opened', d.detect, d.opened)}${row('Case opened → suggestion', d.opened, d.suggested)}${row('Suggestion → a person approved', d.suggested, d.approved)}${row('Approved → our drone in the air', d.approved, d.acted)}${row('First seen → pilot located', d.detect, d.pilot)}${row('First seen → Sheriff stops the SUV', d.detect, d.done, true)}</table>
    <div class="sec">Fire case · SEN-1043</div>
    <table class="tb"><tr><th>Step</th><th>Took</th></tr>
      ${row('Fire starts → seen from space', f.start, f.detect)}${row('Seen from space → confirmed by camera', f.detect, f.confirm)}${row('Evacuation suggested → approved', f.suggested, f.approved)}${row('Seen from space → contained', f.detect, f.done, true)}</table>
    <div class="sec">Person case · SEN-1044</div>
    <table class="tb"><tr><th>Step</th><th>Took</th></tr>
      ${row('Strange behavior seen → over the fence', q.detect, q.climb)}${row('Over the fence → face check', q.climb, q.face)}${row('Over the fence → stopped by guards', q.climb, q.held)}${row('Stopped → Sheriff takes over', q.held, q.done, true)}</table>
    <p class="t3" style="margin-top:6px">Times are in the night's clock. Change a decision and they change.</p>
    <div class="sec">Files</div>
    <div class="dl"><a class="btn pri sm" href="report/" target="_blank" rel="noopener">Open the after-action report</a></div>
    <div class="dl"><button class="btn sm" data-dl="geojson">GeoJSON</button><button class="btn sm" data-dl="kml">KML</button><button class="btn sm" data-dl="cot">TAK (CoT)</button><button class="btn sm" data-dl="cap">Alert (CAP)</button></div>
    <p class="t3" style="margin-top:6px">Files hold the map as it is at ${clock(S.t, false)}: drones, crews, vehicles, the fire now and in 30 and 60 minutes, and the zones.</p>
    ${tech('About the formats', `<p><b>GeoJSON</b> (RFC 7946) and <b>KML</b> open in GIS tools such as ArcGIS, QGIS and Google Earth. <b>CoT</b> (Cursor on Target) is the XML that TAK, the field map many US agencies use, reads: hostile air is type a-h-A, friendly ground a-f-G. <b>CAP 1.2</b> is the alert format FEMA's IPAWS accepts. Coordinates are WGS 84.</p>`)}`;
  },
  mount(el) {
    el.innerHTML = '<div data-live></div>';
    el.addEventListener('pointerdown', e => { if (e.target.closest('a[href="report/"]')) saveForReport(); });
    el.addEventListener('keydown', e => { if (e.target.closest('a[href="report/"]')) saveForReport(); });
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-dl]'); if (!b) return;
      const k = b.dataset.dl, stamp = clock(S.t, false).replace(':', '');
      if (k === 'geojson') download(`sentinel-${stamp}.geojson`, JSON.stringify(geojson(), null, 1), 'application/geo+json');
      if (k === 'kml') download(`sentinel-${stamp}.kml`, kml(), 'application/vnd.google-earth.kml+xml');
      if (k === 'cot') download(`sentinel-${stamp}.cot.xml`, cot(), 'application/xml');
      if (k === 'cap') download('sentinel-alert-PH-1.cap.xml', capXml(), 'application/xml');
      audit(`Exported ${k.toUpperCase()} at ${clock(S.t, false)}`, 'export');
    });
  },
};

// Saves what the report page needs to replay the night itself.
export function saveForReport() {
  try { localStorage.setItem('sentinel-report', JSON.stringify({ actions: S.actions.map(({ by, ...a }) => ({ ...a, by: by && by.name ? by.name : by })), t: S.t })); } catch { }
}
