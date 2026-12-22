// The factory: Brightwater Pumps, Dayton, Ohio. Fictional, but it adds up.
// Times are minutes, money is dollars, floor positions are metres.
export const COMPANY = { name: 'Brightwater Pumps', city: 'Dayton, Ohio', people: 28 };

// Kinds of machine. `run` is minutes per pump, `setup` the changeover to a new
// job, `same` the shorter changeover when the last job was the same model.
// `repair` is a normal fix in hours; `rush` what it costs to fix it fast.
export const GROUPS = [
  { id: 'saw', name: 'Saw', does: 'Cuts steel bar into pump shafts', skill: 0, run: 5, setup: 15, same: 5, repair: 26, rushH: 6, rush: 3200, out: 9 },
  { id: 'lathe', name: 'Lathe', does: 'Turns shafts to size', skill: 0, run: 19, setup: 35, same: 10, repair: 44, rushH: 10, rush: 7400, out: 21 },
  { id: 'grind', name: 'Grinder', does: 'Finishes shafts to a hair’s width', skill: 0, run: 9, setup: 30, same: 10, repair: 49, rushH: 12, rush: 8600, out: 14 },
  { id: 'mill', name: 'Housing mill', does: 'Machines the cast iron pump body', skill: 0, run: 29, setup: 40, same: 12, repair: 52, rushH: 12, rush: 9200, out: 34 },
  { id: 'drill', name: 'Drill', does: 'Drills and taps the pump body', skill: 0, run: 8, setup: 20, same: 8, repair: 31, rushH: 8, rush: 4100, out: 12 },
  { id: 'wash', name: 'Washer', does: 'Cleans parts before assembly', skill: 1, run: 4.5, setup: 5, same: 5, repair: 23, rushH: 6, rush: 2400, out: 7 },
  { id: 'mill5', name: 'Impeller mill', does: 'Cuts the spinning blades that move the water', skill: 0, run: 18, setup: 45, same: 12, repair: 60, rushH: 14, rush: 11800, out: 30 },
  { id: 'bal', name: 'Balancer', does: 'Balances each impeller so it runs smoothly', skill: 1, run: 6, setup: 15, same: 5, repair: 34, rushH: 8, rush: 4800, out: 10 },
  { id: 'asm', name: 'Assembly bench', does: 'Puts the pump together', skill: 2, run: 26, setup: 15, same: 8, repair: 21, rushH: 5, rush: 1900, out: 30 },
  { id: 'test', name: 'Pressure test', does: 'Runs every pump under pressure', skill: 1, run: 15, setup: 12, same: 6, repair: 39, rushH: 9, rush: 6900, out: 24 },
  { id: 'paint', name: 'Paint booth', does: 'Primes and paints', skill: 1, run: 8, setup: 25, same: 6, repair: 36, rushH: 8, rush: 5200, out: 11 },
  { id: 'pack', name: 'Packing', does: 'Crates and labels for the truck', skill: 1, run: 5.5, setup: 8, same: 6, repair: 18, rushH: 4, rush: 1500, out: 8 },
];
export const G = Object.fromEntries(GROUPS.map((g, i) => [g.id, i]));

// Machines on the floor. x runs from receiving (left) to shipping (right).
const M = (id, g, n, x, z) => ({ id, g: G[g], name: GROUPS[G[g]].name + (n ? ' ' + n : ''), x, z });
export const MACHINES = [
  M('SAW', 'saw', 0, -25, -11),
  M('L1', 'lathe', 1, -17.5, -13), M('L2', 'lathe', 2, -17.5, -7.5),
  M('GR', 'grind', 0, -9.5, -11),
  M('M1', 'mill', 1, -24, -1.5), M('M2', 'mill', 2, -24, 4), M('M3', 'mill', 3, -17, 1),
  M('DR', 'drill', 0, -10, -2), M('WA', 'wash', 0, -9.5, 4),
  M('I1', 'mill5', 1, -24, 11), M('I2', 'mill5', 2, -16.5, 11),
  M('BA', 'bal', 0, -9.5, 11),
  M('A1', 'asm', 1, 0, -8), M('A2', 'asm', 2, 0, 0), M('A3', 'asm', 3, 0, 8),
  M('T1', 'test', 1, 9, -5), M('T2', 'test', 2, 9, 4),
  M('PT', 'paint', 0, 17, -5), M('PK', 'pack', 0, 17, 5),
];

export const SKILLS = ['Machinist', 'Technician', 'Assembler'];
// Every seat is one person on days and one on evenings.
export const SEATS = [
  [0, 'Marcus Reed', 'Tasha Monroe'], [0, 'Elena Vasquez', 'Greg Lindqvist'], [0, 'Tom Becker', 'Priya Nair'],
  [0, 'Ray Douglas', 'Hannah Cole'], [0, 'Luis Ortega', 'Ben Sawyer'], [0, 'Kim Tran', 'Omar Haddad'], [0, 'Walt Jensen', 'Nadia Price'],
  [1, 'Joanna Webb', 'Chris Dalton'], [1, 'Sam Okafor', 'Beth Larkin'], [1, 'Derek Stone', 'Mei Chen'], [1, 'Paula Grant', 'Victor Ruiz'],
  [2, 'Angela Moore', 'Isaac Boyd'], [2, 'Frank DeLuca', 'Yuki Mori'], [2, 'Carla Jimenez', 'Dwayne Fields'],
].map(([skill, day, eve], i) => ({ i, skill, day, eve }));

export const MODELS = [
  { id: 'BW-100', name: 'BW-100', note: 'Small water pump', k: 0.78, price: 2350 },
  { id: 'BW-200', name: 'BW-200', note: 'Standard water pump', k: 1, price: 3900 },
  { id: 'BW-400', name: 'BW-400', note: 'Heavy industrial pump', k: 1.32, price: 6800 },
];

// Bought-in items and who makes them. One of each goes into every pump.
export const ITEMS = [
  { id: 'bar', name: 'Steel bar', supplier: 'Great Lakes Steel', part: 'Shaft' },
  { id: 'cast', name: 'Iron castings', supplier: 'Wabash Foundry', part: 'Housing' },
  { id: 'blank', name: 'Bronze blanks', supplier: 'Keowee Bronze', part: 'Impeller' },
  { id: 'motor', name: 'Motors', supplier: 'Allegheny Electric', part: 'Motor' },
  { id: 'seal', name: 'Seal kits', supplier: 'Tri-State Seals', part: 'Seal' },
];

// How a pump is made: three parts in parallel, then one line to the truck.
export const ROUTE = [
  { part: 'Shaft', g: 'saw', pre: [], item: 'bar' }, { part: 'Shaft', g: 'lathe', pre: [0] }, { part: 'Shaft', g: 'grind', pre: [1] },
  { part: 'Housing', g: 'mill', pre: [], item: 'cast' }, { part: 'Housing', g: 'drill', pre: [3] }, { part: 'Housing', g: 'wash', pre: [4] },
  { part: 'Impeller', g: 'mill5', pre: [], item: 'blank' }, { part: 'Impeller', g: 'bal', pre: [6] },
  { part: 'Pump', g: 'asm', pre: [2, 5, 7], item: 'motor', item2: 'seal' },
  { part: 'Pump', g: 'test', pre: [8] }, { part: 'Pump', g: 'paint', pre: [9] }, { part: 'Pump', g: 'pack', pre: [10] },
];

export const WEEK = 4800;            // open minutes in a normal week
export const PAST = 2;               // weeks of history before "this week"
export const T0 = PAST * WEEK;       // Monday 6 AM of this week, in open minutes
const DAY = 1440;

// Deliveries, sized from the orders. Two lots per item per week.
export function seedLots(orders) {
  const lots = [];
  const total = orders.reduce((s, o) => s + o.qty, 0);
  ITEMS.forEach((it, i) => {
    const n = 7, each = Math.ceil((total * 1.05) / n / 2) * 2;
    for (let k = 0; k < n; k++) {
      // First lot is already on the shelf; the rest arrive every half week.
      const wall = k === 0 ? 0 : (Math.floor((k - 1) / 2) * 7 + ((k - 1) % 2 ? 3 : 0) + (i % 2)) * DAY + (7 + i) * 60;
      lots.push({ id: `${it.id.toUpperCase().slice(0, 3)}-${2610 + k * 10 + i}`, item: i, qty: k === 0 ? Math.ceil(each * 1.5) : each, wall });
    }
  });
  return lots;
}
