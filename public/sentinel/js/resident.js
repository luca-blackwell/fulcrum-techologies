// The page a resident opens from the evacuation alert: their zone, what to
// do, the way out and the shelters. Light, fast and readable on any phone.

import { loadTerrain } from './terrain.js';
import { run, SIM } from './engine.js';
import { zoneStatus, outline } from './opsdata.js';
import { ROADS } from './world.js';
import { SHELTER } from './evac.js';
import { esc, clock } from './util.js';

const q = new URLSearchParams(location.search);
const zid = (q.get('z') || 'PH-1').toUpperCase();
const t = Math.max(0, Math.min(240, Number(q.get('t')) || 122));
let lang = q.get('lang') === 'es' ? 'es' : 'en';

await loadTerrain();
run([]);
const z = zoneStatus(t).find(x => x.id === zid) || zoneStatus(t)[0];
const fire = outline(SIM.arr, SIM.fireMin(t));

// Map: a small SVG around the zone, north up.
const box = [-4.2, -5.0, 5.8, 3.8]; // x0, y0 (south), x1, y1 (north) in km
const W = 520, H = Math.round(W * (box[3] - box[1]) / (box[2] - box[0]));
const X = x => ((x - box[0]) / (box[2] - box[0]) * W).toFixed(1), Y = y => ((box[3] - y) / (box[3] - box[1]) * H).toFixed(1);
const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1])).join('');
const west = [[2.0, -2.8], [1.2, -2.7], [0.4, -2.6], [-1.6, -2.3], [-3.7, -2.6]];
const north = [[2.0, -2.8], [1.75, -2.467], [1.6, -2.267], [1.4, -2.0], [1.6, -1.2], [2.2, 0.2], [2.0, 1.6], [1.0, 3.3]];
const label = (p, txt, dy = -10, anchor = 'middle') => `<text x="${X(p[0])}" y="${(+Y(p[1]) + dy).toFixed(1)}" text-anchor="${anchor}">${esc(txt)}</text>`;
const r = (z.r / (box[2] - box[0])) * W;
const svg = () => `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the way out">
<style>text{font:600 15px Inter,sans-serif;fill:#333;paint-order:stroke;stroke:#f7f5ef;stroke-width:4px}</style>
${ROADS.map(rd => `<path d="${path(rd.pts)}" fill="none" stroke="#c9c3b5" stroke-width="3"/>`).join('')}
${fire.length > 2 ? `<path d="${path(fire)}Z" fill="rgba(214,58,36,.28)" stroke="#d63a24" stroke-width="2"/>` : ''}
<circle cx="${X(z.c[0])}" cy="${Y(z.c[1])}" r="${r.toFixed(1)}" fill="rgba(179,38,30,.08)" stroke="#b3261e" stroke-width="2" stroke-dasharray="6 4"/>
<path d="${path(west)}" fill="none" stroke="#1d5fd1" stroke-width="5" stroke-linecap="round"/>
<path d="${path(north)}" fill="none" stroke="#1d5fd1" stroke-width="5" stroke-linecap="round"/>
<circle cx="${X(west.at(-1)[0])}" cy="${Y(west.at(-1)[1])}" r="7" fill="#1b7a46"/><circle cx="${X(north.at(-1)[0])}" cy="${Y(north.at(-1)[1])}" r="7" fill="#1b7a46"/>
${label(west.at(-1), (lang === 'es' ? 'A ' : 'To ') + 'Calder High School', 22, 'start')}
${label(north.at(-1), lang === 'es' ? 'Refugio Valley East' : 'To Valley East shelter', -12)}
${label(z.c, (lang === 'es' ? 'Usted está aquí: ' : 'You are here: ') + z.id, -r - 8)}
${fire.length > 2 ? label([4.3, -4.6], lang === 'es' ? 'Fuego' : 'Fire', 0) : ''}
<text x="${W - 12}" y="22" text-anchor="end">N ↑</text>
</svg>`;

const T = {
  en: {
    kind: { Order: 'Evacuation order', Warning: 'Evacuation warning', Ready: 'Be ready', Clear: 'No action needed' },
    lead: { Order: 'Leave now.', Warning: 'Get ready to leave. Leave now if you need extra time.', Ready: 'Pack and plan your way out.', Clear: 'There is nothing to do right now.' },
    steps: ['Take people, pets, medicine and phone chargers.', 'Drive west on Pine Hollow Road, or north on Skyline Road.', 'Do not go east. The fire is coming from the east.', 'Go to a shelter or stay with family outside the area.'],
    out: 'Your way out', shel: 'Shelters', open: 'open all night', upd: 'Updated', zone: 'Zone',
    legend: ['Way out', 'Fire now', 'Your zone', 'Shelter'], people: 'people in this zone',
  },
  es: {
    kind: { Order: 'Orden de evacuación', Warning: 'Aviso de evacuación', Ready: 'Esté preparado', Clear: 'No hay que hacer nada' },
    lead: { Order: 'Salga ahora.', Warning: 'Prepárese para salir. Salga ya si necesita más tiempo.', Ready: 'Prepare una mochila y su ruta de salida.', Clear: 'Por ahora no hay que hacer nada.' },
    steps: ['Lleve a las personas, mascotas, medicinas y cargadores.', 'Vaya al oeste por Pine Hollow Road o al norte por Skyline Road.', 'No vaya al este. El fuego viene del este.', 'Vaya a un refugio o con familia fuera de la zona.'],
    out: 'Su ruta de salida', shel: 'Refugios', open: 'abierto toda la noche', upd: 'Actualizado', zone: 'Zona',
    legend: ['Salida', 'Fuego ahora', 'Su zona', 'Refugio'], people: 'personas en esta zona',
  },
};
function render() {
  const L = T[lang], st = z.sent ? 'Order' : z.st;
  document.documentElement.lang = lang;
  document.querySelector('#doc').innerHTML = `
  <div class="order ${st === 'Order' ? '' : st === 'Clear' ? 'calm' : 'warn'}"><small>Calder County Sheriff · ${L.zone} ${esc(z.id)}</small><h1>${L.kind[st]}: ${esc(z.name)}</h1><p>${L.lead[st]}</p></div>
  <div class="langs"><button data-l="en" class="${lang === 'en' ? 'on' : ''}">English</button><button data-l="es" class="${lang === 'es' ? 'on' : ''}">Español</button></div>
  <h2>${L.out}</h2>
  <ol class="steps">${L.steps.map((s, i) => `<li><b>${i + 1}</b><span>${esc(s)}</span></li>`).join('')}</ol>
  <h2>${lang === 'es' ? 'Mapa' : 'Map'}</h2>${svg()}
  <div class="legend"><span><i style="background:#1d5fd1"></i>${L.legend[0]}</span><span><i style="background:#d63a24"></i>${L.legend[1]}</span><span><i style="background:#b3261e;height:2px"></i>${L.legend[2]}</span><span><i style="background:#1b7a46;width:8px;height:8px;border-radius:50%"></i>${L.legend[3]}</span></div>
  <h2>${L.shel}</h2>
  <div class="shel"><b>${esc(SHELTER.west)}</b><span class="t2">West, by Pine Hollow Road · ${L.open}</span></div>
  <div class="shel"><b>${esc(SHELTER.north)}</b><span class="t2">North, by Skyline Road · ${L.open}</span></div>
  <p class="t3" style="margin-top:14px">${L.upd} ${clock(t, false)} · ${z.people.toLocaleString()} ${L.people}</p>`;
}
render();
document.addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { lang = b.dataset.l; render(); } });
