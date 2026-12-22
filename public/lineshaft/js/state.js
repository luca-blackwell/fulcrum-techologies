// What the screen is showing right now. The factory itself lives in app.s, a
// session from session.js, and only changes by being replaced with a new one.
import { T0, GROUPS, MACHINES } from './data.js';
import { NM } from './engine.js';
import { outRate } from './planner.js';
import { Ledger } from './ledger.js';
import { when } from './util.js';

export const $ = (s) => document.querySelector(s);
export const START = T0 + 960 + 220;                  // Tuesday 9:40 AM
export const FRIDAY = 18 * 1440 + 22 * 60 - 1;        // the last open minute of the week, on the clock

export const app = {
  s: null, t: START, playing: true, speed: 1, rush: 0, own: null, log: new Ledger(),
  showAlt: false, events: [], late: new Set(), down: new Map(), away: new Map(),
  pending: null, job: 0, tour: false, storm: false, risk: null, handled: new Set(), notes: null, undo: null, first: null, warned: false, fail: null, health: null, sel: null, card: null, hover: null,
  scene: null, gantt: null,
  get st() { return this.s.st; },
  get plan() { return this.s.plan; },
};

// Things other modules may ask main.js to do. main.js fills this in once, so
// no module has to import main.js back.
export const actions = {};

export const shown = () => (app.showAlt ? app.s.alt : app.s); // the factory on screen
export const nowWall = () => shown().st.cal.wall(app.t);
export const stamp = () => when(app.st.cal.wall(app.t));
export const lateCount = (st, plan) => st.orders.reduce((n, o, k) => n + (st.cal.end(plan.fin[k]) > o.due + 0.5), 0);

const outsideCost = ({ st, plan }) => st.ops.reduce((c, o, i) => c + (plan.mach[i] === NM ? o.unit * o.qty * outRate(o.g) : 0), 0);
export const costOf = (s) => s.plan.fees + s.spent + outsideCost(s);
export const totalCost = () => (app.showAlt ? app.s.alt.plan.fees : costOf(app.s));

export const isDown = (m) => { const u = app.down.get(m); return !!u && app.t >= u[0] && app.t < u[1]; };
export const machineAt = (id) => MACHINES.findIndex((m) => m.id === id);
export const kindOf = (m) => GROUPS[MACHINES[m].g];
