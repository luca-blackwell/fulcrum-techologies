// The guided story: the night told in short chapters, in plain words.
// Each chapter says what is happening, why it matters, where to look on the
// map, and moves the camera there. The playback slows down while you read.

import { SIM } from './engine.js';
import { SATPASS } from './engine.js';
import { evacRun } from './evac.js';
import { clock } from './util.js';
import { SUSPECT_PLATE } from './world.js';

const VEH = [-3.73, -2.3];

export const CHAPTERS = [
  {
    t: 0, title: 'A quiet night', shot: 'all', spot: () => [-4.4, -1.6], look: 'The power plant on the coast',
    text: 'This is Calder County at 1:52 in the morning, on real terrain. One screen watches a power plant, a port and the hills behind them. Everything you see comes from sensors: radar, cameras, radio receivers, weather masts, and our own drones on their docks.',
  },
  {
    t: 2.5, title: 'A car nobody expected', shot: [-3.8, -2.1, 2.6, 0.9, -0.9], spot: () => VEH, look: `The gray SUV on the road shoulder`,
    text: `A camera near Gate 2 reads a number plate: ${SUSPECT_PLATE}, a gray SUV pulling onto the shoulder. It isn't on tonight's visitor list. That alone is not an alarm, so the system just remembers it.`,
  },
  {
    t: 9, title: 'Something small over the sea', shot: [-6.4, -0.8, 6.5, 0.92, -1.2], spot: f => { const a = f.tracks.find(x => x.domain === 'air'); return a ? a.p : [-8, -0.6]; }, look: 'The red dot over the water',
    text: 'Radar picks up something small and low over the water, flying toward the plant. On its own it could be a bird. Then radio receivers hear a drone remote control at the same moment. Two different sensors agreeing is much harder to fake.',
  },
  {
    t: 16.5, title: 'Three drones, not one', shot: [-6.4, -0.95, 3.4, 0.8, -1.1], panel: 'tracks', spot: f => { const a = f.tracks.filter(x => x.domain === 'air'); return a.length ? [a.reduce((s, x) => s + x.p[0], 0) / a.length, a.reduce((s, x) => s + x.p[1], 0) / a.length] : null; }, look: 'Three red tracks that cross each other',
    text: 'It is three drones flying together, and their paths cross on purpose: a known trick to make tracking systems mix them up. This one predicts where each drone should be next and matches every radar blip to the right one, so their names never swap. The ring around each drone shows how sure it is.',
  },
  {
    t: 21, title: 'Finding the pilot', shot: [-3.9, -2.0, 3.6, 0.6, -0.6], panel: 'tracks', spot: () => VEH, look: 'Where the pink curves cross',
    text: 'Drones are flown by remote control, and a remote control sends radio. Three receivers stamp the exact moment each burst arrives. Radio travels 300 m in a millionth of a second, so those tiny gaps say where it came from. Each gap draws a curve; the curves cross on land, right next to that SUV.',
  },
  {
    t: 26, title: 'Over the fence', shot: [-4.4, -1.7, 3.2, 0.9, -0.7], spot: f => { const a = f.tracks.find(x => x.id === f.lead); return a ? a.p : [-4.4, -1.6]; }, look: 'The suggestion cards (Approve / Decline)',
    text: 'One drone flies over the plant fence into no-fly airspace. The other two stay outside: they were decoys. A case opens, and the system suggests two moves. It never acts on its own. A person approves each one (here, the watch officer approves after a few seconds).',
  },
  {
    t: 31, title: 'Follow, don\'t chase', shot: [-4.1, -1.9, 3.6, 0.88, -0.6], spot: f => { const d = f.drones.find(x => x.id === 'D-2'); return d ? d.p : null; }, look: 'Our blue drone D-2',
    text: 'Our drone D-2 takes off and follows the intruder from a safe distance, filming. Guards hold Gate 2. The Sheriff gets the plate, the photos and a live position, so a deputy can head over without anyone chasing anything.',
  },
  {
    t: 50, title: 'The landing and the getaway', shot: [-3.9, -1.4, 5, 0.85, -0.5], spot: () => VEH, look: 'The SUV and D-2 above it',
    text: 'The intruder lands next to the SUV. Radar loses it, which is itself a clue: it landed exactly where the pilot is. A few minutes later the SUV drives off north, with D-2 overhead the whole way.',
  },
  {
    t: 65.5, title: 'The stop', shot: [-4.1, -0.2, 4, 0.85, -0.5], spot: f => f.vehicle ? f.vehicle.p : null, look: 'The Sheriff unit and the SUV',
    text: 'The deputy stops the SUV on the Coast Highway. A drone and its remote control are in the back seat. The case is handed to the Sheriff with all its evidence. At no point did the system identify anyone by their face.',
  },
  {
    t: 75, title: 'A hot spot, seen from space', shot: 'all', panel: 'sats', spot: () => [4.75, -4.05], look: 'The satellite path across the map',
    text: () => `Satellites don't hover: each one circles the Earth about every 100 minutes. The system computes exactly when each will be overhead. At ${clock(SATPASS.t, false)}, ${SATPASS.sat.name} passes almost straight above the county and its heat sensor sees a hot spot on the ridge. Its pixels are 375 m wide, so a camera is sent to check.`,
  },
  {
    t: 90, title: 'Where will the fire go?', shot: [3.2, -3.4, 8, 0.85, -0.3], panel: 'fire', spot: () => [4.75, -4.05], look: 'Orange lines = where the fire will be every 15 min', layers: { odds: true },
    text: 'The ridge camera confirms flames. The model works out when the fire would reach every patch of ground: faster uphill, with the wind, through dry brush. Because tonight\'s wind is uncertain, it runs the forecast 100 times with slightly different wind. The colours show the odds of fire reaching each spot by 3:25 AM: red in most runs, yellow in only a few.',
  },
  {
    t: 100, title: 'Keeping the hospital\'s power on', shot: [1.8, -0.8, 7.5, 0.8, -0.4], panel: 'grid', spot: () => [1.6, -1.2], look: 'Ridge Substation and the purple power lines', layers: { grid: true },
    text: 'The fire is heading for Line 1, the power line that feeds the hospital\'s substation. If the utility has to cut it, 4,380 homes and Calder Valley Hospital go dark. The system finds a switch (TS-4) that feeds the substation from the north instead, and suggests closing it in advance.',
  },
  {
    t: 104.5, title: 'A safer road for Engine 41', shot: [3.6, -1.6, 8, 0.8, -0.3], panel: 'teams', spot: f => { const e = f.teams.find(x => x.id === 'E41'); return e ? e.p : null; }, look: 'The orange route of Engine 41',
    text: 'Engine 41 was sent to Pine Hollow on Pine Hollow Road. The system compares the truck\'s arrival time with the fire\'s arrival on every stretch of road, and sees the fire cutting that road minutes after the truck would pass. It suggests Skyline Road, which stays clear for over an hour.',
  },
  {
    t: 110, title: 'When the cell tower dies', shot: [2.6, -1.8, 7, 0.8, -0.3], panel: 'teams', spot: () => [3.9, -1.9], look: 'Cyan hops between radio relays', layers: { comms: true },
    text: 'The ridge cell tower loses power. Crews near the fire would normally lose contact. Instead their tablets switch to radio relays on the hills, hopping from one to the next only where the real terrain gives a clear line of sight, with satellite as the last resort.',
  },
  {
    t: 118, title: 'Getting 1,860 people out', shot: [0.6, -2.4, 6.5, 0.8, -0.35], panel: 'evac', spot: () => [2.0, -2.8], look: 'Yellow dots = cars leaving Pine Hollow', layers: { comms: false },
    text: () => { const s = evacRun('split'), w = evacRun('west'); return `Before anyone is told to leave, the system plays out the evacuation car by car: ${s.cars} cars, each household leaving when it's ready, each road only able to pass so many cars a minute. Using both roads out, everyone is clear in ${Math.round(s.clearMin)} minutes; with one road it would take ${Math.round(w.clearMin)}. The order goes out.`; },
  },
  {
    t: 160, title: 'The line is cut, the lights stay on', shot: [1.8, -0.8, 7.5, 0.8, -0.4], panel: 'grid', spot: () => [1.6, -1.2], look: 'Ridge Substation stays lit', layers: { grid: true },
    text: 'The utility cuts Line 1 ahead of the fire, as expected. Because the switch was closed an hour earlier, Ridge Substation keeps power from the north. The hospital never notices.',
  },
  {
    t: 190, title: 'Contained', shot: [2.6, -3.0, 7, 0.85, -0.25], panel: 'fire', spot: () => [2.0, -2.8], look: 'Engine 41 at Pine Hollow', layers: { grid: false, odds: false },
    text: () => SIM.contained ? 'Engine 41 reaches Pine Hollow by Skyline Road. With both engines in place, the fire stops at Skyline Road, short of the homes.' : 'Engine 41 never made it. Without both engines in place, the fire keeps moving toward Pine Hollow.',
  },
  {
    t: 212, title: 'Sealed', shot: 'all', panel: 'cases', spot: null, look: 'The evidence pack in Cases',
    text: 'Both cases close. Every video clip, track, decision and approval is sealed in order with a chain of fingerprints (hashes). Change one byte and the chain breaks, so the Sheriff and the insurer can trust it.',
  },
  {
    t: 226, title: 'Your turn', shot: 'all', panel: 'overview', spot: null, look: 'The timeline at the bottom',
    text: 'That was the night. Now drag the timeline back, turn off Auto-approve and decide differently: decline the reroute, or never close the switch. The whole night is recomputed from your decisions, and the outcome changes.',
  },
];

export const chapterAt = t => { let k = 0; for (let i = 0; i < CHAPTERS.length; i++) if (CHAPTERS[i].t <= t + 1e-6) k = i; return k; };
export const textOf = c => typeof c.text === 'function' ? c.text() : c.text;
export const readTime = c => Math.min(11, Math.max(5, textOf(c).split(/\s+/).length / 3.6)); // seconds
