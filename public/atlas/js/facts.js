// Turns the engine's answers into things people can read: streets, neighborhoods,
// the trip home, money. Used by the story, the report and the tests.
import { CITIES, HOME } from './cities.js';
import { HOURS, SEATS } from './core.js';

// Where each number comes from is on the "How it's built" page.
const DOLLARS = 21.8 * 1.52; // an hour of one car's time: per person (US DOT) times people per car
const KG_PER_KM = 0.4 / 1.60934; // EPA: 400 grams a mile
export const MPH = 2.23694;

export const FIXES = [
  ['later', 'Start an hour later', 'starting an hour later'],
  ['moreTrains', 'More trains', 'more trains'],
  ['fullCars', 'Fuller cars', 'fuller cars'],
  ['signs', 'Signs for drivers', 'signs that guide fans around jams'],
  ['linger', 'Food and music after', 'food and music after the game'],
];

export const num = (n) => Math.round(n).toLocaleString('en-US');
/** Two figures is as exact as a simulation like this can honestly be. */
export const round = (n) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.round(n / k) * k; };
export const hours = (n) => { const v = round(n); return `${num(v)} ${v === 1 ? 'hour' : 'hours'}`; };
export const minutes = (n) => { const v = Math.max(1, Math.round(n)); return `${v} ${v === 1 ? 'minute' : 'minutes'}`; };
export const total = (evening) => evening.reduce((s, h) => s + h.lost, 0);
export const pairs = (xy) => Array.from({ length: xy.length / 2 }, (_, i) => [xy[2 * i], xy[2 * i + 1]]);
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const miles = (a, b) => { const m = far(a, b) / 1609.34; return m < 0.15 ? `${num(round(far(a, b) * 3.281))} feet` : `${m.toFixed(1)} miles`; };
export const clock = (h) => (h === 8 ? 'Midnight' : `${h + 4} PM`);
/** The busiest hour, just before kickoff. */
export const rush = (choice) => (choice.later ? 3 : 2);
export const dollars = (lost) => `$${num(round(lost * DOLLARS))}`;
export const nearest = (p, list) => list.reduce((b, q, i) => (far(p, q) < far(p, list[b]) ? i : b), 0);

/** The roads in roads.bin, in order: how big, their shape in metres, and how long. */
export function readRoads(buffer) {
  const v = new DataView(buffer), m = v.getUint32(4, true);
  let o = 12 + 8 * v.getUint32(0, true);
  return Array.from({ length: m }, () => {
    const cls = v.getUint8(o + 4), k = v.getUint8(o + 6), line = [];
    const free = v.getFloat32(o + 12, true) / (v.getUint16(o + 10, true) / 3.6) + 4; // seconds when empty
    o += 16;
    for (let i = 0; i < k; i++, o += 4) line.push([v.getInt16(o, true) / 2, v.getInt16(o + 2, true) / 2]);
    return { cls, line, free, metres: line.slice(1).reduce((s, p, i) => s + far(p, line[i]), 0) };
  });
}

const middle = (line) => line[line.length >> 1];
/** 'Northside Drive Northwest' is how the map says it, not how people do. */
const spoken = (name) => name.replace(/ (Northwest|Northeast|Southwest|Southeast)$/, '').replace('Ralph David Abernathy Freeway', 'I-20').replace('Martin Luther King Junior', 'MLK');
export const streetOf = (names, road) => spoken(names.streets[names.road[road]]);

/** The road nearest to a point, among those drawn on the map. */
export function roadAt(roads, p) {
  let best = -1, bd = 160;
  roads.forEach(({ line }, i) => {
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = far(p, [a[0] + t * dx, a[1] + t * dy]);
      if (d < bd) { bd = d; best = i; }
    }
  });
  return best;
}

/** The streets where drivers lose the most time in one hour, with miles an hour before and after. */
export function slowest(hour, roads, names) {
  const by = new Map();
  roads.forEach((r, i) => {
    const name = streetOf(names, i), was = hour.speedWithout[i], is = hour.speedWith[i];
    if (!name || is > was * 0.95) return; // nameless ramps, and streets that hardly change
    const s = by.get(name) || { name, metres: 0, was: 0, is: 0, lost: 0, top: 0, at: null, roads: [] };
    const lost = hour.without[i] * (r.metres / is - r.metres / was) / 3600;
    s.metres += r.metres;
    s.was += r.metres / was;
    s.is += r.metres / is;
    s.lost += lost;
    s.roads.push(i);
    if (lost > s.top) { s.top = lost; s.at = middle(r.line); }
    by.set(name, s);
  });
  // Streets already at walking pace, or a few feet long, tell nobody anything.
  return [...by.values()].map((s) => ({ name: s.name, at: s.at, roads: s.roads, metres: s.metres, lost: s.lost, was: s.metres / s.was * MPH, is: s.metres / s.is * MPH }))
    .filter((s) => s.at && s.metres > 250 && s.was > 10 && s.is < s.was * 0.88).sort((a, b) => b.lost - a.lost);
}

/** Hours lost by neighborhood over the evening, most first. A trip counts half where it starts, half where it ends. */
export function payers(evening, zones, names) {
  const homes = names.hoods.map(([, x, y]) => [x, y]), lost = homes.map(() => 0);
  zones.forEach((z, i) => { lost[nearest(z, homes)] += evening.reduce((s, h) => s + h.who[i], 0); });
  return names.hoods.map(([name], i) => ({ name, at: homes[i], lost: lost[i] })).filter((h) => h.lost > 0).sort((a, b) => b.lost - a.lost);
}

/** How the fans get home, in minutes, and what they burn inside the map. */
export function trip(evening, plan, choice) {
  const after = evening.slice(rush(choice) + 3), sum = (k) => after.reduce((s, h) => s + h[k], 0);
  const riders = (choice.seats ?? SEATS) * plan.train, { train, trains } = CITIES[choice.city ?? HOME];
  return {
    drive: sum('driving') / plan.cars * 60,
    empty: sum('drivingEmpty') / plan.cars * 60,
    queue: riders / (train * trains * (choice.moreTrains ? 1.5 : 1)) * 60,
    tons: evening.reduce((s, h) => s + h.km, 0) * KG_PER_KM / 1000,
  };
}

/** Every single fix, every pair, and all of them. */
export function plans(choice) {
  const keys = FIXES.map((f) => f[0]).filter((k) => !choice[k]);
  const pairsOf = keys.flatMap((a, i) => keys.slice(i + 1).map((b) => [a, b]));
  return [...keys.map((k) => [k]), ...pairsOf, keys];
}

export const withFixes = (choice, keys) => ({ ...choice, ...Object.fromEntries(keys.map((k) => [k, true])) });

/** How much slower the main roads near some points are than when empty, on an ordinary Friday. Points are where the live traffic is measured. */
export function slowness(hour, roads, at) {
  let now = 0, free = 0;
  for (const i of new Set(at.map((p) => roadAt(roads, p)).filter((i) => i >= 0))) { now += roads[i].metres / hour.speedWithout[i]; free += roads[i].free; }
  return now / free;
}

/** How close Atlas comes on counted roads it was never shown. Rows are [road, cars counted, cars in Atlas]. */
export function fit(rows) {
  const mean = rows.reduce((s, r) => s + r[1], 0) / rows.length;
  const off = rows.reduce((s, r) => s + (r[1] - r[2]) ** 2, 0), vary = rows.reduce((s, r) => s + (r[1] - mean) ** 2, 0);
  const miss = rows.map((r) => Math.abs(r[1] - r[2]) / r[1]).sort((a, b) => a - b);
  return { roads: rows.length, explained: 1 - off / vary, miss: miss[miss.length >> 1] };
}

/** What happens if our own guesses are wrong. The first range is the one the federal guide asks for. */
export const GUESSES = [
  ['People in each car', '2.2 to 2.8 instead of 2.5', { perCar: 0.88 }, { perCar: 1.12 }],
  ['Fans who take the train', 'a quarter fewer, or more', { train: 0.75 }, { train: 1.25 }],
  ['Free parking spaces', '35% to 65% free instead of 50%', { spaces: 0.7 }, { spaces: 1.3 }],
];

export { HOURS };
