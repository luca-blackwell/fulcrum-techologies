// Panels for the harder pieces: tracking (Kalman + Hungarian), pilot finding
// (TDOA), satellites (orbits), fire odds (ensemble) and evacuation (traffic).
// Each one opens with plain words; the technical detail sits underneath.

import { S, frame, SIM, setLayer, mountPanel, audit } from './main.js';
import { WEIGHT, KIND_NAME, GATE } from './fusion.js';
import { C_KM_US, CLOCK_NS } from './tdoa.js';
import { SATS, look, passes, toLocal } from './sat.js';
import { RUNS, HORIZON, reachBy } from './ensemble.js';
import { evacRun, carsAt, SHELTER, HOMES } from './evac.js';
import { SATPASS } from './engine.js';
import { esc, clock, fmtMin } from './util.js';

const pill = (txt, c = '') => `<span class="pill ${c}"><i></i>${esc(txt)}</span>`;
export const plain = html => `<div class="plain"><span class="pl">In plain words</span><p>${html}</p></div>`;
export const tech = (title, html) => `<details class="tech"><summary>${esc(title)}</summary><div>${html}</div></details>`;

// Keep <details> open/closed state across live re-renders.
const openTech = new Set();
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!(d instanceof HTMLElement) || !d.classList.contains('tech')) return;
  const k = d.querySelector('summary').textContent;
  if (d.open) openTech.add(k); else openTech.delete(k);
}, true);
export function restoreTech(el) { el.querySelectorAll('details.tech').forEach(d => { if (openTech.has(d.querySelector('summary').textContent)) d.open = true; }); }

export function trackName(tr, f) {
  if (tr.domain === 'air') return tr.id === f.lead ? 'Intruder drone' : f.lead ? 'Decoy drone' : 'Unknown drone';
  if (tr.domain === 'ground') return tr.tag ? 'SUV ' + tr.tag : 'Vehicle';
  return tr.tag || 'Boat';
}

// ---------------- What's moving ----------------
export const tracks = {
  title: "What's moving", sub: 'Drones, boats and cars the sensors can see',
  html() {
    const f = frame(), st = f.stats;
    const air = f.tracks.filter(t => t.domain === 'air');
    const order = { air: 0, ground: 1, surface: 2 };
    const rows = f.tracks.slice().sort((a, b) => order[a.domain] - order[b.domain]).map(tr => {
      const kinds = Object.entries(tr.kinds).filter(([, a]) => a < 3);
      const r95 = tr.ell ? Math.round(tr.ell[0] * 1000) : 0;
      return `<div class="card click ${S.sel && S.sel.id === tr.id ? 'sel' : ''}" data-go="track:${tr.id}">
        <div class="row"><b class="t1">${esc(trackName(tr, f))}</b><span class="t3 mono">${tr.id}</span><span class="sp"></span><b class="mono" style="color:${tr.conf > 0.9 ? 'var(--red)' : 'var(--amber)'}">${Math.round(tr.conf * 100)}% sure</b></div>
        <div class="bar ${tr.domain === 'air' ? 'red' : tr.domain === 'surface' ? 'blue' : 'amber'}" style="margin:7px 0"><i style="width:${tr.conf * 100}%"></i></div>
        <div class="row" style="flex-wrap:wrap;gap:4px">${kinds.map(([k]) => `<span class="chip">${KIND_NAME[k]}</span>`).join('')}<span class="sp"></span><span class="t3">position ± ${r95} m</span></div>
      </div>`;
    }).join('');
    const swarm = air.length >= 2;
    const lede = swarm
      ? `<b>${air.length} drones</b> are flying together and their paths cross on purpose, to make a tracking system mix them up. This one doesn't: it predicts where each drone should be next and matches every radar blip to the right drone. The ring around each drone on the map shows how sure it is of the position.`
      : `Radar, radio receivers, cameras and our own drones each report on their own. The system merges reports of the same thing into one <b>track</b>, and scores it by how many different kinds of sensor agree.`;
    let score = '';
    const a = air.find(t => t.id === f.lead) || air[0];
    if (a) {
      const ks = Object.entries(a.kinds).filter(([, x]) => x < 3).map(([k]) => k);
      score = tech(`How sure: the ${Math.round(a.conf * 100)}% for ${a.id}`, `<p>Each kind of sensor alone can be wrong. The track is only false if <i>all</i> of them are wrong at once, so the chances multiply:</p>
      <p class="mono" style="font-size:11px;margin-top:8px;line-height:1.7">1 − ${ks.map(k => `(1 − ${WEIGHT[k]})`).join(' × ')}<br>= <b>${(1 - ks.reduce((m, k) => m * (1 - WEIGHT[k]), 1)).toFixed(3)}</b> <span class="t3">smoothed over 1 s → ${a.conf.toFixed(3)}</span></p>`);
    }
    return `${plain(lede)}
    <div class="kpis"><div class="kpi"><b>${st.raw.toLocaleString()}</b><span>sensor reports</span></div><div class="kpi"><b>${st.ambiguous}</b><span>could have been mixed up</span></div><div class="kpi"><b>${st.rejected}</b><span>false alarms dropped</span></div></div>
    <div class="sec">Right now</div>${rows || '<div class="empty">Nothing moving. Quiet night.</div>'}
    ${tdoaCard(f)}
    ${score}
    ${tech('How the tracker works', `<p>Every track is a <b>Kalman filter</b> with a constant-velocity model: state = position and velocity, plus a 4×4 covariance matrix for how unsure it is. Each scan it <b>predicts</b> forward, then <b>updates</b> with the reports it is matched to.</p>
      <p style="margin-top:6px">Matching is a global <b>assignment problem</b>: a cost matrix of Mahalanobis distances (how surprising a report is, given the track's uncertainty) plus log-det terms, solved with the <b>Hungarian algorithm</b> in O(n³). Reports beyond the χ² gate of ${GATE} (99.9 %) start tentative tracks; tentative tracks need 3 hits in 0.75 s or they are dropped as clutter.</p>
      <p style="margin-top:6px" class="mono t3">${st.solves.toLocaleString()} assignment solves · ${st.assoc.toLocaleString()} reports matched · ${st.ambiguous} ambiguous reports resolved · 95 % ellipse = √5.991 · √λ</p>`)}`;
  },
};

function tdoaCard(f) {
  if (!f.pilot) return '';
  const d = f.pilot.diffs || [];
  return `<div class="sec">Finding the pilot</div>
  <div class="card click" data-go="at:${f.pilot.p.join(',')}">
    <p class="t2">Drones are flown by remote control, and a remote control sends radio. Three receivers stamp the exact moment each burst arrives. Radio covers <b>300 m in a millionth of a second</b>, so the small gaps between the three times say where it came from. Each gap draws a curve on the map; the pilot is where the curves cross.</p>
    <table class="tb" style="margin-top:8px"><tr><th>Receivers</th><th>Gap</th><th>Means</th></tr>${d.map(x => `<tr><td>${x.a} vs ${x.b}</td><td class="mono">${(x.ns / 1000).toFixed(3)} µs</td><td class="t2">${Math.abs(Math.round(x.ns / 1000 * C_KM_US * 1000))} m ${x.ns > 0 ? 'farther from' : 'closer to'} ${x.a}</td></tr>`).join('')}</table>
    <p class="t3" style="margin-top:6px">Pinned to ± ${Math.round(f.pilot.err * 1000)} m after ${f.pilot.n} radio bursts.</p>
  </div>
  ${tech('How the pilot fix is computed', `<p><b>Time difference of arrival (TDOA) multilateration.</b> Receivers RF-1, RF-2 and RF-3 have GPS-disciplined clocks (≈ ${CLOCK_NS} ns noise). Each difference Δtᵢ = tᵢ − t₀ defines a hyperbola |p − rᵢ| − |p − r₀| = c·Δtᵢ.</p>
  <p style="margin-top:6px">The fix is the least-squares solution by <b>Gauss-Newton</b> (converged in ${f.pilot.iters} iterations, residual ${f.pilot.resid < 0.01 ? '< 0.01' : f.pilot.resid.toFixed(2)} m). Covariance (JᵀJ)⁻¹σ² gives the error ellipse; averaging bursts shrinks it by 1/√n.</p>`)}`;
}

// ---------------- Satellites ----------------
export const sats = {
  title: 'Satellites', sub: 'Which satellites can see the county, and when',
  html() {
    const t = S.t;
    const now = SATS.map(s => ({ s, l: look(s, t) }));
    const up = now.filter(x => x.l.el > 0);
    const W = 220, R = 96, C = W / 2;
    const xy = (az, el) => { const r = R * (1 - Math.max(0, el) / 90), a = az * Math.PI / 180; return [C + Math.sin(a) * r, C - Math.cos(a) * r]; };
    const tracksSvg = SATS.map(s => {
      const ps = passes(s, Math.max(0, t - 40), t + 40, 0).filter(p => p.rise <= t + 40);
      return ps.map(p => `<polyline fill="none" stroke="${s.heat ? '#ffb547' : '#7cc4ff'}" stroke-opacity=".45" stroke-width="1.2" points="${p.track.map(([az, el]) => xy(az, el).map(v => v.toFixed(1)).join(',')).join(' ')}"/>`).join('');
    }).join('');
    const dots = up.map(({ s, l }) => { const [x, y] = xy(l.az, l.el); return `<circle cx="${x}" cy="${y}" r="4.5" fill="${s.heat ? '#ffb547' : '#7cc4ff'}"/><text x="${x + 7}" y="${y + 4}" fill="#eef1f4" font-size="10">${s.name}</text>`; }).join('');
    const sky = `<svg viewBox="0 0 ${W} ${W}" width="220" style="display:block;margin:6px auto">
      ${[0, 30, 60].map(e => `<circle cx="${C}" cy="${C}" r="${R * (1 - e / 90)}" fill="none" stroke="#2b3138"/>`).join('')}
      <line x1="${C}" y1="${C - R}" x2="${C}" y2="${C + R}" stroke="#2b3138"/><line x1="${C - R}" y1="${C}" x2="${C + R}" y2="${C}" stroke="#2b3138"/>
      ${['N', 'E', 'S', 'W'].map((n, i) => { const [x, y] = xy(i * 90, -8); return `<text x="${x}" y="${y + 4}" fill="#8a929b" font-size="10" text-anchor="middle">${n}</text>`; }).join('')}
      ${tracksSvg}${dots}
    </svg>`;
    const list = SATS.map(s => {
      const nx = passes(s, t, t + 24 * 240, 10).slice(0, 2);
      return `<tr><td><b>${s.name}</b><br><span class="t3">${esc(s.role)}</span></td><td class="mono">${nx.map(p => `${clock(p.max, false)} · ${Math.round(p.maxEl)}°`).join('<br>') || '—'}</td></tr>`;
    }).join('');
    const sp = SATPASS;
    const seen = t >= sp.t;
    return `${plain(`Satellites don't hover. Each one circles the Earth about every 100 minutes, so it can only see the county for a few minutes at a time. The system computes exactly when each one will be overhead. ${seen ? `At <b>${clock(sp.t, false)}</b> the heat-sensing satellite <b>${sp.sat.name}</b> passed almost straight over the county and saw a hot spot on the ridge. That is how the fire was found.` : `The next heat-sensing pass is <b>${sp.sat.name}</b> at about <b>${clock(sp.t, false)}</b>.`}`)}
    <div class="sec">The sky above the county now</div>${sky}
    <p class="t3" style="text-align:center">Centre = straight up · edge = horizon · lines = paths across the sky</p>
    <table class="tb" style="margin-top:8px"><tr><th>Now</th><th>Height in sky</th><th>Altitude</th></tr>${now.map(({ s, l }) => `<tr><td>${s.name}</td><td class="mono">${l.el > 0 ? Math.round(l.el) + '° up' : 'below horizon'}</td><td class="mono">${Math.round(l.alt)} km</td></tr>`).join('')}</table>
    <div class="sec">Next passes</div><table class="tb"><tr><th>Satellite</th><th>Highest point</th></tr>${list}</table>
    ${tech('How the orbits are computed', `<p>Each satellite is propagated from orbital elements with Kepler's laws plus the <b>J2</b> perturbation (Earth's equatorial bulge), which slowly turns the orbital plane: that drift is what makes an orbit sun-synchronous. Positions go from the inertial frame to Earth-fixed coordinates through <b>Greenwich sidereal time</b>, then to azimuth and elevation in the county's local frame.</p>
    <p style="margin-top:6px">A heat detection is only possible when a thermal imager is within its scan angle (elevation ≥ ${sp.sat.swathEl}°). The satellites are fictional; the physics is real.</p>`)}`;
  },
};

// ---------------- Fire odds (ensemble) ----------------
export function ensembleSection() {
  const e = S.ens;
  if (!e) {
    if (S.ensProg != null) return `<div class="sec">Forecast, 100 times</div><p class="t2">Running forecast ${S.ensProg} of ${RUNS}…</p><div class="bar amber" style="margin-top:6px"><i style="width:${S.ensProg / RUNS * 100}%"></i></div>`;
    return `<div class="sec">Forecast, 100 times</div><p class="t2">Starts when the fire is confirmed.</p>`;
  }
  const m = Math.max(0, frame().fm);
  const inHour = reachBy(e, m + 60);
  // histogram of arrival at first homes
  const bins = new Array(12).fill(0);
  for (const v of e.mins) if (v < 180) bins[Math.min(11, Math.floor(v / 15))]++;
  const mx = Math.max(...bins), W = 300, Hh = 70;
  const bars = bins.map((b, i) => `<rect x="${i * 25 + 2}" y="${Hh - b / mx * Hh}" width="21" height="${b / mx * Hh}" rx="2" fill="${i * 15 < m + 60 ? '#ff5a4e' : '#ffb547'}" fill-opacity=".8"/>`).join('');
  return `<div class="sec">Forecast, 100 times</div>
  ${plain(`Nobody knows tonight's wind exactly. So the forecast was run <b>${e.n} times</b>, each with slightly different wind and dryness. The map shows the chance the fire reaches each spot by 3:25 AM: red means most runs burn there, yellow only a few. In <b>${inHour} of ${e.n}</b> runs the fire reaches the first homes of Pine Hollow within the next hour.`)}
  <div class="row" style="gap:6px;margin:8px 0"><button class="btn sm ${S.layers.odds ? 'pri' : ''}" data-odds>${S.layers.odds ? 'Hide odds on map' : 'Show odds on map'}</button></div>
  <svg viewBox="0 0 ${W} ${Hh + 18}" width="100%">${bars}${[0, 60, 120, 180].map(v => `<text x="${v / 15 * 25}" y="${Hh + 14}" fill="#8a929b" font-size="10">${v / 60}h</text>`).join('')}</svg>
  <p class="t3">When the fire reaches the first homes, across the ${e.n} runs (time after it started). Red bars: within the next hour.</p>
  <table class="tb" style="margin-top:8px"><tr><td>Earliest 1 in 10 runs</td><td class="mono">${fmtMin(e.p10)}</td></tr><tr><td>Middle run</td><td class="mono">${fmtMin(e.p50)}</td></tr><tr><td>Latest 1 in 10</td><td class="mono">${fmtMin(e.p90)}</td></tr></table>
  ${tech('How the ensemble works', `<p>Monte Carlo ensemble of ${e.n} members. Each draws wind direction (σ 14°), speed (σ 4.5 mph) and a fuel-moisture factor (log-normal, σ 0.22) from a seeded generator, then runs the full arrival-time model (Dijkstra over 65,536 cells, 16-neighbour stencil, slope and wind terms).</p>
  <p style="margin-top:6px">Per cell it counts members that burn within ${HORIZON} min of ignition; that share is the probability texture in the terrain shader, with 10 / 50 / 90 % contour lines.</p>
  <p class="mono t3" style="margin-top:6px">${e.n} runs in ${(e.ms / 1000).toFixed(1)} s on the ${esc(e.how)}</p>`)}`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-odds]')) { setLayer('odds', !S.layers.odds); audit(`${S.layers.odds ? 'Showed' : 'Hid'} fire odds on the map`); mountPanel(); }
  const p = e.target.closest('[data-plan]');
  if (p) { S.evacPlan = p.dataset.plan; audit(`Evacuation view: ${S.evacPlan === 'west' ? 'one road out' : 'both roads out'}`, 'model'); mountPanel(); }
});

// ---------------- Evacuation ----------------
export const evacPanel = {
  title: 'Evacuation', sub: 'Pine Hollow · every car simulated',
  html() {
    const sp = evacRun('split'), we = evacRun('west');
    const cur = S.evacPlan === 'west' ? we : sp;
    const p7 = SIM.props.P7, on = SIM.approved('P7', S.t);
    const now = on ? carsAt(cur, (S.t - p7.dt) * 15) : null;
    const c = now ? now.c : null;
    const safePeople = c ? Math.round(c.safe / cur.cars * cur.people) : 0;
    // chart: cars safe over time, both plans
    const W = 300, Hh = 90, T = 70;
    const path = r => r.counts.map(q => `${(q.min / T * W).toFixed(1)},${(Hh - q.safe / r.cars * Hh).toFixed(1)}`).join(' ');
    const nowX = c ? c.min / T * W : null;
    const chart = `<svg viewBox="0 0 ${W} ${Hh + 18}" width="100%">
      <polyline fill="none" stroke="#8a929b" stroke-width="1.6" stroke-dasharray="4 3" points="${path(we)}"/>
      <polyline fill="none" stroke="#ffd36b" stroke-width="2" points="${path(sp)}"/>
      ${nowX != null ? `<line x1="${nowX}" x2="${nowX}" y1="0" y2="${Hh}" stroke="#fff" stroke-opacity=".5"/>` : ''}
      ${[0, 15, 30, 45, 60].map(v => `<text x="${v / T * W}" y="${Hh + 14}" fill="#8a929b" font-size="10">${v}m</text>`).join('')}
    </svg>`;
    return `${plain(`Before anyone is told to leave, the system plays out the evacuation car by car: <b>${sp.cars} cars</b> from ${HOMES} homes, each household leaving when it's ready, each road only able to pass so many cars a minute. With <b>both roads out</b>, everyone is clear in <b>${Math.round(sp.clearMin)} minutes</b>. With only Pine Hollow Road, it takes <b>${Math.round(we.clearMin)}</b>, and the queue reaches ${we.maxQ} cars.`)}
    <div class="kpis"><div class="kpi ${on ? 'amber' : ''}"><b>${c ? c.left - c.safe : 0}</b><span>cars on the road</span></div><div class="kpi ${on ? 'green' : ''}"><b>${safePeople.toLocaleString()}</b><span>people safe</span></div><div class="kpi"><b>${Math.round(cur.clearMin)} min</b><span>to clear everyone</span></div></div>
    <div class="seg" style="margin:8px 0"><button data-plan="split" class="${S.evacPlan !== 'west' ? 'on' : ''}">Both roads out</button><button data-plan="west" class="${S.evacPlan === 'west' ? 'on' : ''}">One road out</button></div>
    ${chart}
    <p class="t3">Cars safe over time after the order. Yellow: both roads. Gray: Pine Hollow Road only.</p>
    <table class="tb" style="margin-top:8px"><tr><th></th><th>Both roads</th><th>One road</th></tr>
      <tr><td>Half the cars safe</td><td class="mono">${Math.round(sp.halfMin)} min</td><td class="mono">${Math.round(we.halfMin)} min</td></tr>
      <tr><td>Everyone clear</td><td class="mono">${Math.round(sp.clearMin)} min</td><td class="mono">${Math.round(we.clearMin)} min</td></tr>
      <tr><td>Longest queue</td><td class="mono">${sp.maxQ} cars</td><td class="mono">${we.maxQ} cars</td></tr>
      <tr><td>Shelter</td><td class="t2">${SHELTER.west} + ${SHELTER.north}</td><td class="t2">${SHELTER.west}</td></tr></table>
    <p class="t2" style="margin-top:8px">${on ? 'Yellow dots on the map are the cars, live.' : p7 && p7.at <= S.t ? 'Waiting for the order to be approved.' : 'The order has not been suggested yet.'} Engine 41 comes in on Skyline Road's other lane, so the north route stays open for residents.</p>
    ${tech('How the traffic model works', `<p><b>Point-queue link model with spillback</b>, the family of models used in evacuation studies. Each road segment has a free-flow speed, a capacity (neighbourhood 500, Skyline 800, Pine Hollow Road 1,200 cars/h) and storage (length ÷ 7.5 m per car). Cars that reach the end of a link queue there and are released at capacity, and only when the next link has room, so queues back up into the streets behind.</p>
    <p style="margin-top:6px">Departure times follow a log-normal curve (median 11 min, σ 0.6), 1.27 cars per home. Routes are shortest paths over the street graph. Both plans simulated in ${Math.round(sp.ms + we.ms)} ms.</p>`)}`;
  },
};
