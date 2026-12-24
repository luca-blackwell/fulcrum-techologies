// The after-action report: replays the night from the saved action log (the
// same deterministic engine as the demo) and lays it out for print.

import { loadTerrain } from './terrain.js';
import { run, SIM, END, PROPOSALS, RULES } from './engine.js';
import { kpis, zoneStatus, fmtDur } from './opsdata.js';
import { esc, clock } from './util.js';

const $ = s => document.querySelector(s);
$('#print').addEventListener('click', () => window.print());

let saved = null;
try { saved = JSON.parse(localStorage.getItem('sentinel-report') || 'null'); } catch { }
const actions = Array.isArray(saved && saved.actions) ? saved.actions : [];
const t = saved && Number.isFinite(saved.t) && saved.t > 0 ? Math.min(END, saved.t) : END;

await loadTerrain();
run(actions);

const span = (a, b) => a != null && b != null && b >= a && b <= t + 1e-6 ? fmtDur(b - a) : '—';
const { drone: d, fire: f, person: q } = kpis();
const props = Object.entries(SIM.props).filter(([, p]) => p.at <= t);
const mine = actions.filter(a => a.type === 'decide').length;
const off = [...SIM.rulesOff];
const evs = SIM.events.filter(e => e.t <= t);
const zs = zoneStatus(t);
const ZT = { Clear: 'green', Ready: 'blue', Warning: 'amber', Order: 'red' };
const caseTag = c => c === 'SEN-1042' ? 'Drone' : c === 'SEN-1043' ? 'Fire' : c === 'SEN-1044' ? 'Person' : '';
const decision = p => p.status === 'approved' && p.dt <= t ? `<span class="tag green">Approved</span> ${esc(p.by)}${p.auto ? '' : ' (you)'} at ${clock(p.dt, false)}`
  : p.status === 'declined' ? `<span class="tag red">Declined</span>${p.by ? ' ' + esc(p.by) : ''}` : '<span class="tag">Waiting</span>';

const outcome = [
  SIM.vStopped != null && SIM.vStopped <= t ? `Sheriff stopped the SUV at ${clock(SIM.vStopped, false)}.` : SIM.vGone != null && SIM.vGone <= t ? `The SUV left the county at ${clock(SIM.vGone, false)}. Track lost.` : 'Drone case still open.',
  SIM.heldAt != null && SIM.heldAt <= t ? `Guards stopped a person at the control building at ${clock(SIM.heldAt, false)}.` : SIM.personGone != null && SIM.personGone <= t ? `The person at the plant left at ${clock(SIM.personGone, false)} before anyone came.` : '',
  SIM.contained != null && SIM.contained <= t ? `Fire contained at ${clock(SIM.contained, false)}.` : 'Fire not contained yet.',
  SIM.e41Blocked != null && SIM.e41Blocked <= t ? `Engine 41 was blocked by fire at ${clock(SIM.e41Blocked, false)}.` : '',
].filter(Boolean).join(' ');

$('#doc').innerHTML = `
<h1>After-action report</h1>
<p class="meta">Calder County operations · night of December 19 · 01:52 to ${clock(t, false)} · cases SEN-1042, SEN-1043 and SEN-1044</p>
<span class="stamp">Demo · made-up county and data</span>
<div class="cards">
  <div><b>${span(d.detect, d.done)}</b><span>Drone first seen → SUV stopped</span></div>
  <div><b>${span(f.detect, f.done)}</b><span>Fire seen from space → contained</span></div>
  <div><b>${props.filter(([, p]) => p.status === 'approved' && p.dt <= t).length} of ${props.length}</b><span>suggestions approved by a person</span></div>
  <div><b>${zs.filter(z => z.st === 'Order').reduce((a, z) => a + z.people, 0).toLocaleString()}</b><span>people in Order zones at ${clock(t, false)}</span></div>
</div>
<h2>What happened</h2>
<p>${esc(outcome)}</p>
<p class="t2" style="margin-top:6px">${mine ? `${mine} decision${mine > 1 ? 's were' : ' was'} made by hand in the demo.` : 'Every suggestion was approved by the watch officer, Maya Ortega.'} ${off.length ? `Rules switched off: ${off.join(', ')}.` : 'All rules were on.'}</p>
<h2>Response times</h2>
<table>
<tr><th>Drone case · SEN-1042</th><th>Took</th></tr>
<tr><td>First seen → case opened</td><td class="mono">${span(d.detect, d.opened)}</td></tr>
<tr><td>Case opened → system suggests</td><td class="mono">${span(d.opened, d.suggested)}</td></tr>
<tr><td>Suggestion → a person approves</td><td class="mono">${span(d.suggested, d.approved)}</td></tr>
<tr><td>Approved → our drone in the air</td><td class="mono">${span(d.approved, d.acted)}</td></tr>
<tr><td>First seen → pilot located</td><td class="mono">${span(d.detect, d.pilot)}</td></tr>
<tr><td>First seen → Sheriff stops the SUV</td><td class="mono">${span(d.detect, d.done)}</td></tr>
<tr><th>Fire case · SEN-1043</th><th></th></tr>
<tr><td>Fire starts → seen from space</td><td class="mono">${span(f.start, f.detect)}</td></tr>
<tr><td>Seen from space → confirmed by camera</td><td class="mono">${span(f.detect, f.confirm)}</td></tr>
<tr><td>Evacuation suggested → approved</td><td class="mono">${span(f.suggested, f.approved)}</td></tr>
<tr><td>Seen from space → contained</td><td class="mono">${span(f.detect, f.done)}</td></tr>
<tr><th>Person case · SEN-1044</th><th></th></tr>
<tr><td>Strange behavior seen → over the fence</td><td class="mono">${span(q.detect, q.climb)}</td></tr>
<tr><td>Over the fence → face check</td><td class="mono">${span(q.climb, q.face)}</td></tr>
<tr><td>Over the fence → stopped by guards</td><td class="mono">${span(q.climb, q.held)}</td></tr>
<tr><td>Stopped → Sheriff takes over</td><td class="mono">${span(q.held, q.done)}</td></tr>
</table>
<h2>Decisions</h2>
<table><tr><th>Time</th><th>Suggestion</th><th>Rule</th><th>Decision</th></tr>
${props.map(([id, p]) => `<tr><td class="time">${clock(p.at, false)}</td><td>${esc(PROPOSALS[id].title)}</td><td class="mono">${(RULES.find(r => r.props.includes(id)) || {}).id || ''}</td><td>${decision(p)}</td></tr>`).join('')}
${Object.entries(SIM.skipped).filter(([, at]) => at <= t).map(([id, at]) => `<tr><td class="time">${clock(at, false)}</td><td>${esc(PROPOSALS[id].title)}</td><td class="mono">${(RULES.find(r => r.props.includes(id)) || {}).id}</td><td><span class="tag amber">Not suggested</span> rule off</td></tr>`).join('')}
</table>
<h2>Evacuation zones at ${clock(t, false)}</h2>
<table><tr><th>Zone</th><th>People</th><th>Homes</th><th>Status</th></tr>
${zs.map(z => `<tr><td><b>${z.id}</b> ${esc(z.name)}</td><td class="mono">${z.people.toLocaleString()}</td><td class="mono">${z.homes.toLocaleString()}</td><td><span class="tag ${ZT[z.st]}">${z.st}</span>${z.sent ? ' order sent' : ''}</td></tr>`).join('')}
</table>
<h2>Timeline</h2>
<table><tr><th>Time</th><th>Case</th><th>What happened</th></tr>
${evs.map(e => `<tr class="sev-${e.sev}"><td class="time">${clock(e.t)}</td><td>${caseTag(e.case) ? `<span class="tag">${caseTag(e.case)}</span>` : ''}</td><td>${esc(e.text)}</td></tr>`).join('')}
</table>
<h2>Evidence</h2>
<table><tr><th>Time</th><th>Case</th><th>Item</th></tr>
${SIM.evidence.filter(e => e.t <= t).map(e => `<tr><td class="time">${clock(e.t, false)}</td><td class="mono">${esc(e.case || '')}</td><td>${esc(e.title)}</td></tr>`).join('') || '<tr><td colspan="3" class="t3">None yet.</td></tr>'}
</table>
<p class="foot">Made by replaying the night from ${actions.length ? `your ${actions.length} action${actions.length > 1 ? 's' : ''} in the demo` : 'the default story, with no changes'} (${Math.round(SIM.ms)} ms). Every number above is read from the same event log the control room uses.</p>`;
document.title = `After-action report · ${clock(t, false)} · Sentinel demo`;
