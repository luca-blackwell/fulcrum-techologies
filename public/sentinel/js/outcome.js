// What the fire means for the company: which line it reaches first, how long
// that takes, who depends on it, and which crew is closest. Facts, no orders.
import { arrivalAlong } from './fire.js';
import { dist } from './util.js';

/** Every power line in the fire's path, the first one on top. */
export function linesAtRisk(lines, arrival, minute) {
  const behind = line => line.customers || lines.filter(l => l.from === line.to).reduce((n, l) => n + behind(l), 0);
  return lines.map(line => {
    const { min, at } = arrivalAlong(arrival, line.pts); // the minute the fire touches it, and where
    return { line, at, minutes: Math.round(min - minute), customers: behind(line) };
  }).filter(r => r.minutes < 60 && r.customers).sort((a, b) => a.minutes - b.minutes);
}

/** The crews, the closest one to that place on top. */
export const closestCrews = (teams, place) => teams.map(t => ({ id: t.id, miles: dist(t.p, place) * 0.6214 })).sort((a, b) => a.miles - b.miles);
