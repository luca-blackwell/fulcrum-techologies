// The report for one game night. It is worked out here, on the reader's device, from the link alone.
import { CITIES, HOME, cityOf } from '../js/cities.js';
import { readCode, writeCode } from '../js/code.js';
import { SEATS } from '../js/core.js';
import { Engine } from '../js/engine.js';
import { FIXES, GUESSES, clock, dollars, fit, hours, minutes, nearest, num, pairs, payers, plans, readRoads, round, rush, slowest, streetOf, total, trip, withFixes } from '../js/facts.js';
import { SEALS } from '../js/seals.js';

const $ = (id) => document.getElementById(id);
const START = 'stadium-2560--900';
const NIGHTS = 12;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const sheet = []; // everything in the tables, for the download

async function json(name) {
  const r = await fetch(`../${name}`, { integrity: SEALS[name] });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
}

/** rows are lists of words; a number from 0 to 1 at the end draws a bar. */
function table(id, head, rows, best = -1) {
  const line = (cells, tag) => {
    const tr = document.createElement('tr');
    cells.forEach((c, i) => {
      const el = document.createElement(i ? tag : 'th');
      if (typeof c === 'number') {
        const bar = document.createElement('i');
        bar.style.width = `${Math.max(1, Math.min(100, c * 100))}%`;
        el.className = 'bar';
        el.append(bar);
      } else el.textContent = c;
      if (!i && tag === 'td') el.scope = 'row';
      tr.append(el);
    });
    return tr;
  };
  const top = document.createElement('thead'), body = document.createElement('tbody');
  top.append(line(head, 'th'));
  body.append(...rows.map((r) => line(r, 'td')));
  if (best >= 0) body.children[best]?.classList.add('best');
  $(id).replaceChildren(top, body);
  const title = $(id).closest('section').querySelector('h2').textContent;
  const words = (r) => r.filter((c) => typeof c !== 'number');
  const old = sheet.findIndex((t) => t[0][0] === title), part = [[title], words(head), ...rows.map(words), []];
  if (old < 0) sheet.push(part); else sheet[old] = part;
}

function map(roads, hour, at) {
  const c = $('map'), w = c.clientWidth, h = c.clientHeight, px = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d');
  c.width = w * px;
  c.height = h * px;
  g.scale(px, px);
  g.fillStyle = '#0c0e13';
  g.fillRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  // The city is taller than it is wide, so a wide page gets it on its side, as on the map.
  const side = w > h * 1.2, [cx, cy] = [2075, -2200], k = side ? Math.min(w / 9400, h / 6700) : Math.min(w / 6700, h / 9400);
  const on = ([x, y]) => (side ? [w / 2 - (y - cy) * k, h / 2 - (x - cx) * k] : [w / 2 + (x - cx) * k, h / 2 - (y - cy) * k]);
  const path = (line) => { g.beginPath(); line.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...on(p))); g.stroke(); };
  g.strokeStyle = '#39415c';
  for (const r of roads) { g.lineWidth = [3, 2.2, 1.6, 1.1, 0.8][r.cls]; path(r.line); }
  roads.forEach((r, i) => {
    const more = Math.min(1, (hour.with[i] - hour.without[i]) / 900);
    if (more < 0.08) return;
    g.strokeStyle = `rgba(255,${Math.round(130 - 90 * more)},60,${0.35 + 0.65 * more})`;
    g.lineWidth = 1.5 + 3.5 * more;
    path(r.line);
  });
  const [x, y] = on(at);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 8, 0, 7);
  g.fill();
  g.font = '600 14px Inter, system-ui, sans-serif';
  g.textAlign = x > w * 0.8 ? 'right' : 'left';
  g.shadowColor = '#0c0e13';
  g.shadowBlur = 8;
  g.fillText('Stadium', x + (g.textAlign === 'left' ? 14 : -14), y + 5);
}

function download(name) {
  // A leading = + - or @ would run as a formula in a spreadsheet.
  const cell = (c) => `"${String(c).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const text = sheet.flat().map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function describe(choice, name) {
  const list = [`${num(choice.seats ?? SEATS)} fans`, `kickoff at ${choice.later ? '8:30' : '7:30'}`, ...(choice.rain ? ['rain'] : []), ...(choice.busy ? [`${Math.round(choice.busy * 100)}% of the usual traffic`] : [])];
  for (const [k, , words] of FIXES) if (k !== 'later' && choice[k]) list.push(words);
  if (choice.closed !== undefined) list.push(`${name || 'one street'} closed`);
  return upper(list.join(', '));
}

/** Earlier nights in this tab. Someone could have edited them, so they are read like links. */
function earlier(code) {
  try {
    const list = JSON.parse(sessionStorage.getItem('atlas-tried') || '[]');
    return (Array.isArray(list) ? list : []).filter((c) => typeof c === 'string' && c !== code && readCode(c)).slice(-5);
  } catch { return []; }
}

async function main() {
  const engine = new Engine(), city = cityOf(location.hash), { name: town } = CITIES[city], data = `data/${city}`;
  $('map').ariaLabel = `Map of ${town}'s main roads. Roads with more traffic because of the game are red.`;
  const [open, names, transit, check] = await Promise.all([engine.open(city), ...['names', 'transit', 'check'].map((f) => json(`${data}/${f}.json`))]);
  const roads = readRoads(open.roads), zones = pairs(open.zones), homes = names.hoods.map(([, x, y]) => [x, y]);
  const asked = readCode(location.hash) || (city === HOME ? readCode(START) : { at: [2000, -3000], city });
  const at = [...await engine.snap(asked.at)], choice = { ...asked, at };
  if (choice.closed !== undefined && !await engine.canClose(choice.closed)) delete choice.closed;
  const code = writeCode(choice), near = (p) => names.hoods[nearest(p, homes)][0];
  const night = async (c) => total(await Promise.all(engine.evening(c)));

  const [plan, evening] = await Promise.all([engine.plan(choice), Promise.all(engine.evening(choice))]);
  const lost = total(evening), h = rush(choice), way = trip(evening, plan, choice);
  $('where').textContent = `Atlas report · ${code}`;
  $('title').textContent = `A stadium in ${town}'s ${near(at)} costs other drivers ${hours(lost)} a night.`;
  $('lead').textContent = `${describe(choice, choice.closed === undefined ? '' : streetOf(names, choice.closed))}.`;
  $('back').href = `../#${code}`;
  $('body').hidden = false;

  const stats = [[dollars(lost), 'worth of other people\'s time, every game'], ['…', 'hours on other nights, with rain or a smaller crowd'], [`${Math.round(plan.train * 100)}%`, 'of fans take the train'], [`${Math.round(way.tons)} metric tons`, 'of CO₂ from fans driving inside the map']];
  $('stats').replaceChildren(...stats.map(([a, b]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('b'), { textContent: a }), Object.assign(document.createElement('span'), { textContent: b }));
    return d;
  }));

  $('mapnote').textContent = `At ${clock(h)}, the busiest hour. Red roads carry more traffic than on a normal Friday.${innerWidth > 760 ? ' North is to the left.' : ''}`;
  map(roads, evening[h], at);
  addEventListener('resize', () => map(roads, evening[h], at));

  const top = Math.max(...evening.map((e) => e.lost), 1);
  table('byhour', ['Hour', 'Hours lost', ''], evening.map((e, i) => [clock(i), num(e.lost), e.lost / top]));
  const slow = slowest(evening[h], roads, names).slice(0, 9);
  $('streetnote').textContent = slow.length ? `Average speed at ${clock(h)}, in miles an hour, where the street gets slower.` : 'No main street gets much slower.';
  table('streets', ['Street', 'Normal', 'Game night'], slow.map((s) => [s.name, String(Math.round(s.was)), String(Math.round(s.is))]));
  const pay = payers(evening, zones, names).slice(0, 9);
  table('hoods', ['Neighborhood', 'Hours lost', ''], pay.map((p) => [p.name, num(round(p.lost)), p.lost / pay[0].lost]));

  const amb = await engine.ambulance(choice, h), slower = amb.with.map((v, i) => v - amb.without[i]);
  const corner = slower.reduce((b, v, i) => (v > slower[b] ? i : b), 0), corners = pairs(open.corners);
  const seats = choice.seats ?? SEATS, rides = plan.train >= 0.02;
  table('fans', ['', ''], [
    ['Fans on the train', num(round(seats * plan.train))],
    ...(rides ? [['Nearest station', `${transit.stations[plan.station]}, ${minutes(plan.stationWalk / 80)} on foot`], ['Time to clear that station after the game', minutes(way.queue)]] : []),
    ['Cars', num(round(plan.cars))],
    ['Average walk from the car', minutes(plan.parkWalk)],
    ['Drive out of the center after the game', `${minutes(way.drive)}, ${Math.round(way.empty)} on empty roads`],
    ['Longest extra wait for an ambulance', slower[corner] < 0.5 ? 'Under half a minute' : `${minutes(slower[corner])}, near ${near(corners[corner])}`],
  ]);

  // The rest takes longer, so it fills in as it is ready.
  const nights = (async () => {
    const all = await Promise.all(Array.from({ length: NIGHTS + 1 }, (_, n) => engine.estimate(choice, n)));
    const s = all.slice(1).map((v) => v / all[0] * lost).sort((a, b) => a - b);
    $('stats').children[1].firstChild.textContent = `${num(round(s[1]))} to ${num(round(s.at(-2)))}`;
  })();
  const fixes = (async () => {
    const list = plans(choice), costs = await Promise.all(list.map((k) => night(withFixes(choice, k))));
    const words = (keys) => keys.map((k) => FIXES.find((f) => f[0] === k)[2]).join(' and ');
    const rows = list.map((keys, i) => [keys, costs[i]]);
    const one = rows.filter(([k]) => k.length === 1).sort((a, b) => a[1] - b[1]), two = rows.filter(([k]) => k.length === 2).sort((a, b) => a[1] - b[1])[0];
    const shown = [...(two ? [[`${upper(words(two[0]))}, the best two`, two[1]]] : []), ...one.map(([k, v]) => [upper(words(k)), v]), ...(list.at(-1).length > 2 ? [['Everything together', costs.at(-1)]] : [])];
    $('fixnote').textContent = `The night runs again for every change alone and every pair, ${list.length} nights in all.`;
    table('fixes', ['Change', 'Hours lost', 'Saved'], shown.map(([k, v]) => [k, num(round(v)), `${Math.round((1 - v / lost) * 100)}%`]), two ? 0 : -1);
  })();
  const sure = (async () => {
    const got = await Promise.all(GUESSES.map(async ([name, range, low, high]) => {
      const v = await Promise.all([night({ ...choice, ...low }), night({ ...choice, ...high })]);
      return { name, range, from: Math.min(lost, ...v), to: Math.max(lost, ...v) };
    }));
    got.sort((a, b) => (b.to - b.from) - (a.to - a.from));
    const { roads: n, explained, miss } = fit(check.held);
    $('surenote').textContent = `The government counted ${num(check.used + n)} of these roads. We hid ${num(n)} of them from Atlas to check it. Its traffic explains ${Math.round(explained * 100)}% of the differences between them, and a typical road is ${Math.round(miss * 100)}% off. Some numbers behind this are our own guesses. This is how far the answer moves when each one is wrong. The first one matters most.`;
    table('sure', ['Our guess', 'If it is really', 'Hours lost'], got.map((g) => [g.name, g.range, `${num(round(g.from))} to ${num(round(g.to))}`]));
  })();
  const old = earlier(code).filter((c) => cityOf(c) === city);
  const compare = (async () => {
    $('compare').hidden = !old.length;
    if (!old.length) return;
    const rows = [[choice, lost, plan]];
    for (const c of old) {
      const o = readCode(c), p = await engine.snap(o.at);
      if (!p || (o.closed !== undefined && !await engine.canClose(o.closed))) continue;
      const it = { ...o, at: [...p] };
      rows.push([it, await night(it), await engine.plan(it)]);
    }
    const best = rows.reduce((b, r, i) => (r[1] < rows[b][1] ? i : b), 0);
    table('tried', ['Place', 'Hours lost', 'By train', 'Walk from the car'], rows.map(([c, v, p], i) => [`${near(c.at)}${i ? '' : ' (this one)'}: ${describe(c, c.closed === undefined ? '' : streetOf(names, c.closed)).toLowerCase()}`, num(round(v)), `${Math.round(p.train * 100)}%`, minutes(p.parkWalk)]), rows.length > 1 ? best : -1);
  })();
  await Promise.all([nights, fixes, sure, compare]);

  sheet.unshift([['Atlas report', code], [$('title').textContent], [$('lead').textContent], ['Simulated traffic. Not for choosing a real site.'], []]);
  $('csv').disabled = $('print').disabled = false;
  $('csv').addEventListener('click', () => download(`atlas-${code}`));
  $('print').addEventListener('click', () => print());
  document.body.dataset.done = 'yes';
}

addEventListener('hashchange', () => location.reload());
main().catch((err) => {
  console.error(err);
  $('title').textContent = 'The report stopped.';
  $('lead').textContent = 'Reloading the page may help.';
});
