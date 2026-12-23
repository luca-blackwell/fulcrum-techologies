// What happens in the factory while the guide talks. Her words are in
// guide/script.json. Everything here is something a visitor could do by hand.
import { T0 } from './data.js';
import { LOTS } from './orders.js';
import { app, actions, $, machineAt } from './state.js';
import { ask, sign } from './sheet.js';

export const TOUR_T = T0 + 960 + 260; // Tuesday 10:20 AM, when the grinder breaks
const GRINDER = machineAt('GR'), BAD_STEEL = LOTS.findIndex((l) => l.id === 'BAR-2640');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 15000) { const t = performance.now(); while (!f() && performance.now() - t < ms) await wait(80); }

// Going back a step puts the factory back too.
const fine = () => { actions.closePanel(); if (app.events.length) actions.reset(); };
const broken = () => { actions.closePanel(); if (app.pending) return; fine(); app.t = TOUR_T; actions.disrupt({ kind: 'machine', m: GRINDER }); };
const solved = () => until(() => app.pending?.options || !app.pending);

// The ways out stay hidden until she gets to them.
export const sheet = (on) => document.body.classList.toggle('no-sheet', !on);

export const stage = {
  what: [
    { enter: fine },
    { enter: fine, point: () => $('#score') },
  ],
  problem: [
    { async enter({ sleep }) { sheet(false); broken(); await sleep(900); }, point: () => $('#labels .bad'), round: 220 },
    { enter: () => { sheet(false); broken(); }, point: () => $('#score') },
  ],
  does: [{ async enter() { broken(); await solved(); sheet(true); }, point: () => $('#sheet') }],
  decide: [{
    async enter({ sleep }) { broken(); await solved(); sheet(true); if (app.pending && !$('[data-sign=robert]')) { ask(0); await sleep(300); } $('[data-sign=robert]')?.scrollIntoView({ block: 'nearest' }); },
    point: () => $('[data-sign=robert]'),
    wait: { done: () => !app.pending, press: () => sign('robert') },
  }],
  result: [
    { async enter({ sleep }) { actions.closePanel(); await sleep(500); }, point: () => $('#score') },
    { async enter({ sleep }) { actions.openPanel('inbox', { out: true }); await sleep(300); }, point: () => $('#panel') },
    { async enter({ sleep }) { actions.openPanel('recall', { lot: BAD_STEEL }); await sleep(300); }, point: () => $('#panel') },
  ],
  yours: [{ enter: () => actions.closePanel() }],
};
