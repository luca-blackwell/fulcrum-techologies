// The AI analyst. In this demo it runs in your browser: it reads the question,
// picks the right read-only tools (event search, fire ETA, grid state,
// coverage, comms), runs them on the live data and writes the answer with
// links to the evidence. It can suggest actions but never take them: every
// suggestion goes to a person. In production the same tools sit behind a
// language model with exactly the same limits.

import { S, frame, fm, SIM, can, act, audit, toast, go, computeCoverage, setLayer, writeOverlay, gridState } from './main.js';
import { PLACES, DEVICES, GRID, SUSPECT_PLATE, TEAMS } from './world.js';
import { arrivalNear, arrivalAlong, arrivalMap, burnStats, NONE, WIND, IGNITION } from './fire.js';
import { esc, clock, dist, fmtMin, compass, minutes, $ } from './util.js';

const PLACE_WORDS = [
  [/substation|ridge sub/i, 'Ridge Substation', [1.6, -1.2], 2.2],
  [/plant|fence|energy center/i, 'the power plant', [-4.43, -1.61], 1.8],
  [/gate/i, 'Gate 2', [-3.95, -1.62], 1.2],
  [/pine hollow|pine/i, 'Pine Hollow', [2.0, -2.8], 2.2],
  [/port|harbou?r/i, 'the port', [-8.6, 3.4], 2],
  [/hospital|valley/i, 'Valley East', [5.6, 0.8], 2],
  [/ridge|hills?/i, 'the ridge', [3.6, -2.6], 2.8],
  [/tower|twr/i, 'TWR-3', [3.9, -1.9], 1.5],
  [/calder|town/i, 'Calder', [-4.6, 1.3], 2],
];
function where(e) {
  if (e.at) return e.at;
  const fr = SIM.frames[Math.min(SIM.frames.length - 1, Math.round(e.t / 0.25))];
  if (e.track) { const tr = fr.tracks.find(x => x.id === e.track); if (tr) return tr.p; }
  if (e.team) return fr.teams.find(x => x.id === e.team).p;
  if (e.drone) return fr.drones.find(x => x.id === e.drone).p;
  if (e.cam || e.device) { const d = DEVICES.find(x => x.id === (e.cam || e.device)); if (d) return d.p; }
  if (e.grid) return [1.3, -0.6];
  if (e.case === 'SEN-1042') return [-4.2, -1.8];
  if (e.case === 'SEN-1043') return IGNITION;
  return null;
}
const chip = (go, label) => `<span class="chip" data-go="${go}">${esc(label)}</span>`;
const evChip = e => chip(`t:${e.t}`, clock(e.t, false));

function windowMin(q) {
  const m = q.match(/last\s+(\d+)\s*(min|minute|minutes|hour|hours|h)\b/i);
  if (m) return +m[1] * (/h/i.test(m[2]) ? 60 : 1);
  if (/last hour|past hour/i.test(q)) return 60;
  if (/last half hour/i.test(q)) return 30;
  return 60;
}

const TOOLS = [];
function tool(sig, result) { TOOLS.push(`${sig}\n  → ${result}`); }

function changed(q) {
  const P = PLACE_WORDS.find(([re]) => re.test(q)) || PLACE_WORDS[0];
  const win = windowMin(q), since = S.t - win * 60 / 15;
  const evs = SIM.events.filter(e => e.t <= S.t && e.t >= since).filter(e => { const p = where(e); return p && dist(p, P[2]) <= P[3]; });
  tool(`events.search(near: "${P[1]}", radius_km: ${P[3]}, since: "-${win} min")`, `${evs.length} events`);
  const lines = evs.slice(-7).map(e => `<li>${evChip(e)} ${esc(e.text)}</li>`);
  const facts = [];
  if (fm(S.t) >= 0 && S.t >= 80) {
    const a = arrivalNear(SIM.arr, P[2][0], P[2][1], 0.4);
    tool(`fire.eta(target: "${P[1]}", wind: "WX-2 live")`, a === NONE ? 'not reached' : fmtMin(a - frame().fm));
    if (a !== NONE) facts.push(a <= frame().fm ? `Fire has reached ${P[1]}.` : `At the current wind, fire reaches ${P[1]} in about <b>${fmtMin(a - frame().fm)}</b>${SIM.contained && S.t >= SIM.contained ? ', but it is contained now' : ''}.`);
  }
  if (/substation|hospital|valley/i.test(P[1])) {
    const gs = gridState(S.t);
    tool('grid.state(node: "ssr")', gs.ssrFed ? (gs.ts4 ? 'fed by L1 + TS-4' : 'fed by L1 only') : 'dark');
    facts.push(`Ridge Substation is ${gs.ssrFed ? 'powered' : '<b>dark</b>'}${gs.ts4 ? ', fed from both sides since TS-4 closed' : gs.lines.L1 ? ', on Line 1 only' : ''}.`);
  }
  if (!evs.length && !facts.length) return `Nothing changed near ${P[1]} in the last ${win} minutes.`;
  return `${evs.length ? `<b>${evs.length} thing${evs.length > 1 ? 's' : ''} changed near ${P[1]}</b> in the last ${win} minutes${evs.length > 7 ? ' (latest 7)' : ''}:<ul>${lines.join('')}</ul>` : `No events near ${P[1]} in the last ${win} minutes.`}${facts.length ? `<p style="margin-top:6px">${facts.join(' ')}</p>` : ''}`;
}

function pilotQ() {
  const f = frame();
  const e = SIM.events.find(x => x.kind === 'pilot');
  tool('fusion.track("TRK-0107").history()', 'approach from WNW over water, 90 m');
  const pf = frame().pilot || SIM.frames.map(x => x.pilot).filter(Boolean).pop();
  tool('rf.tdoa(["RF-1","RF-2","RF-3"]).solve(method: "gauss-newton")', e && e.t <= S.t && pf ? `fix ± ${Math.round(pf.err * 1000)} m, ${pf.n} bursts` : 'no fix yet');
  if (!e || e.t > S.t) return 'No pilot location yet. I need three radio receivers hearing the remote control at the same time, so I can compare when the signal reached each one.';
  return `The drones <b>came in from the sea</b>, but the <b>remote control was on land the whole time</b>. RF-1, RF-2 and RF-3 each stamped when its radio bursts arrived; the gaps are a few millionths of a second, and they pin the pilot to the Coast Highway shoulder, ${chip('at:-3.73,-2.3', '700 m south of Gate 2')}, give or take ${pf ? Math.round(pf.err * 1000) : 20} m. That is where SUV ${SUSPECT_PLATE} is ${S.t < 58 ? 'parked' : 'was parked'}. Flying in from the water makes it look like a boat. The radio timing says otherwise.<p style="margin-top:6px">Two of the three drones were <b>decoys</b>: they crossed paths with the real one, then flew back out to sea.</p>`;
}

function vehicleQ() {
  tool(`entities.get(plate: "${SUSPECT_PLATE}")`, '3 sightings, 2 links');
  tool('history.search(signature: "7F:2C:91", days: 30)', '1 match · Dec 18');
  const seen = SIM.events.find(e => e.kind === 'plate');
  if (!seen || seen.t > S.t) return `I have no record of ${SUSPECT_PLATE} tonight yet.`;
  const linked = SIM.linkedAt && S.t >= SIM.linkedAt;
  return `<b>${SUSPECT_PLATE}</b>, gray SUV. ${evChip(seen)} C-7 read it pulling onto the shoulder south of Gate 2. Not on the visitor list.${linked ? `<ul><li>The drone pilot's RF fix is within 70 m of it.</li><li>On <b>Dec 18 at 02:31</b>, C-9 read the same plate going north, and 9 minutes later RF-2 heard the <b>same controller serial</b> near the port for 6 minutes.</li><li>${SIM.vStopped && S.t >= SIM.vStopped ? `${evChip({ t: SIM.vStopped })} Sheriff unit 12 stopped it. Drone and controller in the back seat.` : S.t >= 58 ? 'It is moving. D-2 is following.' : 'Still parked.'}</li></ul>` : ''}<p style="margin-top:6px">${chip('vehicle:x', 'Show on map')} ${chip('panel:entities', 'Link chart')}</p><p class="t3" style="margin-top:6px">I don't identify the driver. Faces are only matched against the consented staff list.</p>`;
}

function fireQ(q) {
  if (fm(S.t) < 0 || S.t < 80) return 'No fire has been detected yet. When one is, I can give an ETA for any place on the map.';
  const P = PLACE_WORDS.find(([re]) => re.test(q));
  const m = frame().fm;
  const rows = (P ? [P] : PLACE_WORDS.filter(p => ['Pine Hollow', 'Ridge Substation', 'TWR-3', 'Valley East'].includes(p[1]))).map(p => {
    const a = arrivalNear(SIM.arr, p[2][0], p[2][1], 0.4);
    tool(`fire.eta(target: "${p[1]}")`, a === NONE ? 'never' : fmtMin(a - m));
    return `<li><b>${p[1]}</b>: ${a === NONE ? 'not reached at this wind' : a <= m ? 'already reached' : 'about ' + fmtMin(a - m)}</li>`;
  });
  const st = burnStats(SIM.arr, m);
  return `The fire is ${st.km2.toFixed(2)} km² and ${SIM.contained && S.t >= SIM.contained ? '<b>contained</b>' : `spreading ${compass(WIND.from + 180)} with a ${WIND.mph} mph wind from the ${compass(WIND.from)}`}.<ul>${rows.join('')}</ul><p class="t3" style="margin-top:6px">From the spread model on real terrain: slope, fuel and live wind from WX-2. ${chip('fire:x', 'Show fire')} ${chip('panel:fire', 'Try another wind')}</p>`;
}

async function coverageQ() {
  setLayer('coverage', true);
  await computeCoverage();
  const a = S.cov.areas.find(x => x.name === 'Plant');
  tool(`coverage.viewshed(cameras: ${S.cov.sensors}, target_agl_m: 2)`, `${S.cov.checks.toLocaleString()} line-of-sight checks in ${S.cov.ms.toFixed(0)} ms`);
  tool('coverage.gaps(area: "plant", radius_km: 1.25)', `${Math.round((1 - a.pct) * 100)}% unseen`);
  const sugg = a.patrol ? { kind: 'patrol', p: a.patrol, text: `Send D-1 to watch the largest blind spot until a camera covers it` } : null;
  if (!a.patrol) return `Every cell within 1.25 km of the plant is seen by at least one camera.`;
  const dir = compass(Math.atan2(a.patrol[0] + 4.43, a.patrol[1] + 1.61) * 180 / Math.PI);
  const far = dist(a.patrol, [-4.43, -1.61]);
  return { html: `Within 1.25 km of the plant, cameras see <b>${Math.round(a.pct * 100)}%</b> of the ground. The largest blind spot is ${far.toFixed(1)} km to the <b>${dir}</b> (${a.biggest.toFixed(2)} km²), where no camera has a line of sight over the terrain. Radar still covers the air there, but nothing can confirm what it is. Blue on the map is seen, red hatching is blind. ${chip(`at:${a.patrol.join(',')}`, 'Largest gap')}`, sugg };
}

function teamsQ(q) {
  const f = frame();
  const T = TEAMS.find(t => new RegExp(t.id.replace(/(\d+)/, ' ?$1') + '|' + t.name, 'i').test(q));
  const list = T ? [f.teams.find(x => x.id === T.id)] : f.teams.filter(x => x.mode !== 'idle');
  tool('teams.list(active: true)', `${list.length} units`);
  tool('radio.paths()', list.map(x => `${x.id}: ${x.comms ? x.comms.via : '—'}`).join(', '));
  if (!list.length) return 'All units are at their stations.';
  return `<ul>${list.map(x => `<li>${chip('team:' + x.id, x.id)} ${esc(x.task)}. Radio: <b>${x.comms ? esc(x.comms.label) : '—'}</b>${x.comms && x.comms.ids ? ' (' + x.comms.ids.slice(1).join(' → ') + ')' : ''}.</li>`).join('')}</ul>${S.t >= 110 ? '<p class="t3" style="margin-top:6px">TWR-3 is down, so crews near the ridge use mesh radio, and satellite when no relay can see them.</p>' : ''}`;
}

function gridQ() {
  const gs = gridState(S.t);
  tool('grid.state()', `${gs.out} customers out · hospital on ${gs.hospital.toLowerCase()}`);
  const l1 = arrivalAlong(SIM.arr, GRID.lines[0].pts, 0.2).min, m = frame().fm;
  return `${gs.out ? `<b>${gs.out.toLocaleString()} customers</b> are without power.` : 'Everyone has power.'} Calder Valley Hospital is on <b>${gs.hospital.toLowerCase()}</b>. ${gs.ts4 ? 'TS-4 is closed, so Ridge Substation is fed from both Line 1 and the north tie line.' : 'Ridge Substation depends on Line 1 alone.'}${m >= 0 ? ` The fire would reach Line 1 in about ${fmtMin(Math.max(0, l1 - m))}.` : ''} ${chip('panel:grid', 'Grid twin')}`;
}

function whatifQ(q) {
  const dirs = { north: 0, 'north-east': 45, northeast: 45, east: 90, 'south-east': 135, southeast: 135, south: 180, 'south-west': 225, southwest: 225, west: 270, 'north-west': 315, northwest: 315 };
  const k = Object.keys(dirs).sort((a, b) => b.length - a.length).find(d => q.toLowerCase().includes(d));
  const mph = +(q.match(/(\d+)\s*mph/i) || [])[1] || WIND.mph;
  const wind = { from: k ? dirs[k] : 45, mph };
  const r = arrivalMap(wind);
  S.whatif = { wind, arr: r.arr, ms: r.ms };
  writeOverlay();
  tool(`fire.model(wind_from: ${wind.from}, mph: ${mph})`, `${r.ms.toFixed(1)} ms · 65,536 cells`);
  const P = [['Pine Hollow', [2.3, -2.9]], ['Ridge Substation', [1.6, -1.2]], ['Valley East', [5.6, 0.8]], ['Station 41', [5.4, 2.0]]];
  const rows = P.map(([n, p]) => { const a = arrivalNear(SIM.arr, p[0], p[1], 0.4), b = arrivalNear(r.arr, p[0], p[1], 0.4); return `<li><b>${n}</b>: ${a === NONE ? 'never' : fmtMin(a)} now → <b style="color:${b < a ? 'var(--red)' : 'var(--green)'}">${b === NONE ? 'never' : fmtMin(b)}</b></li>`; });
  audit(`Analyst ran a what-if: wind from ${compass(wind.from)} at ${mph} mph`, 'model');
  return `If the wind came from the <b>${compass(wind.from)} at ${mph} mph</b>, times from ignition would be:<ul>${rows.join('')}</ul><p class="t3" style="margin-top:6px">Dashed blue lines on the map. ${chip('fire:x', 'Show')} ${chip('panel:fire', 'Adjust')}</p>`;
}

function brief() {
  const f = frame(), gs = gridState(S.t);
  const open = ['SEN-1042', 'SEN-1043'].map(id => [id, SIM.caseState(id, S.t)]).filter(c => c[1]);
  tool('cases.list()', `${open.length} cases`);
  tool('events.search(severity: ["crit","warn"], since: "-60 min")', `${SIM.events.filter(e => e.t <= S.t && e.t > S.t - 240 && (e.sev === 'crit' || e.sev === 'warn')).length} events`);
  const pend = Object.values(SIM.props).filter(p => p.at <= S.t && (p.status === 'pending' || p.dt > S.t));
  return `<b>Shift brief, ${clock(S.t, false)}</b><ul>${open.length ? open.map(([id, st]) => `<li>${chip('case:' + id, id)} ${id === 'SEN-1042' ? 'Drone over the plant' : 'Ridge fire'}: <b>${st}</b>.</li>`).join('') : '<li>No open cases.</li>'}
  <li>${f.tracks.filter(t => t.domain === 'air').length ? `<b>${f.tracks.filter(t => t.domain === 'air').length} unknown drone${f.tracks.filter(t => t.domain === 'air').length > 1 ? 's' : ''} in the air.</b>` : 'No drones in the air.'} ${f.tracks.filter(t => t.domain === 'surface').length} boats on their transponders.</li>
  ${S.ens && f.fm >= 0 ? `<li>Fire forecast run ${S.ens.n} times: fire reaches the first homes within the hour in <b>${S.ens.mins.filter(v => v <= f.fm + 60).length} of ${S.ens.n}</b> runs.</li>` : ''}
  ${f.fm > 0 ? `<li>Fire ${burnStats(SIM.arr, f.fm).km2.toFixed(2)} km², ${SIM.contained && S.t >= SIM.contained ? 'contained' : 'spreading ' + compass(WIND.from + 180)}.</li>` : ''}
  <li>${gs.out ? gs.out.toLocaleString() + ' customers without power.' : 'No outages.'}${S.t >= 110 ? ' TWR-3 down; ridge crews on mesh.' : ''}</li>
  ${pend.length ? `<li><b>${pend.length} suggestion${pend.length > 1 ? 's' : ''} waiting</b> for the watch officer.</li>` : ''}</ul>`;
}

const INTENTS = [
  [/what if|wind (shift|change|came|from)|if the wind/i, whatifQ],
  [/brief|summar|sitrep|overview|status|catch me up/i, brief],
  [/blind|coverage|gap|can'?t see|cannot see|see the plant/i, coverageQ],
  [/when|how long|eta|reach|spread|fire/i, fireQ],
  [/power|grid|outage|hospital|electric/i, gridQ],
  [/8kdv|suv|vehicle|plate|car\b|link/i, vehicleQ],
  [/where.*(come|from)|pilot|who.*fly|controller/i, pilotQ],
  [/engine|crew|team|radio|comms|bravo|sheriff|e41|e17|mesh/i, teamsQ],
  [/changed|happen|new|near|around|last/i, changed],
];

export async function ask(q) {
  TOOLS.length = 0;
  const log = $('#alog');
  log.insertAdjacentHTML('beforeend', `<div class="q">${esc(q)}</div><div class="a typing" id="typ"><i></i><i></i><i></i></div>`);
  log.scrollTop = log.scrollHeight;
  audit(`Asked the analyst: "${q}"`, 'analyst');
  const fn = (INTENTS.find(([re]) => re.test(q)) || [null, null])[1];
  let out;
  await new Promise(r => setTimeout(r, 450));
  if (!fn) out = `I can answer questions about what's on the map: what changed near a place, where the drone came from, the SUV, fire ETAs, blind spots, crews and radio, and the grid. Try one of the suggestions below.`;
  else out = await fn(q);
  const html = typeof out === 'string' ? out : out.html;
  const sugg = typeof out === 'object' && out.sugg;
  $('#typ').remove();
  const id = 'sg' + Date.now();
  log.insertAdjacentHTML('beforeend', `<div class="a">${html}
    ${sugg ? `<div class="sugg" id="${id}"><div class="row"><span style="color:var(--violet)">Suggestion</span></div><p style="margin:4px 0 8px">${esc(sugg.text)}</p>${can('approve') ? `<button class="btn pri sm" data-sugg="${sugg.p.join(',')}">Approve</button>` : '<span class="t3">Needs the watch officer</span>'}</div>` : ''}
    ${TOOLS.length ? `<details class="how"><summary>How I got this · ${TOOLS.length} read-only tool call${TOOLS.length > 1 ? 's' : ''}</summary><code>${esc(TOOLS.join('\n'))}</code></details>` : ''}</div>`);
  log.scrollTop = log.scrollHeight;
  renderSugg();
}

function renderSugg() {
  const t = S.t;
  const s = t < 26 ? ['Brief me', 'What changed near the plant in the last hour?', 'Where are our blind spots at the plant?']
    : t < 80 ? ['Where did the drone come from?', `Tell me about ${SUSPECT_PLATE}`, 'What changed near Gate 2 in the last 30 minutes?']
    : t < 170 ? ['What changed near the substation in the last hour?', 'When will the fire reach Pine Hollow?', 'What if the wind shifts to the north-east at 25 mph?', 'Where is Engine 41 and how is it talking to us?']
    : ['Brief me', 'Is the hospital on grid power?', 'What changed near Pine Hollow in the last hour?'];
  $('#asugg').innerHTML = s.map(x => `<button>${esc(x)}</button>`).join('');
}

export function openAnalyst() {
  const a = $('#analyst');
  a.hidden = false;
  renderSugg();
  if (!$('#alog').children.length) $('#alog').innerHTML = `<div class="a">I watch everything Sentinel sees. Ask in plain English and I'll answer with links to the evidence. I can suggest actions, but a person approves every one.</div>`;
  setTimeout(() => $('#aq').focus(), 50);
}

export function initAnalyst() {
  $('#ax').onclick = () => { $('#analyst').hidden = true; };
  $('#aform').onsubmit = e => { e.preventDefault(); const q = $('#aq').value.trim(); if (!q) return; $('#aq').value = ''; ask(q); };
  $('#asugg').onclick = e => { const b = e.target.closest('button'); if (b) ask(b.textContent); };
  $('#alog').addEventListener('click', e => {
    const b = e.target.closest('[data-sugg]');
    if (!b) return;
    const p = b.dataset.sugg.split(',').map(Number);
    act({ type: 'drone.goto', drone: 'D-1', p });
    audit(`Approved analyst suggestion: D-1 to patrol blind spot at ${p.map(v => v.toFixed(2)).join(', ')}`, 'decision');
    b.closest('.sugg').innerHTML = `<span style="color:var(--green)">Approved by ${esc(S.role === 'officer' ? 'Maya Ortega' : '')}. D-1 is on its way.</span>`;
    toast('D-1 launched to patrol the blind spot', 'ok');
    go('drone', 'D-1');
  });
}
