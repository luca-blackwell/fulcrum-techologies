// Scenario engine. Ground truth (what really happens) is scripted; everything
// the system knows is derived from it through sensors, fusion and models, and
// everything our side does comes from approved actions. Changing an action
// re-runs the whole night in a few milliseconds, so the timeline can be
// scrubbed and every decision has real consequences downstream.

import { Fusion } from './fusion.js';
import { firstHeatPass } from './sat.js';
import { evacRun } from './evac.js';
import { arrivals, solve as tdoaSolve, hyperbola } from './tdoa.js';
import { DEVICES, DRONES, TEAMS, FENCE, place, SUSPECT_PLATE, GRID } from './world.js';
import { hAt, los, isWater } from './terrain.js';
import { route, commsPath, snap } from './net.js';
import { arrivalMap, arrivalAt, arrivalAlong, arrivalNear, perimeter, IGNITE_T, IGNITION, WIND, NONE } from './fire.js';
import { personAt, behavior, ALARM, CLIMB, INSIDE, PHOTO } from './intruder.js';
import { CHECKS } from './faces.js';
import { dist, hash, noise, bearing, polyLength, alongPoly, SCALE, minutes, compass, fmtMin } from './util.js';

export const END = 240, DT = 0.25;
const VEH = [-3.73, -2.3];
const PINE = place('pine').p, SSR = [1.6, -1.2], GATE2 = [-3.95, -1.62];
export const TWR3_DOWN = 110;
// The fire is only seen when a heat-sensing satellite is actually overhead.
export const SATPASS = firstHeatPass(IGNITE_T);

// ---------- ground truth ----------
const HOSTILE = (() => {
  const a = [-8.7, -0.4], b = [-4.62, -1.5], c = [-4.45, -1.6];
  const v = 0.225, t0 = 8, t1 = t0 + dist(a, b) / v, tl0 = t1 + 1, tl1 = 42, r = 0.24;
  return t => {
    if (t < t0 || t > 48.5) return null;
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], alt: 90 }; }
    if (t <= tl0) { const k = (t - t1); return { p: [b[0] + (c[0] - r - b[0]) * k, b[1] + (c[1] - b[1]) * k], alt: 90 }; }
    if (t <= tl1) { const w = (t - tl0) * 0.95 + Math.PI; return { p: [c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r], alt: 75 }; }
    const w = (tl1 - tl0) * 0.95 + Math.PI, s = [c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r];
    const k = Math.min(1, (t - tl1) / 4.5);
    return { p: [s[0] + (VEH[0] - s[0]) * k, s[1] + (VEH[1] - s[1]) * k], alt: Math.max(0, 75 * (1 - Math.max(0, (t - 46) / 2.5))) };
  };
})();
// Two decoys launched with it. They cross its path (to confuse a tracker),
// circle the port side and the north fence, then fly back out to sea.
const path = wps => t => {
  if (t < wps[0][0] || t > wps[wps.length - 1][0]) return null;
  let k = 0; while (k < wps.length - 2 && t > wps[k + 1][0]) k++;
  const [ta, xa, ya, aa] = wps[k], [tb, xb, yb, ab] = wps[k + 1], u = (t - ta) / (tb - ta);
  return { p: [xa + (xb - xa) * u, ya + (yb - ya) * u], alt: aa + (ab - aa) * u };
};
const DECOY_B = path([[9, -9.2, -2.6, 70], [18, -6.55, -0.86, 80], [24, -5.25, 0.15, 85], [30, -5.0, -0.95, 85], [36, -6.6, -0.2, 80], [47, -9.9, -0.9, 70]]);
const DECOY_C = path([[10, -8.9, 0.6, 95], [19, -6.45, -1.12, 100], [25, -5.15, -2.35, 95], [31, -5.7, -2.9, 90], [44, -9.8, -2.2, 80]]);
export const SWARM = [{ id: 'A', at: null }, { id: 'B', at: DECOY_B }, { id: 'C', at: DECOY_C }];
export const RX = DEVICES.filter(d => d.kind === 'rf');
const CTRL_ON = [8, 48.5];
const ARRIVE = [[-3.55, -4.2], 3]; // the SUV drives up from the south and parks
const DEPART = 58;
const VEH_ROUTE_N = () => route(VEH, [11.4, 6.36]).pts; // north on the Coast Highway, then east on Ridge Road
const BOATS = [
  { id: 'V1', name: 'Marisol', cls: 'Fishing vessel', p0: [-8.95, 3.2], v: [-0.028, -0.004] },
  { id: 'V2', name: 'Pacific Dawn', cls: 'Cargo ship, anchored', p0: [-10.6, 1.4], v: [0.0004, 0.0002] },
];
export const boatAt = (b, t) => [b.p0[0] + b.v[0] * t, b.p0[1] + b.v[1] * t];

export function inside(p, poly = FENCE) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ---------- proposals (the AI suggests, a human approves) ----------
export const PROPOSALS = {
  P1: { case: 'SEN-1042', title: 'Launch drone D-2 to follow the intruding drone', why: 'Radar, RF and camera agree it is a quadcopter inside the fence. Our own drone can follow it and see where it lands without going near it.', icon: 'drone' },
  P2: { case: 'SEN-1042', title: 'Send guard team Bravo to hold Gate 2', why: 'The controller signal comes from the road 700 m south of Gate 2. Guards secure the gate and observe from inside the fence.', icon: 'team' },
  P3: { case: 'SEN-1042', title: `Share plate ${SUSPECT_PLATE} and live position with the Sheriff`, why: 'The pilot location matches an SUV that parked just before the drone appeared, and it is not on the visitor list. The same controller was heard near the port 3 nights ago.', icon: 'share' },
  P4: { case: 'SEN-1043', title: 'Launch drone D-3 to map the fire edge', why: 'The satellite pixel is 375 m wide. A drone gives the real fire edge so the spread model starts from the truth.', icon: 'drone' },
  P5: { case: 'SEN-1043', title: 'Close tie switch TS-4 so Valley East keeps power', why: 'If the utility cuts Line 1 ahead of the fire, Ridge Substation goes dark with 4,380 customers and Calder Valley Hospital. Closing TS-4 feeds it from the north.', icon: 'grid' },
  P6: { case: 'SEN-1043', title: 'Reroute Engine 41 by Skyline Road', why: 'Pine Hollow Road will be cut by the fire minutes after Engine 41 would pass. Skyline stays clear for more than an hour.', icon: 'route' },
  P7: { case: 'SEN-1043', title: 'Evacuation order for Pine Hollow · 1,860 residents, both roads out', why: `The forecast, run 100 times, has the fire at the first homes in 28 to 77 minutes. Simulating every car, using both roads out clears everyone in ${Math.round(evacRun('split').clearMin)} minutes; one road would take ${Math.round(evacRun('west').clearMin)}.`, icon: 'evac' },
  P9: { case: 'SEN-1044', title: 'Send guard team Bravo to the control building', why: 'Someone climbed the south fence and their face matches nobody on the staff list. The system does not know who they are, only that they are not staff. Bravo is the closest team.', icon: 'team' },
  P10: { case: 'SEN-1044', title: 'Send the report to the Sheriff and ask for a deputy', why: 'The report is written from the log, and every line links to its proof. It gives no name, because the system has none. Finding out who this is is a job for the Sheriff.', icon: 'share' },
  P8: { case: 'both', title: 'Close every case and seal the evidence packs', why: 'All the incidents are over. Sealing locks every clip, track, decision and approval with a hash chain, ready for the Sheriff and the insurer.', icon: 'seal' },
};

// Rules: each suggestion comes from one named rule. A rule switched off is
// written to the action log, and the whole night is replayed without it.
export const RULES = [
  { id: 'R1', props: ['P1', 'P2'], when: 'A drone is inside the plant fence and at least 90% sure', then: 'Suggest following it with our drone, and sending guards to the nearest gate' },
  { id: 'R2', props: ['P3'], when: 'The pilot is found next to a vehicle seen by a plate camera', then: 'Suggest sharing the plate and live position with the Sheriff' },
  { id: 'R3', props: ['P4'], when: 'A camera confirms a fire', then: 'Suggest a mapping drone to find the real fire edge' },
  { id: 'R4', props: ['P5'], when: 'The forecast puts fire under a power line that feeds the hospital', then: 'Suggest the grid switch that feeds it from a second side' },
  { id: 'R5', props: ['P6'], when: "A crew's route crosses where the fire will be within 15 minutes of them", then: 'Suggest the safest other route' },
  { id: 'R6', props: ['P7'], when: 'The forecast reaches homes', then: 'Suggest an evacuation order, with the plan that clears people fastest' },
  { id: 'R8', props: ['P9'], when: 'Someone is inside the fence and their face matches nobody on the staff list', then: 'Suggest sending the closest guard team' },
  { id: 'R9', props: ['P10'], when: 'Guards have stopped someone, or an intruder has left', then: 'Suggest sending the police report to the Sheriff' },
  { id: 'R7', props: ['P8'], when: 'Every case is resolved', then: 'Suggest closing the cases and sealing the evidence' },
];
export const ruleOf = pid => RULES.find(r => r.props.includes(pid));
export const rulesOff = actions => {
  const off = new Set();
  for (const a of actions) if (a.type === 'rule') { if (a.on) off.delete(a.id); else off.add(a.id); }
  return off;
};

// ---------- the run ----------
export let SIM = null;
let ARR = null;
export function fireArr() { if (!ARR) ARR = arrivalMap(); return ARR; }

export function run(actions = [], opts = {}) {
  const t0 = performance.now();
  const { arr } = fireArr();
  const fusion = new Fusion();
  const frames = [], events = [], msgs = [], evidence = [];
  const ev = (t, sev, kind, text, ref = {}) => events.push({ t, sev, kind, text, ...ref });
  const evid = (t, kase, kind, title, src) => evidence.push({ t, case: kase, kind, title, src });

  // Proposal state
  const props = {};
  const storyAt = t => {
    let on = opts.story !== false;
    for (const a of actions) if (a.type === 'mode' && a.t <= t) on = a.story;
    return on;
  };
  const off = rulesOff(actions), skipped = {};
  const offer = (id, t) => {
    if (props[id]) return;
    const rule = ruleOf(id);
    if (rule && off.has(rule.id)) { if (!skipped[id]) { skipped[id] = t; ev(t, 'info', 'rule', `Rule ${rule.id} is off, so nothing was suggested: ${rule.then.charAt(0).toLowerCase() + rule.then.slice(1)}.`, { case: PROPOSALS[id].case === 'both' ? undefined : PROPOSALS[id].case }); } return; }
    props[id] = { id, ...PROPOSALS[id], at: t, status: 'pending' };
    const user = actions.find(a => a.type === 'decide' && a.id === id);
    if (user) Object.assign(props[id], { status: user.ok ? 'approved' : 'declined', by: user.by, dt: Math.max(t, user.t) });
    else if (storyAt(t + 4)) Object.assign(props[id], { status: 'approved', by: 'Maya Ortega', dt: t + 4, auto: true });
    ev(t, 'ai', 'proposal', `Suggested: ${PROPOSALS[id].title}`, { prop: id, case: PROPOSALS[id].case });
  };
  const approved = (id, t) => props[id] && props[id].status === 'approved' && props[id].dt <= t;

  // Friendly state
  const drones = DRONES.map(d => ({ ...d, p: d.dock.slice(), alt: 0, bat: 100, mode: 'docked', hdg: 0, task: 'On dock' }));
  const D = id => drones.find(d => d.id === id);
  const teams = TEAMS.map(tm => ({ ...tm, p: tm.home.slice(), mode: 'idle', task: 'Available', route: null, s: 0 }));
  const TM = id => teams.find(x => x.id === id);
  const down = { 'TWR-3': TWR3_DOWN };

  // Vehicle
  const vroute = VEH_ROUTE_N(), vlen = polyLength(vroute);
  let vs = 0, vStopped = null, vGone = null;

  let pilot = null, linkedAt = null, cased = {}, contained = null, fenceAt = null, landedAt = null, lostVehAt = null;
  let lastComms = {}, e41Arrive = null, e17Arrive = null, e41Blocked = null, gridSwitched = null;
  const seen = new Set();
  const once = (k, fn) => { if (!seen.has(k)) { seen.add(k); fn(); } };
  let tdoa = null, leadId = null, decoysGone = 0;
  let held = null, heldAt = null, personGone = null, policeAt = null, alarmAt = null;

  const fireMin = t => {
    if (t < IGNITE_T) return -1;
    const m = minutes(t - IGNITE_T);
    return contained != null ? Math.min(m, minutes(contained - IGNITE_T)) : m;
  };

  const setRoute = (tm, to, t, fire) => {
    const r = route(tm.p, to, fire ? { fire: { arr, nowMin: fireMin(t), speed: tm.speed, minPerSec: SCALE / 60 } } : {});
    if (!r.pts) return null;
    tm.route = r.pts; tm.s = 0; tm.rlen = polyLength(r.pts); tm.via = r.via; tm.closed = r.closed;
    return r;
  };
  const moveTeam = (tm, t) => {
    if (!tm.route || tm.mode === 'arrived' || tm.mode === 'blocked') return;
    const ns = Math.min(tm.rlen, tm.s + tm.speed * DT);
    // Stop before driving into fire or smoke.
    const ahead = alongPoly(tm.route, Math.min(tm.rlen, ns + 0.35));
    const fm = fireMin(t);
    if (fm >= 0 && arrivalNear(arr, ahead[0], ahead[1], 0.2) <= fm + 5 && arrivalNear(arr, tm.p[0], tm.p[1], 0.2) > fm + 5) {
      tm.mode = 'blocked'; tm.task = 'Stopped: smoke and fire across the road';
      return 'blocked';
    }
    tm.s = ns;
    const q = alongPoly(tm.route, tm.s);
    tm.p = [q[0], q[1]]; tm.hdg = q[2];
    if (tm.s >= tm.rlen - 1e-6) { tm.mode = 'arrived'; return 'arrived'; }
  };
  const flyTo = (d, target, alt = 120, speed = d.speed) => {
    const dx = target[0] - d.p[0], dy = target[1] - d.p[1], L = Math.hypot(dx, dy);
    const step = speed * DT;
    if (L > 1e-6) d.hdg = Math.atan2(dy, dx);
    if (L <= step) d.p = target.slice(); else d.p = [d.p[0] + dx / L * step, d.p[1] + dy / L * step];
    d.alt += Math.max(-12, Math.min(12, alt - d.alt));
    d.bat = Math.max(0, d.bat - (d.id === 'D-1' ? 0.045 : 0.03));
    return L <= step;
  };
  const orbit = (d, c, r, t) => {
    const w = t * 1.3 + hash(d.id) * 6;
    flyTo(d, [c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r]);
  };

  for (let i = 0; i <= END / DT; i++) {
    const t = +(i * DT).toFixed(2);
    const fm = fireMin(t);
    const reports = [];
    const even = i % 2 === 0;

    // ----- truth -----
    const h = HOSTILE(t);
    const swarm = [h && { id: 'A', ...h }, (() => { const q = DECOY_B(t); return q && { id: 'B', ...q }; })(), (() => { const q = DECOY_C(t); return q && { id: 'C', ...q }; })()].filter(Boolean);
    const ctrl = t >= CTRL_ON[0] && t <= CTRL_ON[1];
    // vehicle
    let vp = VEH, vmoving = false, vh = 0;
    if (t >= DEPART && !vStopped && !vGone) {
      vs = Math.min(vlen, vs + 0.3 * DT); vmoving = true;
      if (vs >= vlen) { vGone = t; ev(t, 'warn', 'vehicle', `Vehicle ${SUSPECT_PLATE} left the county on Ridge Road. Track lost.`, { case: 'SEN-1042' }); }
    }
    if (t >= DEPART) { const q = alongPoly(vroute, vs); vp = [q[0], q[1]]; vh = q[2]; }
    else if (t < ARRIVE[1]) { const k = t / ARRIVE[1]; vp = [ARRIVE[0][0] + (VEH[0] - ARRIVE[0][0]) * k, ARRIVE[0][1] + (VEH[1] - ARRIVE[0][1]) * k]; vmoving = true; vh = Math.atan2(VEH[1] - ARRIVE[0][1], VEH[0] - ARRIVE[0][0]); }
    const vehVisible = !vGone;

    // ----- sensors -----
    if (even) {
      for (const s of DEVICES) {
        if (s.kind === 'radar') {
          for (const q of swarm) {
            const sd = q.id.charCodeAt(0);
            if (q.alt > 5 && dist(s.p, q.p) <= s.range && hash(t, 1 + sd, s.id.length) < 0.92 && los(s.p[0], s.p[1], s.agl, q.p[0], q.p[1], q.alt))
              reports.push({ sensor: s.id, kind: 'radar', domain: 'air', p: [q.p[0] + noise(t, 2, sd) * 0.04, q.p[1] + noise(t, 3, sd) * 0.04], alt: q.alt + noise(t, 4, sd) * 15, truth: q.id });
          }
          if (s.id === 'RDR-1' && hash(t, 9) < 0.07) {
            // Gulls over the surf: single returns that never form a track.
            const a = 3.6 + hash(t, 10) * 1.4, r = 1 + hash(t, 11) * 2.8;
            reports.push({ sensor: s.id, kind: 'radar', domain: 'air', p: [s.p[0] - Math.sin(a - 3.14) * r - 0.6, s.p[1] + Math.cos(a) * r * 0.6], alt: 20, clutter: true });
          }
          if (s.id === 'RDR-2') for (const b of BOATS) {
            const bp = boatAt(b, t);
            if (dist(s.p, bp) <= s.range) reports.push({ sensor: s.id, kind: 'radar', domain: 'surface', p: [bp[0] + noise(t, b.id.length, 5) * 0.03, bp[1] + noise(t, 6) * 0.03], alt: 0 });
          }
        }
        if (s.kind === 'rf' && ctrl && dist(s.p, VEH) <= s.range && h && h.alt > 5) reports.push({ sensor: s.id, kind: 'rf', sig: '7F:2C:91', domain: 'air' });
        if (s.kind === 'cam' && (s.id === 'C-3' || s.id === 'C-1') && (s.id !== 'C-3' || fusion.tracks.some(tr => tr.domain === 'air' && tr.status === 'confirmed'))) for (const q of swarm) {
          const sd = q.id.charCodeAt(0);
          if (q.alt > 5 && dist(s.p, q.p) <= s.range && los(s.p[0], s.p[1], s.agl, q.p[0], q.p[1], q.alt)) {
            reports.push({ sensor: s.id, kind: 'cam', domain: 'air', p: [q.p[0] + noise(t, 12, sd) * 0.03, q.p[1] + noise(t, 13, sd) * 0.03], alt: q.alt, cls: 'Quadcopter', err: 0.05, truth: q.id });
            once('cam-cue', () => ev(t, 'info', 'sensor', `Camera ${s.id} turned toward the radar contact. Its AI says: a quadcopter drone.`, { case: 'SEN-1042', cam: s.id }));
          }
        }
        if (s.alpr && vehVisible && dist(s.p, vp) <= (s.id === 'C-7' ? 0.8 : 0.28) && (s.id === 'C-7' ? t < DEPART + 2 && t > 2 : vmoving && t > DEPART)) {
          reports.push({ sensor: s.id, kind: 'alpr', domain: 'ground', p: [vp[0] + noise(t, 14) * 0.02, vp[1] + noise(t, 15) * 0.02], cls: 'Vehicle · gray SUV', tag: SUSPECT_PLATE });
          once('alpr-' + s.id, () => {
            ev(t, s.id === 'C-7' ? 'info' : 'warn', 'plate', s.id === 'C-7' ? `${s.id} read plate ${SUSPECT_PLATE}: a gray SUV pulled onto the shoulder 700 m south of Gate 2. Not on the visitor list.` : `${s.id} read ${SUSPECT_PLATE} heading north on the Coast Highway at ${Math.round(0.3 * 1000 / SCALE * 2.237 * 1000 / 1000)} mph.`, { case: 'SEN-1042', cam: s.id });
            evid(t, 'SEN-1042', 'plate', `Plate read ${SUSPECT_PLATE} · ${s.id}`, s.id);
          });
        }
      }
      // AIS transponders identify boats.
      if (i % 4 === 0) for (const b of BOATS) reports.push({ sensor: 'AIS', kind: 'ais', domain: 'surface', p: boatAt(b, t), cls: `${b.cls} · ${b.name}`, tag: b.name });
      // Our drone's camera
      const d2 = D('D-2');
      if (d2.mode !== 'docked') {
        if (h && h.alt > 5 && dist(d2.p, h.p) < 0.9) reports.push({ sensor: 'D-2', kind: 'drone', domain: 'air', p: [h.p[0] + noise(t, 16) * 0.01, h.p[1] + noise(t, 17) * 0.01], alt: h.alt, cls: 'Quadcopter' });
        if (vehVisible && dist(d2.p, vp) < 0.9 && (t > 44)) reports.push({ sensor: 'D-2', kind: 'drone', domain: 'ground', p: [vp[0] + noise(t, 18) * 0.008, vp[1] + noise(t, 19) * 0.008], cls: 'Vehicle · gray SUV', tag: linkedAt ? SUSPECT_PLATE : null });
      }
    }
    fusion.step(t, reports, DT);
    const tracks = fusion.snapshot(t);
    for (const tr of fusion.lost || []) {
      if (tr.domain === 'air' && isWater(tr.x[0], tr.x[1])) { decoysGone++; ev(t, 'info', 'track', `${tr.id} flew back out over the sea and left radar range. ${decoysGone === 2 ? 'Both decoys are gone. Only one drone is left.' : ''}`, { case: 'SEN-1042', track: tr.id }); }
      else if (tr.domain === 'air') { landedAt = t; ev(t, 'info', 'track', `${tr.id} disappeared from radar next to the parked SUV: it landed there.`, { case: 'SEN-1042', track: tr.id }); }
      if (tr.domain === 'ground' && !vStopped && !vGone) lostVehAt = t;
    }

    // Pilot location: time the controller's radio bursts at three receivers.
    tdoa = null;
    if (ctrl && even && t >= CTRL_ON[0] + 6) {
      const rx = RX.filter(r => dist(r.p, VEH) <= r.range);
      if (rx.length >= 3) {
        const a = arrivals(rx, VEH, t);
        const x = tdoaSolve(a, pilot && pilot.p);
        const n = (pilot ? pilot.n : 0) + 1;
        // Average bursts over time: the error shrinks with every burst heard.
        const p = pilot ? [pilot.p[0] + (x.p[0] - pilot.p[0]) / Math.min(n, 12), pilot.p[1] + (x.p[1] - pilot.p[1]) / Math.min(n, 12)] : x.p;
        const sh = 1 / Math.sqrt(Math.min(n, 12));
        pilot = { p, err: Math.max(0.012, x.err * sh), ell: [x.ell[0] * sh, x.ell[1] * sh, x.ell[2]], t, n, iters: x.iters, resid: x.resid, diffs: x.diffs };
        tdoa = { rx: a.map(q => ({ id: q.id, p: q.p, us: +q.us.toFixed(4) })), hyp: a.slice(1).map(q => hyperbola(q.p, a[0].p, (q.us - a[0].us) * 0.299792458)), fix: x.p };
        once('pilot', () => ev(t, 'warn', 'pilot', `Pilot found. The remote control's signal reached three receivers a few millionths of a second apart (radio covers 300 m in a millionth of a second). Timing those gaps puts the pilot on the road shoulder ${Math.round(dist(p, GATE2) * 1000 / 10) * 10} m south of Gate 2, give or take ${Math.round(pilot.err * 1000)} m.`, { case: 'SEN-1042', at: p }));
      }
    }

    // Air track events
    const airs = tracks.filter(tr => tr.domain === 'air');
    if (airs.length >= 3) once('swarm', () => ev(t, 'warn', 'track', `It is not one drone, it is three (${airs.map(a => a.id).join(', ')}), flying in together. Their paths cross on purpose to confuse trackers. The system keeps each one's identity separate.`, { case: 'SEN-1042', track: airs[0].id }));
    if (!leadId) { const inF = airs.find(tr => inside(tr.p)); if (inF) leadId = inF.id; }
    const air = airs.find(tr => tr.id === leadId) || (!leadId && airs[0]) || null;
    if (air) {
      once('air-first', () => {
        ev(t, 'warn', 'track', `Radar picked up an unknown flying object (${air.id}) over the sea, ${(dist(air.p, place('plant').p)).toFixed(1)} km west of the power plant, coming in low.`, { case: 'SEN-1042', track: air.id });
        evid(t, 'SEN-1042', 'track', `Track ${air.id} · radar`, 'RDR-1');
      });
      if (air.kinds.rf != null && air.kinds.rf < 1) once('air-rf', () => {
        ev(t, 'warn', 'sensor', `Radio receivers hear a drone remote control (2.4 GHz). Radar plus radio: ${Math.round(air.conf * 100)}% sure these are drones.`, { case: 'SEN-1042', track: air.id });
        evid(t, 'SEN-1042', 'rf', 'RF capture · control link 7F:2C:91', 'RF-1');
      });
      if (inside(air.p) && !fenceAt) {
        fenceAt = t;
        cased['SEN-1042'] = t;
        ev(t, 'crit', 'fence', `${air.id} flew over the plant fence into no-fly airspace. The other two stayed outside: they were decoys. Case SEN-1042 opened.`, { case: 'SEN-1042', track: air.id });
        evid(t, 'SEN-1042', 'clip', 'Thermal clip · C-3 · fence crossing', 'C-3');
      }
      if (fenceAt && air.conf > 0.9) { offer('P1', t); offer('P2', t); }
    }
    if (pilot && !linkedAt && t > 26 && dist(pilot.p, VEH) < 0.25 && seen.has('alpr-C-7')) {
      linkedAt = t;
      ev(t, 'ai', 'link', `Connected: the pilot is ${Math.max(5, Math.round(dist(pilot.p, VEH) * 1000))} m from SUV ${SUSPECT_PLATE}, and the same remote control was heard near the port 3 nights ago.`, { case: 'SEN-1042' });
      evid(t, 'SEN-1042', 'link', 'Analyst link · drone ↔ vehicle ↔ Dec 18 sighting', 'Analyst');
    }
    if (linkedAt && t >= linkedAt + 1.5) offer('P3', t);

    // ----- the person at the fence -----
    const pp = held || (personGone ? null : personAt(t));
    if (pp && !held) {
      if (alarmAt == null && t < CLIMB && t >= 121) {
        const b = behavior(personAt, 120, t);
        if (b.score >= ALARM) {
          alarmAt = t; cased['SEN-1044'] = t;
          ev(t, 'warn', 'behavior', `Someone is behaving strangely by the south fence: ${b.why.slice(0, 3).map(w => w[0].charAt(0).toLowerCase() + w[0].slice(1)).join(', ')}. Camera C-4 turned to watch. Case SEN-1044 opened.`, { case: 'SEN-1044', cam: 'C-4', at: pp });
          evid(t, 'SEN-1044', 'track', `Walking pattern by the south fence · score ${b.score} of 100`, 'C-4');
        }
      }
      if (t >= CLIMB) once('climb', () => { ev(t, 'crit', 'climb', 'The person climbed the south fence. Everyone else is busy with the fire.', { case: 'SEN-1044', cam: 'C-4', at: pp }); evid(t, 'SEN-1044', 'clip', 'Thermal clip · C-4 · climbing the south fence', 'C-4'); });
      if (t >= INSIDE) {
        once('face', () => { ev(t, 'crit', 'face', `Face check: no match. The closest of the ${CHECKS.yard.scores.length} staff scores ${CHECKS.yard.best.score.toFixed(2)}, and a match needs ${CHECKS.yard.need.toFixed(2)}. The system knows this is not staff. It does not know who it is.`, { case: 'SEN-1044', cam: 'C-4' }); evid(t, 'SEN-1044', 'face', `Face check · no match (best ${CHECKS.yard.best.score.toFixed(2)}, needs ${CHECKS.yard.need.toFixed(2)})`, 'C-4'); });
        offer('P9', t);
      }
      if (t >= PHOTO) once('photo', () => { ev(t, 'crit', 'photo', `At the control building door they held up a photo of ${CHECKS.photo.best.name}. The face matches, but it is flat and never blinks, so the door stayed locked.`, { case: 'SEN-1044', cam: 'C-5' }); evid(t, 'SEN-1044', 'face', 'Photo held up to the door camera · refused', 'C-5'); });
    }
    if (!held && t > 168 && !personGone) {
      personGone = t;
      ev(t, 'warn', 'left', 'The person climbed back over the fence and left before anyone came.', { case: 'SEN-1044' });
    }

    // ----- our drones -----
    for (const d of drones) {
      const userCmd = actions.filter(a => a.drone === d.id && a.t <= t).pop();
      if (d.id === 'D-2' && approved('P1', t) && d.mode === 'docked' && !d.done) { d.mode = 'escort'; once('d2-up', () => ev(t, 'info', 'drone', 'Our drone D-2 took off to follow the intruder from a safe distance.', { case: 'SEN-1042', drone: 'D-2' })); }
      if (d.id === 'D-3' && approved('P4', t) && d.mode === 'docked' && !d.done) { d.mode = 'map'; once('d3-up', () => ev(t, 'info', 'drone', 'D-3 launched from Station 41 to map the fire edge.', { case: 'SEN-1043', drone: 'D-3' })); }
      if (userCmd && userCmd.t > (d.cmdT ?? -1)) {
        d.cmdT = userCmd.t;
        if (userCmd.type === 'drone.route') { d.mode = 'route'; d.route = userCmd.pts; d.wp = 0; }
        if (userCmd.type === 'drone.goto') { d.mode = 'goto'; d.goal = userCmd.p; }
        if (userCmd.type === 'drone.recall') d.mode = 'return';
      }
      if (d.mode !== 'docked' && d.bat < 22 && d.mode !== 'return') { d.mode = 'return'; ev(t, 'info', 'drone', `${d.id} battery at ${Math.round(d.bat)}%, returning to dock.`, { drone: d.id }); }
      if (d.mode === 'escort') {
        const tgt = air ? air.p : (vehVisible && (landedAt || t > 46) ? vp : null);
        if (tgt) {
          const off = air ? 0.18 : 0.12;
          const ang = air ? Math.atan2(d.p[1] - tgt[1], d.p[0] - tgt[0]) : vh + Math.PI;
          flyTo(d, [tgt[0] + Math.cos(ang) * off, tgt[1] + Math.sin(ang) * off], air ? 140 : 110, air ? d.speed : 0.42);
          d.task = air ? `Following ${air.id}, ${Math.round(off * 1000)} m behind` : `Following SUV ${SUSPECT_PLATE}`;
        }
        if (vStopped && t > vStopped + 6) { d.mode = 'return'; d.done = true; }
        if (vGone) { d.mode = 'return'; d.done = true; }
      } else if (d.mode === 'map') {
        const per = fm > 0 ? perimeterCache(arr, Math.round(fm)) : [];
        if (per.length) {
          if (dist(d.p, IGNITION) > 1.4) { flyTo(d, IGNITION, 150); d.task = 'Flying to the fire'; }
          else {
            d.k = ((d.k ?? 0) + 3) % per.length;
            flyTo(d, per[d.k | 0], 150);
            d.task = 'Mapping the fire edge';
            once('d3-map', () => { ev(t, 'info', 'drone', 'Drone D-3 is over the fire, mapping its real edge. The forecast now starts from what D-3 sees instead of the blurry satellite pixel.', { case: 'SEN-1043', drone: 'D-3' }); evid(t, 'SEN-1043', 'map', 'Fire edge map · D-3 multispectral', 'D-3'); });
          }
        } else flyTo(d, IGNITION, 150);
        if (contained && t > contained + 15) { d.mode = 'return'; d.done = true; }
      } else if (d.mode === 'route') {
        const wp = d.route[d.wp];
        if (!wp) d.mode = 'hover';
        else if (flyTo(d, wp, 120)) d.wp++;
        d.task = `Flying drawn route · waypoint ${Math.min(d.wp + 1, d.route.length)} of ${d.route.length}`;
      } else if (d.mode === 'goto') {
        if (dist(d.p, d.goal) > 0.2) { flyTo(d, d.goal, 120); d.task = 'Flying to the selected point'; }
        else { orbit(d, d.goal, 0.15, t); d.task = 'Circling the selected point'; }
      } else if (d.mode === 'hover') { orbit(d, d.p, 0.02, t); d.task = 'Holding at last waypoint'; }
      else if (d.mode === 'return') {
        d.task = 'Returning to dock';
        if (flyTo(d, d.dock, 60) && d.alt < 15) { d.mode = 'docked'; d.alt = 0; d.task = 'On dock, charging'; }
      } else if (d.mode === 'docked') { d.bat = Math.min(100, d.bat + 0.05); d.alt = Math.max(0, d.alt - 10); }
    }

    // ----- teams -----
    const bravo = TM('BRAVO');
    if (approved('P2', t) && bravo.mode === 'idle') { setRoute(bravo, GATE2, t); bravo.mode = 'moving'; bravo.task = 'Driving to Gate 2'; ev(t, 'info', 'team', 'Guard team Bravo dispatched to Gate 2.', { case: 'SEN-1042', team: 'BRAVO' }); }
    if (moveTeam(bravo, t) === 'arrived') { bravo.task = 'Holding Gate 2, observing the SUV'; msgs.push({ t, from: 'BRAVO', text: 'At Gate 2. SUV visible on the shoulder, one person outside with a case.' }); }

    if (approved('P9', t) && !bravo.guard && !personGone && pp) { bravo.guard = t; bravo.mode = 'moving'; bravo.task = 'Going to the control building'; ev(t, 'info', 'team', 'Guard team Bravo sent to the control building.', { case: 'SEN-1044', team: 'BRAVO' }); }
    if (bravo.guard && !held && pp) {
      // On foot inside the fence: straight to where the camera sees them.
      const d = dist(bravo.p, pp), k = Math.min(1, bravo.speed * DT / (d || 1));
      bravo.route = [bravo.p.slice(), pp.slice()]; bravo.s = 0; bravo.rlen = d;
      bravo.p = [bravo.p[0] + (pp[0] - bravo.p[0]) * k, bravo.p[1] + (pp[1] - bravo.p[1]) * k];
      if (d < 0.02) {
        held = pp.slice(); heldAt = t; bravo.mode = 'arrived'; bravo.route = null; bravo.task = 'Holding one person at the control building';
        ev(t, 'ok', 'held', 'Guard team Bravo stopped the person. Nobody was hurt, and nothing was opened.', { case: 'SEN-1044', team: 'BRAVO' });
        msgs.push({ t: t + 0.5, from: 'BRAVO', text: 'One person stopped at the control building. Calm, not hurt. Waiting for the Sheriff.' });
        evid(t, 'SEN-1044', 'stop', 'Guard report · one person stopped', 'BRAVO');
      }
    }
    if (bravo.guard && personGone && bravo.mode === 'moving') { bravo.mode = 'arrived'; bravo.route = null; bravo.task = 'Checking the south fence'; }

    const s12 = TM('S12');
    if ((heldAt && t >= heldAt + 1.5) || personGone) offer('P10', t);
    if (approved('P10', t)) once('report', () => { ev(t, 'info', 'share', 'Police report sent to the Sheriff, with each line tied to its proof.', { case: 'SEN-1044' }); evid(t, 'SEN-1044', 'share', 'Police report · sent to the Sheriff', 'Ops'); });
    if (approved('P10', t) && held && !s12.plant && (vStopped || vGone || s12.mode === 'idle')) { s12.plant = t; setRoute(s12, GATE2, t); s12.mode = 'moving'; s12.task = 'Driving to the power plant'; }
    if (s12.plant && !policeAt && moveTeam(s12, t) === 'arrived') {
      policeAt = t; s12.task = 'With the person at the power plant'; bravo.task = 'Handed the person over to the Sheriff';
      ev(t, 'ok', 'handover', 'Sheriff unit 12 arrived and took over. The deputy will find out who it is.', { case: 'SEN-1044', team: 'S12' });
      msgs.push({ t, from: 'S12', text: 'At the plant. I have the person and the report. Taking it from here.' });
    }
    if (approved('P3', t) && s12.mode === 'idle' && !vGone) { s12.mode = 'moving'; s12.task = `Intercepting ${SUSPECT_PLATE}`; ev(t, 'info', 'share', `Plate ${SUSPECT_PLATE}, photos and live position shared with Sheriff's dispatch. Unit 12 responding.`, { case: 'SEN-1042', team: 'S12' }); evid(t, 'SEN-1042', 'share', 'Disclosure record · Sheriff dispatch', 'Ops'); }
    if (s12.mode === 'moving' && !vStopped && !s12.plant) {
      if (i % 8 === 0) setRoute(s12, vp, t);
      if (moveTeam(s12, t) === 'arrived') s12.mode = 'moving';
    }
    if (s12.mode !== 'idle' && !s12.plant && !vStopped && vmoving && dist(s12.p, vp) < 0.25) {
      vStopped = t; s12.mode = 'arrived'; s12.task = `Traffic stop on ${snap(vp).e.road.name}`;
      ev(t, 'ok', 'stop', `Sheriff unit 12 stopped ${SUSPECT_PLATE} on ${snap(vp).e.road.name}. A quadcopter and controller were in the back seat.`, { case: 'SEN-1042', team: 'S12' });
      msgs.push({ t: t + 2, from: 'S12', text: `Stopped ${SUSPECT_PLATE}. Driver cooperative. Drone and controller in the back seat, serial matches.` });
      evid(t, 'SEN-1042', 'stop', 'Sheriff stop report · unit 12', 'S12');
    }

    // Fire timeline
    if (t >= SATPASS.t) once('sat', () => {
      cased['SEN-1043'] = t;
      ev(t, 'warn', 'sat', `Satellite ${SATPASS.sat.name} passed 830 km overhead and saw a hot spot on the ridge east of Pine Hollow. It could be a fire. Its pixels are ${SATPASS.sat.pixel} m wide, so it can't say exactly where. Case SEN-1043 opened.`, { case: 'SEN-1043', at: IGNITION });
      evid(t, 'SEN-1043', 'sat', 'Satellite thermal detection · pass NOAA-class 21', 'SAT');
    });
    if (t >= 90) once('smoke', () => {
      ev(t, 'crit', 'smoke', 'The ridge camera (C-12) confirms smoke and flames. The fire forecast starts, using the live wind from the ridge weather mast.', { case: 'SEN-1043', cam: 'C-12' });
      evid(t, 'SEN-1043', 'clip', 'Thermal + visible clip · C-12 · first flame', 'C-12');
    });
    if (t >= 93) offer('P4', 93);
    const e41 = TM('E41'), e17 = TM('E17');
    if (t >= 92 && e41.mode === 'idle') { setRoute(e41, PINE, t); e41.mode = 'moving'; e41.task = 'County dispatch: to Pine Hollow'; ev(t, 'info', 'team', 'County dispatch sent Engine 41 to Pine Hollow by Pine Hollow Road.', { case: 'SEN-1043', team: 'E41' }); }
    if (t >= 100 && e17.mode === 'idle') { setRoute(e17, SSR, t); e17.mode = 'moving'; e17.task = 'County dispatch: to Ridge Substation'; ev(t, 'info', 'team', 'Engine 17 sent to protect Ridge Substation.', { case: 'SEN-1043', team: 'E17' }); }
    if (t >= 100) offer('P5', 100);
    if (approved('P5', t) && !gridSwitched) { gridSwitched = t; ev(t, 'ok', 'grid', 'Switch TS-4 closed. The hospital\'s substation now gets power from two directions, so losing one line won\'t black it out.', { case: 'SEN-1043', grid: 'ts4' }); evid(t, 'SEN-1043', 'grid', 'Switching order · TS-4 closed', 'Grid'); }
    if (t >= 104 && e41.mode === 'moving' && !e41.rerouted) {
      // Is the route still safe? Check fire arrival against our own ETA on every remaining segment.
      const rest = [e41.p, ...e41.route.filter((_, k) => k > 0 && polyLength(e41.route.slice(0, k + 1)) > e41.s)];
      let eta = 0, risky = false;
      for (let k = 1; k < rest.length; k++) {
        eta += dist(rest[k - 1], rest[k]) / e41.speed;
        const a = arrivalAlong(arr, [rest[k - 1], rest[k]], 0.2).min;
        if (a - (fm + minutes(eta)) < 15) { risky = true; break; }
      }
      if (risky) offer('P6', t);
    }
    if (approved('P6', t) && !e41.rerouted && (e41.mode === 'moving' || e41.mode === 'blocked')) {
      e41.rerouted = t; const r = setRoute(e41, PINE, t, true); e41.mode = 'moving'; e41.task = 'Rerouted by Skyline Road';
      ev(t, 'ok', 'team', `Engine 41 rerouted by ${r ? r.via.filter(v => v !== 'Pine Hollow Road').slice(0, 3).join(', ') : 'Skyline Road'}.`, { case: 'SEN-1043', team: 'E41' });
      msgs.push({ t: t + 1, from: 'E41', text: 'Copy, turning around for Skyline. ETA updated on the tablet.' });
    }
    const r41 = moveTeam(e41, t);
    if (r41 === 'arrived') { e41Arrive = t; e41.task = 'Structure protection at Pine Hollow'; ev(t, 'ok', 'team', 'Engine 41 on scene at Pine Hollow.', { case: 'SEN-1043', team: 'E41' }); msgs.push({ t, from: 'E41', text: 'On scene at Pine Hollow. Starting structure protection on the east side.' }); }
    if (r41 === 'blocked') { e41Blocked = t; ev(t, 'crit', 'team', 'Engine 41 stopped on Pine Hollow Road: fire and smoke across the road ahead.', { case: 'SEN-1043', team: 'E41' }); msgs.push({ t, from: 'E41', text: 'Road ahead is burning. Holding position, need another way in.' }); }
    if (moveTeam(e17, t) === 'arrived') { e17Arrive = t; e17.task = 'Holding a line south of Ridge Substation'; ev(t, 'ok', 'team', 'Engine 17 at Ridge Substation.', { case: 'SEN-1043', team: 'E17' }); msgs.push({ t, from: 'E17', text: 'At Ridge Substation, laying hose on the south side.' }); }
    if (t >= TWR3_DOWN) once('twr3', () => ev(t, 'crit', 'device', 'The ridge cell tower (TWR-3) lost power. Crews near the fire switch to radio relays on the hills.', { device: 'TWR-3' }));
    if (t >= 118 && fm >= 0) offer('P7', 118);
    if (approved('P7', t)) once('evac', () => { ev(t, 'crit', 'evac', 'Evacuation order sent to 1,860 Pine Hollow residents by phone alert, text and door-to-door: west by Pine Hollow Road, north by Skyline Road.', { case: 'SEN-1043' }); evid(t, 'SEN-1043', 'evac', 'Evacuation order · zone PH-1 · approved', 'Ops'); });
    if (t >= 160) once('l1', () => ev(t, 'warn', 'grid', gridSwitched && gridSwitched < 160 ? 'Utility cut Line 1 ahead of the fire. Ridge Substation stayed on through TS-4: hospital never lost power.' : 'Utility cut Line 1 ahead of the fire. Ridge Substation is dark: 6,240 customers and Calder Valley Hospital on backup power.', { case: 'SEN-1043', grid: 'L1' }));
    if (!contained && e41Arrive && e17Arrive && t >= Math.max(e41Arrive, e17Arrive) + 12 && t >= 170) {
      contained = t;
      ev(t, 'ok', 'contain', 'The fire stopped at Skyline Road, short of the homes. Contained.', { case: 'SEN-1043' });
      msgs.push({ t, from: 'E41', text: 'Forward spread stopped at Skyline. Mopping up the flanks.' });
      evid(t, 'SEN-1043', 'map', 'Final fire perimeter · D-3 + model', 'D-3');
    }
    const personDone = policeAt || personGone || (props.P10 && props.P10.status === 'declined' && t > props.P10.dt) || skipped.P10 != null;
    if (contained && (vStopped || vGone) && personDone && t >= contained + 6) offer('P8', t);
    if (approved('P8', t)) once('close', () => ev(t, 'ok', 'close', 'Every case closed. All evidence sealed so it can\'t be changed.', { case: 'both' }));

    // ----- comms (every 2 s) -----
    if (i % 8 === 0) {
      const ex = teams.map(x => ({ id: x.id, p: x.p, agl: 5, team: true }));
      for (const tm of teams) lastComms[tm.id] = commsPath(tm.p, t, down, ex);
    }

    // ----- frame -----
    frames.push({
      t, fm,
      hostile: h && h.alt > 0 ? { p: h.p, alt: h.alt } : null, lead: leadId,
      vehicle: vehVisible ? { p: vp, moving: vmoving, hdg: vh, stopped: !!vStopped } : null,
      person: pp ? { p: pp, held: !!held, inside: t >= CLIMB } : null,
      boats: BOATS.map(b => ({ id: b.id, name: b.name, cls: b.cls, p: boatAt(b, t) })),
      tracks, tentative: fusion.tentatives(), raws: reports.filter(r => r.p).map(r => ({ k: r.kind, s: r.sensor, p: r.p, clutter: r.clutter })),
      tdoa, swarm: swarm.map(q => ({ id: q.id, p: q.p, alt: q.alt })),
      pilot: pilot && t - pilot.t < 3 ? pilot : null,
      drones: drones.map(d => ({ id: d.id, p: d.p.slice(), alt: Math.round(d.alt), bat: d.bat, mode: d.mode, task: d.task, hdg: d.hdg, route: d.mode === 'route' ? d.route : null })),
      teams: teams.map(x => ({ id: x.id, p: x.p.slice(), mode: x.mode, task: x.task, route: x.route && x.mode === 'moving' ? x.route.slice() : null, s: x.s, comms: lastComms[x.id] })),
      stats: { raw: fusion.raw, assoc: fusion.assoc, rejected: fusion.rejected, solves: fusion.solves, ambiguous: fusion.ambiguous },
    });
  }

  const caseState = (id, t) => {
    if (!cased[id] || t < cased[id]) return null;
    if (approved('P8', t)) return 'Closed';
    if (id === 'SEN-1042') {
      if (vStopped && t >= vStopped) return 'Handed off';
      if (approved('P1', t) || approved('P2', t)) return 'Responding';
      return 'Triage';
    }
    if (id === 'SEN-1044') {
      if (policeAt && t >= policeAt) return 'Handed off';
      if (personGone && t >= personGone) return 'Person left';
      return approved('P9', t) ? 'Responding' : 'Triage';
    }
    if (contained && t >= contained) return 'Contained';
    if (t >= 92) return 'Responding';
    return t >= 90 ? 'Confirmed' : 'Triage';
  };

  events.sort((a, b) => a.t - b.t);
  msgs.sort((a, b) => a.t - b.t);
  SIM = { alarmAt, heldAt, personGone, policeAt, frames, events, msgs, evidence, props, skipped, rulesOff: off, caseState, contained, landedAt, gridSwitched, vStopped, vGone, e41Blocked, linkedAt, arr, ms: performance.now() - t0, actions, fireMin, approved, storyAt };
  return SIM;
}

const perCache = new Map();
function perimeterCache(arr, m) {
  if (!perCache.has(m)) perCache.set(m, perimeter(arr, m));
  return perCache.get(m);
}

// Frame at any time, with positions interpolated for smooth motion.
export function frameAt(t) {
  const F = SIM.frames;
  const f = Math.max(0, Math.min(END, t)) / DT;
  const a = F[Math.floor(f)], b = F[Math.min(F.length - 1, Math.floor(f) + 1)];
  const k = f - Math.floor(f);
  if (!k || a === b) return a;
  const L = (p, q) => q ? [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] : p;
  return {
    ...a,
    t,
    hostile: a.hostile && b.hostile ? { ...a.hostile, p: L(a.hostile.p, b.hostile.p) } : a.hostile,
    vehicle: a.vehicle && b.vehicle ? { ...a.vehicle, p: L(a.vehicle.p, b.vehicle.p) } : a.vehicle,
    person: a.person && b.person ? { ...a.person, p: L(a.person.p, b.person.p) } : a.person,
    drones: a.drones.map((d, i) => ({ ...d, p: L(d.p, b.drones[i].p) })),
    teams: a.teams.map((x, i) => ({ ...x, p: L(x.p, b.teams[i].p) })),
    boats: a.boats.map((x, i) => ({ ...x, p: L(x.p, b.boats[i].p) })),
    tracks: a.tracks.map(tr => { const m = b.tracks.find(u => u.id === tr.id); return m ? { ...tr, p: L(tr.p, m.p) } : tr; }),
  };
}

export const gridState = t => {
  const l1 = !(t >= 160);
  const ts4 = SIM.gridSwitched != null && t >= SIM.gridSwitched;
  const ssrFed = l1 || ts4;
  const f1 = !(t >= 160);
  const lines = {
    L1: l1, L2: true, L3: ts4, F1: ssrFed && f1, F2: ssrFed, F3: true,
  };
  const out = (lines.F1 ? 0 : 1860) + (lines.F2 ? 0 : 4380);
  return { lines, ts4, ssrFed, out, hospital: lines.F2 ? 'Grid power' : 'Backup generator' };
};

export const eventsUntil = t => SIM.events.filter(e => e.t <= t);
export { WIND, IGNITION, IGNITE_T, NONE, fmtMin, compass, SUSPECT_PLATE, GRID, hAt };
