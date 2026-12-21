import { S, frame, SIM } from './main.js';
import { fireArr } from './engine.js';
import { esc, clock } from './util.js';
import { quality } from './map.js';

let fps = 60, lastF = performance.now(), frames = 0;
(function tick(now) { frames++; if (now - lastF > 1000) { fps = frames * 1000 / (now - lastF); frames = 0; lastF = now; } requestAnimationFrame(tick); })(performance.now());

export function renderHood(el, first) {
  const f = frame(), st = f.stats;
  const fire = fireArr();
  const evs = SIM.events.filter(e => e.t <= S.t).slice(-16).reverse();
  const body = `
  <div class="box full"><h3>Right now</h3>
    <div class="pipe">
      <div class="st"><b>${st.raw.toLocaleString()}</b><span>raw sensor reports so far</span></div>
      <div class="st"><b>${st.solves.toLocaleString()}</b><span>assignment problems solved</span></div>
      <div class="st"><b>${f.tracks.length}</b><span>live tracks on the map</span></div>
      <div class="st"><b>${st.rejected}</b><span>false returns thrown away</span></div>
    </div>
    <div class="pipe" style="margin-top:10px">
      <div class="st"><b>${SIM.ms.toFixed(0)} ms</b><span>to re-run the whole night (961 steps) after any decision</span></div>
      <div class="st"><b>${fire.ms.toFixed(0)} ms</b><span>fire model, 65,536 cells on real terrain</span></div>
      <div class="st"><b>${S.cov ? S.cov.ms.toFixed(0) + ' ms' : '—'}</b><span>${S.cov ? S.cov.checks.toLocaleString() + ' camera line-of-sight checks' : 'camera coverage (turn on the layer)'}</span></div>
      <div class="st"><b>${Math.round(fps)}</b><span>frames per second · graphics tier ${quality().tier}, sharpness ${quality().dpr}× (adapts to your device)</span></div>
    </div>
  </div>
  <div class="box"><h3>What makes it one system</h3>
    <p class="t2" style="margin-bottom:8px">Every number on screen is computed live in your browser, not pre-recorded. <a href="how-its-built/" style="color:var(--ink)">Full write-up with live labs →</a></p>
    <p><b>1. One night, cause and effect.</b> Everything you see comes from one simulation. Decline a suggestion or turn off auto-approve and the rest of the night changes: no escort drone means the SUV gets away; no reroute means Engine 41 drives into smoke and the fire is never held.</p>
    <p style="margin-top:8px"><b>2. Real terrain does real work.</b> The fire runs uphill on real slopes. Cameras can't see through real hills, so blind spots are computed, not drawn. Radio links need line of sight over the ridge. Even the camera feeds are rendered from the elevation data.</p>
    <p style="margin-top:8px"><b>3. Fire, grid and people are linked.</b> The fire model feeds the power grid twin, which finds that losing Line 1 would black out the hospital and suggests the switch that prevents it. The same model closes roads in the router and draws the evacuation zone.</p>
    <p style="margin-top:8px"><b>4. Memory across nights.</b> The link chart ties tonight's drone to an SUV and to a sighting three nights ago, using plates and radio signatures. No face is ever used.</p>
    <p style="margin-top:8px"><b>5. Comms that degrade gracefully.</b> When the ridge tower fails, every message finds a path: cell, then mesh hops, then satellite. You can see the route each one took.</p>
  </div>
  <div class="box"><h3>Live event stream</h3>
    <div class="log">${evs.map(e => `<div><span class="h">${clock(e.t)}</span> <span class="${e.sev === 'ok' ? 'ok' : e.sev === 'crit' ? 'bad' : 'k'}">${e.kind}</span> ${esc(e.text)}</div>`).join('') || '<span class="h">waiting for the first event…</span>'}</div>
  </div>
  <div class="box"><h3>How the pieces work</h3>
    <p><b>Tracking.</b> One Kalman filter per track (constant-velocity model, 4×4 covariance). Each scan, reports are assigned to tracks globally with the Hungarian algorithm on Mahalanobis distance, gated at χ² 99.9 %. That is what keeps three crossing drones from swapping names. Score = 1 − product of each sensor kind's miss rate.</p>
    <p style="margin-top:8px"><b>Pilot fix.</b> Time difference of arrival at three GPS-timed receivers, solved by Gauss-Newton least squares, with the error ellipse from (JᵀJ)⁻¹σ².</p>
    <p style="margin-top:8px"><b>Satellites.</b> Kepler orbits with J2 drift, rotated into Earth-fixed coordinates by sidereal time. The fire is only detected when a heat sensor is actually overhead.</p>
    <p style="margin-top:8px"><b>Fire odds.</b> ${S.ens ? S.ens.n + ' forecast runs in ' + (S.ens.ms / 1000).toFixed(1) + ' s on a ' + esc(S.ens.how) : '100 forecast runs on a background thread'}, each with different wind and dryness. The share of runs that burn a cell is its probability.</p>
    <p style="margin-top:8px"><b>Evacuation.</b> 916 cars, point-queue traffic model with road capacities and spillback, two route plans compared before the order goes out.</p>
    <p style="margin-top:8px"><b>Fire.</b> Shortest-path search over 91 m cells where each step costs distance divided by spread rate (fuel × e^(2.4 × slope) × e^(0.075 × wind × cos θ)). One pass gives every isochrone and every ETA.</p>
    <p style="margin-top:8px"><b>Routing.</b> Dijkstra on the road graph. A road counts as closed if the fire reaches it less than 15 minutes after the crew would.</p>
    <p style="margin-top:8px"><b>Radio.</b> Line of sight over the terrain with earth curvature, then cheapest path through relays to the ops center.</p>
  </div>
  <div class="box"><h3>Real, synthetic, simulated</h3>
    <p><b>Real:</b> the elevation data (public terrain tiles of a stretch of coast) and every algorithm above, running in your browser.</p>
    <p style="margin-top:8px"><b>Synthetic:</b> the county, its names, people, plates and the night's events. Camera feeds are rendered, not recorded.</p>
    <p style="margin-top:8px"><b>Simulated:</b> the satellites (fictional, on real orbital physics), county dispatch, the Sheriff and the utility. In a real deployment these are integrations.</p>
    <p style="margin-top:8px"><b>Privacy:</b> faces are only matched against ${3} consented staff. Everyone else is masked, never identified, and every unmask is logged with a reason.</p>
    <p style="margin-top:8px"><b>Security:</b> strict content security policy, no third-party code, every action in an append-only log, evidence sealed with SHA-256 hash chains. Role checks run in your browser here; in production the server enforces them.</p>
  </div>`;
  const html = `<div class="hh"><h2>Under the hood</h2><span class="t2">${clock(S.t)}</span><span class="sp"></span><button class="ghost" id="hx">Close</button></div><div class="hb">${body}</div>`;
  if (first || !el.querySelector('.hb')) { el.innerHTML = html; el.querySelector('#hx').onclick = () => { el.hidden = true; document.querySelector('#hoodb').classList.remove('on'); }; }
  else { const hb = el.querySelector('.hb'); const st2 = hb.scrollTop; hb.innerHTML = body; hb.scrollTop = st2; el.querySelector('.hh .t2').textContent = clock(S.t); }
}
