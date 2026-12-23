// The cities Atlas knows. Their maps have the same size, so everything else works for all.
export const CITIES = {
  // code: first word of a link. train: people a full train carries. trains: how many an hour, both ways together.
  // best: hours lost at a very good place, for the colours of the search. grid: weather.gov's name for the center.
  // guide: a poor place for a stadium, where the guide starts.
  // lon, lat: where the map's metres start, as in tools/atlas/cities.py. watch: main roads where live traffic is measured.
  atlanta: { name: 'Atlanta', code: 'stadium', train: 576, trains: 24, best: 1250, guide: [1450, -1950], grid: 'FFC/51,88', zone: 'America/New_York',
    lon: -84.41, lat: 33.795, watch: [[1845, -2978], [203, 1340], [3709, -5739], [264, -5698], [2992, 1390], [1644, -404]] },
  denver: { name: 'Denver', code: 'denver', train: 435, trains: 12, best: 850, guide: [550, -3300], grid: 'BOU/63,62', zone: 'America/Denver',
    lon: -105.019, lat: 39.762, watch: [[2018, -2948], [2543, 1273], [182, -5636], [4056, -4841], [339, -931], [4129, -2443]] },
  chicago: { name: 'Chicago', code: 'chicago', train: 640, trains: 24, best: 1150, guide: [3700, -3750], grid: 'LOT/75,73', zone: 'America/Chicago',
    lon: -87.665, lat: 41.905, watch: [[2072, -3270], [39, 522], [3292, 276], [4059, -5325], [1671, -5544], [3950, -1913]] },
};
export const HOME = 'atlanta';
export const FILES = ['roads.bin', 'places.bin', 'evening.bin'];

/** The city a link is about. */
export function cityOf(hash) {
  const word = String(hash).replace(/^#/, '').split('-')[0];
  return Object.keys(CITIES).find((k) => CITIES[k].code === word) || HOME;
}
