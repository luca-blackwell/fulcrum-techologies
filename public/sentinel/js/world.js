// Calder County: a fictional stretch of the California coast laid over real
// terrain. Every place, person, plate and device here is made up.
// Coordinates are km from the map centre: x east, y north.

export const COUNTY = 'Calder County';

export const PLACES = [
  { id: 'plant', name: 'Coastline Energy Center', short: 'Power plant', p: [-4.4, -1.6], kind: 'plant' },
  { id: 'port', name: 'Port of Calder', short: 'Port', p: [-8.6, 3.4], kind: 'port' },
  { id: 'town', name: 'Calder', short: 'Calder', p: [-4.6, 1.3], kind: 'town', pop: 11800 },
  { id: 'pine', name: 'Pine Hollow', short: 'Pine Hollow', p: [2.0, -2.8], kind: 'town', pop: 1860, homes: 712 },
  { id: 'valley', name: 'Valley East', short: 'Valley East', p: [5.6, 0.8], kind: 'town', pop: 4380 },
  { id: 'hosp', name: 'Calder Valley Hospital', short: 'Hospital', p: [5.9, 1.2], kind: 'hospital' },
  { id: 'eoc', name: 'Operations center', short: 'Ops center', p: [-4.3, 0.9], kind: 'eoc' },
  { id: 'st41', name: 'Fire Station 41', short: 'Station 41', p: [5.4, 2.0], kind: 'station' },
  { id: 'st17', name: 'Fire Station 17', short: 'Station 17', p: [-4.3, 0.6], kind: 'station' },
];
export const place = id => PLACES.find(p => p.id === id);

// Plant fence (closed polygon) and its gates.
export const FENCE = [[-4.86, -1.3], [-4.0, -1.3], [-4.0, -1.92], [-4.86, -1.92]];
export const GATES = [{ id: 'g1', name: 'Gate 1', p: [-4.43, -1.3] }, { id: 'g2', name: 'Gate 2', p: [-4.0, -1.6] }];

// Road network. Shared vertices are junctions.
export const ROADS = [
  { id: 'hwy1', name: 'Coast Highway', pts: [[-7.8, 4.2], [-6.5, 3.2], [-5.3, 2.0], [-4.3, 0.6], [-3.95, -0.6], [-3.8, -1.6], [-3.73, -2.3], [-3.7, -2.6], [-3.5, -4.5], [-3.3, -6.5], [-3.0, -8.8], [-2.6, -11.6]] },
  { id: 'plantrd', name: 'Plant access', pts: [[-3.8, -1.6], [-4.0, -1.6], [-4.3, -1.55]] },
  { id: 'ridge', name: 'Ridge Road', pts: [[-4.3, 0.6], [-2.6, 1.3], [-0.8, 2.4], [1.0, 3.3], [2.7, 4.0], [4.6, 4.6], [8.0, 5.6], [11.6, 6.4]] },
  { id: 'pine', name: 'Pine Hollow Road', pts: [[-3.7, -2.6], [-1.6, -2.3], [0.4, -2.6], [2.0, -2.8], [3.4, -3.1], [5.0, -2.9], [6.6, -2.1], [7.0, -1.5]] },
  { id: 'valley', name: 'Valley Road', pts: [[4.6, 4.6], [5.4, 2.0], [6.4, -0.4], [7.0, -1.5], [8.2, -4.0], [9.6, -7.5], [10.8, -11.6]] },
  { id: 'skyline', name: 'Skyline Road', pts: [[1.0, 3.3], [2.0, 1.6], [2.2, 0.2], [1.6, -1.2], [1.4, -2.0], [2.0, -2.8]] },
  { id: 'port', name: 'Harbor Road', pts: [[-8.6, 3.4], [-7.8, 4.2]] },
];

// Power grid digital twin.
export const GRID = {
  nodes: [
    { id: 'gen', name: 'Coastline Energy Center', p: [-4.4, -1.6], kind: 'gen', mw: 420 },
    { id: 'ssn', name: 'Calder North Substation', p: [-4.0, 0.4], kind: 'sub' },
    { id: 'ssr', name: 'Ridge Substation', p: [1.6, -1.2], kind: 'sub' },
    { id: 'ts4', name: 'Tie switch TS-4', p: [1.3, 0.2], kind: 'switch' },
  ],
  lines: [
    { id: 'L1', name: 'Line 1 · 115 kV', from: 'gen', to: 'ssr', kv: 115, pts: [[-4.4, -1.6], [-2.0, -1.45], [0.0, -1.35], [1.6, -1.2]] },
    { id: 'L2', name: 'Line 2 · 115 kV', from: 'gen', to: 'ssn', kv: 115, pts: [[-4.4, -1.6], [-4.0, 0.4]] },
    { id: 'L3', name: 'Tie line · 60 kV', from: 'ssn', to: 'ssr', kv: 60, pts: [[-4.0, 0.4], [-1.0, 1.0], [1.3, 0.2], [1.6, -1.2]], tie: 'ts4' },
    { id: 'F1', name: 'Feeder R1 · Pine Hollow', from: 'ssr', kv: 12, pts: [[1.6, -1.2], [1.5, -2.0], [2.0, -2.8]], load: 'pine', customers: 1860 },
    { id: 'F2', name: 'Feeder R2 · Valley East', from: 'ssr', kv: 12, pts: [[1.6, -1.2], [3.2, 0.0], [5.6, 0.8]], load: 'valley', customers: 4380, critical: 'Calder Valley Hospital, water pump station 3' },
    { id: 'F3', name: 'Feeder N1 · Calder', from: 'ssn', kv: 12, pts: [[-4.0, 0.4], [-4.6, 1.3]], load: 'town', customers: 11800 },
  ],
};

// Sensors and infrastructure. agl = mount height above ground (m).
export const DEVICES = [
  { id: 'RDR-1', kind: 'radar', name: 'Counter-drone radar', p: [-4.45, -1.5], agl: 18, range: 4.2, fw: '4.12.0', link: 'fiber', site: 'plant' },
  { id: 'RDR-2', kind: 'radar', name: 'Harbor surface radar', p: [-8.2, 3.7], agl: 22, range: 9, fw: '4.12.0', link: 'fiber', site: 'port' },
  { id: 'RF-1', kind: 'rf', name: 'RF timing receiver', p: [-4.62, -1.42], agl: 12, range: 3.4, fw: '2.8.3', link: 'fiber', site: 'plant' },
  { id: 'RF-2', kind: 'rf', name: 'RF timing receiver', p: [-4.0, 0.95], agl: 30, range: 4.5, fw: '2.8.3', link: 'cell', site: 'town' },
  { id: 'RF-3', kind: 'rf', name: 'RF timing receiver', p: [-3.05, -3.35], agl: 10, range: 4.0, fw: '2.8.3', link: 'mesh', site: 'plant' },
  { id: 'C-1', kind: 'cam', name: 'Plant west fence · thermal', p: [-4.84, -1.6], agl: 9, range: 1.4, fw: '6.1.4', link: 'fiber', site: 'plant', look: 270 },
  { id: 'C-3', kind: 'cam', name: 'Plant north fence · PTZ thermal', p: [-4.6, -1.32], agl: 12, range: 2.6, fw: '6.1.4', link: 'fiber', site: 'plant', look: 300, ptz: true },
  { id: 'C-4', kind: 'cam', name: 'Plant south yard · thermal', p: [-4.4, -1.9], agl: 9, range: 1.4, fw: '6.1.2', link: 'fiber', site: 'plant', look: 180, outdated: true },
  { id: 'C-5', kind: 'cam', name: 'Control building door · face check', p: [-4.359, -1.795], agl: 3, range: 0.05, fw: '6.1.4', link: 'fiber', site: 'plant', look: 185, door: true },
  { id: 'C-7', kind: 'cam', name: 'Gate 2 approach · plate reader', p: [-3.77, -1.98], agl: 6, range: 1.1, fw: '6.1.4', link: 'fiber', site: 'plant', look: 172, alpr: true },
  { id: 'C-9', kind: 'cam', name: 'Coast Hwy at Calder · plate reader', p: [-4.12, 0.1], agl: 7, range: 0.6, fw: '6.0.9', link: 'cell', site: 'town', look: 200, alpr: true },
  { id: 'C-12', kind: 'cam', name: 'Ridge lookout · thermal + visible', p: [2.7, -0.5], agl: 15, range: 14, fw: '6.1.4', link: 'mesh', site: 'ridge', look: 150, ptz: true },
  { id: 'C-14', kind: 'cam', name: 'Harbor entrance', p: [-8.5, 3.2], agl: 14, range: 2.4, fw: '6.1.4', link: 'fiber', site: 'port', look: 230 },
  { id: 'WX-1', kind: 'wx', name: 'Weather mast', p: [-4.7, -1.8], agl: 10, fw: '1.4.0', link: 'fiber', site: 'plant' },
  { id: 'WX-2', kind: 'wx', name: 'Weather mast', p: [3.9, -1.9], agl: 10, fw: '1.4.0', link: 'mesh', site: 'ridge' },
  { id: 'WX-3', kind: 'wx', name: 'Weather mast', p: [6.4, -0.4], agl: 10, fw: '1.3.7', link: 'cell', site: 'valley' },
  { id: 'TWR-1', kind: 'tower', name: 'Cell site Calder', p: [-4.2, 0.0], agl: 40, range: 5.2, fw: '—', link: 'fiber', site: 'town' },
  { id: 'TWR-2', kind: 'tower', name: 'Cell site Valley', p: [6.0, 2.0], agl: 40, range: 5.0, fw: '—', link: 'fiber', site: 'valley' },
  { id: 'TWR-3', kind: 'tower', name: 'Cell site Ridge', p: [3.9, -1.9], agl: 35, range: 4.6, fw: '—', link: 'microwave', site: 'ridge' },
  { id: 'MR-1', kind: 'relay', name: 'Mesh relay (solar)', p: [2.7, -0.5], agl: 8, range: 9, fw: '3.2.1', link: 'mesh', site: 'ridge' },
  { id: 'MR-2', kind: 'relay', name: 'Mesh relay (solar)', p: [-0.1, -1.1], agl: 8, range: 9, fw: '3.2.1', link: 'mesh', site: 'ridge' },
  { id: 'MR-3', kind: 'relay', name: 'Mesh relay (solar)', p: [1.0, 3.3], agl: 8, range: 9, fw: '3.2.0', link: 'mesh', site: 'ridge' },
  { id: 'MR-4', kind: 'relay', name: 'Mesh relay (solar)', p: [2.2, -2.3], agl: 10, range: 9, fw: '3.2.1', link: 'mesh', site: 'ridge' },
  { id: 'BASE', kind: 'relay', name: 'Ops center radio + satellite', p: [-4.3, 0.9], agl: 20, range: 12, fw: '3.2.1', link: 'fiber', site: 'town' },
];
export const device = id => DEVICES.find(d => d.id === id);

// Our own drones.
export const DRONES = [
  { id: 'D-1', name: 'Perimeter', dock: [-4.62, -1.76], speed: 0.27, model: 'Quad, thermal + zoom' },
  { id: 'D-2', name: 'Escort', dock: [-4.58, -1.8], speed: 0.4, model: 'Fixed-wing VTOL, thermal' },
  { id: 'D-3', name: 'Fire mapper', dock: [5.45, 1.92], speed: 0.33, model: 'Fixed-wing VTOL, multispectral' },
];

// Teams in the field.
export const TEAMS = [
  { id: 'BRAVO', name: 'Guard team Bravo', who: 'K. Alvarez, T. Nguyen', home: [-4.3, -1.55], speed: 0.15, kind: 'guard' },
  { id: 'E41', name: 'Engine 41', who: 'Capt. R. Dawson + 3', home: [5.4, 2.0], speed: 0.25, kind: 'fire' },
  { id: 'E17', name: 'Engine 17', who: 'Capt. L. Moreno + 3', home: [-4.3, 0.6], speed: 0.2, kind: 'fire' },
  { id: 'S12', name: 'Sheriff unit 12', who: 'Dep. A. Brooks', home: [2.7, 4.0], speed: 0.24, kind: 'police' },
];

// People who can sign in. Roles decide what each one sees and can do.
export const ROLES = [
  { id: 'officer', name: 'Maya Ortega', title: 'Watch officer', can: ['approve', 'unmask', 'export', 'cams', 'drones', 'cases', 'audit'] },
  { id: 'analyst', name: 'Jordan Park', title: 'Analyst', can: ['cams', 'drones', 'cases', 'propose'] },
  { id: 'field', name: 'Dana Hale', title: 'Plant security lead', can: ['cams', 'cases'], scope: 'plant' },
  { id: 'auditor', name: 'Sam Whitfield', title: 'Auditor', can: ['audit', 'cases', 'export'] },
];

// Consented staff badge list. The only faces the system will ever match.
export const STAFF = [
  { id: 'emp-0412', name: 'K. Alvarez', role: 'Security officer', consent: '2026-03-02' },
  { id: 'emp-0587', name: 'T. Nguyen', role: 'Security officer', consent: '2026-05-19' },
  { id: 'emp-0218', name: 'R. Patel', role: 'Control room operator', consent: '2025-11-08' },
];

// Fixed plates in the made-up visitor list.
export const VISITORS = ['7MXR418', '6TQA207', '9BKD553'];
export const SUSPECT_PLATE = '8KDV291';
