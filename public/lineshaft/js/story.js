// The six steps of the 60-second tour. tour.js shows them; this says what
// happens in each one. Every step does what a visitor could do by hand.
import { T0 } from './data.js';
import { LOTS } from './orders.js';
import { app, actions, $, machineAt } from './state.js';
import { ask, sign } from './sheet.js';
import { runTour } from './tour.js';

export const TOUR_T = T0 + 960 + 260; // Tuesday 10:20 AM, when the grinder breaks
const GRINDER = machineAt('GR'), BAD_STEEL = LOTS.findIndex((l) => l.id === 'BAR-2640');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 15000) { const t = performance.now(); while (!f() && performance.now() - t < ms) await wait(80); }

const breakGrinder = () => { app.t = TOUR_T; return actions.disrupt({ kind: 'machine', m: GRINDER }); };
// Make sure earlier steps have happened, so Back and Next always work.
async function solved() { if (!app.events.length) await breakGrinder(); await until(() => app.pending?.options || !app.pending); }
async function approved() { await solved(); if (!app.pending) return; ask(0); await wait(900); if (app.pending) sign('robert'); }

const steps = [
  {
    title: 'This factory makes water pumps', line: 'Every order has a truck waiting for it. Right now they all ship on time.', why: 'The counter shows what delays will cost this week.',
    target: () => $('#score'), enter: async () => actions.closePanel(), ms: 8000,
  },
  {
    title: 'Then the grinder breaks', line: 'It’s the only one they have. The red orders will now ship late.', why: 'Nothing is scripted. The whole week is simulated again.',
    target: () => $(innerWidth < 760 ? '#score' : '#orders'), enter: async () => { actions.closePanel(); if (!app.events.length) { breakGrinder(); await wait(1600); } }, ms: 9000,
  },
  {
    title: 'Lineshaft finds the ways out', line: 'It simulates thousands of possible weeks and shows the cheapest ones.', why: 'Each price comes from a full simulation.',
    target: () => $('#sheet'), enter: async () => { actions.closePanel(); await solved(); }, ms: 10000,
  },
  {
    title: 'A person decides', line: 'The manager asks, the director signs, and the whole factory changes plan.', why: 'Big spending always needs two people.',
    target: () => $('#score'), enter: async () => { actions.closePanel(); await approved(); }, ms: 9000,
  },
  {
    title: 'Find one bad batch of steel', line: 'Every pump made from it lights up, in the building and at customers.', why: 'Finding this on paper can take days.',
    target: () => $('#panel'), enter: async () => { await approved(); actions.openPanel('recall', { lot: BAD_STEEL }); }, ms: 9000,
  },
  {
    title: 'Try to fool the AI', line: 'A fake supplier email says to approve $400,000. It gets nowhere.', why: 'The AI can suggest. It has no power to spend.',
    target: () => $('#panel'), enter: async ({ sleep }) => { await approved(); actions.openPanel('trick'); await sleep(1500); $('#panel [data-try]')?.click(); }, ms: 10000,
  },
];

export function tour() {
  actions.reset(); app.tour = true; $('#hint').hidden = true;
  runTour({
    steps,
    outro: { ticks: ['A broken machine that cost almost nothing', 'One bad batch traced to every customer', 'An AI that can’t spend your money'] },
    onEnd: () => { app.tour = false; actions.reset(); $('#hint').hidden = false; },
  });
}
