// Halden Ridge Power: a made-up power company with 24 made-up sites. The places
// on the map are only there so that real weather can be checked against them.
export const COMPANY = 'Halden Ridge Power';
export const SITES = [
  ['California coast', 37.4355, -122.4498, 'power plant'], ['Oregon 1', 44.6, -121.2, 'substation'], ['Oregon 2', 42.3, -122.6, 'substation'], ['Washington 1', 47.2, -120.3, 'dam'],
  ['Idaho 1', 43.3, -114.6, 'substation'], ['Montana 1', 46.4, -111.2, 'line yard'], ['Nevada 1', 39.7, -118.8, 'solar farm'], ['Nevada 2', 36.6, -115.3, 'solar farm'], ['California 2', 38.9, -120.7, 'substation'], ['California 3', 34.9, -118.5, 'wind farm'],
  ['Arizona 1', 34.3, -111.6, 'substation'], ['Utah 1', 39.6, -111.3, 'power plant'], ['Colorado 1', 39.5, -105.9, 'substation'], ['New Mexico 1', 35.3, -106.0, 'line yard'], ['Wyoming 1', 42.8, -106.7, 'wind farm'],
  ['Texas 1', 32.5, -100.6, 'wind farm'], ['Texas 2', 29.9, -96.6, 'power plant'], ['Oklahoma 1', 35.4, -98.4, 'substation'], ['Kansas 1', 38.5, -98.9, 'wind farm'], ['Minnesota 1', 45.6, -94.4, 'substation'],
  ['Michigan 1', 44.6, -84.9, 'substation'], ['Tennessee 1', 35.7, -85.0, 'dam'], ['Florida 1', 28.3, -81.9, 'power plant'], ['New York 1', 43.1, -75.4, 'substation'],
].map(([name, lat, lon, kind], i) => ({ id: i, name, lat, lon, kind }));
export const COAST = SITES[0];
