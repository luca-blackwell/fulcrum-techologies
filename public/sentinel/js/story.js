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
    text: 'Calder County at 1:52 AM, on real terrain. Sensors watch a power plant, a port and the hills.',
  },
  {
    t: 2.5, title: 'A car nobody expected', shot: [-3.8, -2.1, 2.6, 0.9, -0.9], spot: () => VEH, look: `The gray SUV on the road shoulder`,
    text: `A camera reads a plate: ${SUSPECT_PLATE}, a gray SUV that isn't on the visitor list. The system remembers it.`,
  },
  {
    t: 9, title: 'Something small over the sea', shot: [-6.4, -0.8, 6.5, 0.92, -1.2], spot: f => { const a = f.tracks.find(x => x.domain === 'air'); return a ? a.p : [-8, -0.6]; }, look: 'The red dot over the water',
    text: 'Radar sees something small over the sea. Radio receivers hear a drone remote at the same time. Two sensors agree.',
  },
  {
    t: 16.5, title: 'Three drones, not one', shot: [-6.4, -0.95, 3.4, 0.8, -1.1], panel: 'tracks', spot: f => { const a = f.tracks.filter(x => x.domain === 'air'); return a.length ? [a.reduce((s, x) => s + x.p[0], 0) / a.length, a.reduce((s, x) => s + x.p[1], 0) / a.length] : null; }, look: 'Three red tracks that cross each other',
    text: 'It is three drones, crossing paths on purpose to confuse trackers. The system keeps each one apart.',
  },
  {
    t: 21, title: 'Finding the pilot', shot: [-3.9, -2.0, 3.6, 0.6, -0.6], panel: 'tracks', spot: () => VEH, look: 'Where the pink curves cross',
    text: 'Three receivers time the remote control\'s radio. The pink curves cross on land, right next to the SUV.',
  },
  {
    t: 26, title: 'Over the fence', shot: [-4.4, -1.7, 3.2, 0.9, -0.7], spot: f => { const a = f.tracks.find(x => x.id === f.lead); return a ? a.p : [-4.4, -1.6]; }, look: 'The suggestion cards (Approve / Decline)',
    text: 'One drone crosses the fence. The other two were decoys. The system suggests what to do, and a person approves.',
  },
  {
    t: 31, title: 'Follow, don\'t chase', shot: [-4.1, -1.9, 3.6, 0.88, -0.6], spot: f => { const d = f.drones.find(x => x.id === 'D-2'); return d ? d.p : null; }, look: 'Our blue drone D-2',
    text: 'Our drone D-2 follows the intruder from a safe distance. The Sheriff gets the plate and a live position.',
  },
  {
    t: 50, title: 'The landing and the getaway', shot: [-3.9, -1.4, 5, 0.85, -0.5], spot: () => VEH, look: 'The SUV and D-2 above it',
    text: 'The drone lands by the SUV, right where the pilot is. Then the SUV drives off, with D-2 overhead.',
  },
  {
    t: 65.5, title: 'The stop', shot: [-4.1, -0.2, 4, 0.85, -0.5], spot: f => f.vehicle ? f.vehicle.p : null, look: 'The Sheriff unit and the SUV',
    text: 'A deputy stops the SUV. The drone is in the back seat. No one was identified by face.',
  },
  {
    t: 75, title: 'A hot spot, seen from space', shot: 'all', panel: 'sats', spot: () => [4.75, -4.05], look: 'The satellite path across the map',
    text: () => `At ${clock(SATPASS.t, false)} a satellite passes overhead and its heat sensor spots a hot spot on the ridge.`,
  },
  {
    t: 90, title: 'Where will the fire go?', shot: [3.2, -3.4, 8, 0.85, -0.3], panel: 'fire', spot: () => [4.75, -4.05], look: 'Orange lines = where the fire will be every 15 min', layers: { odds: true },
    text: 'A camera confirms the fire. The forecast runs 100 times. Red means the fire is likely to reach that spot.',
  },
  {
    t: 100, title: 'Keeping the hospital\'s power on', shot: [1.8, -0.8, 7.5, 0.8, -0.4], panel: 'grid', spot: () => [1.6, -1.2], look: 'Ridge Substation and the purple power lines', layers: { grid: true },
    text: 'The fire is heading for the line that powers the hospital. The system finds a switch that keeps it on.',
  },
  {
    t: 104.5, title: 'A safer road for Engine 41', shot: [3.6, -1.6, 8, 0.8, -0.3], panel: 'teams', spot: f => { const e = f.teams.find(x => x.id === 'E41'); return e ? e.p : null; }, look: 'The orange route of Engine 41',
    text: 'The fire will cut Engine 41\'s road. The system suggests a safer one.',
  },
  {
    t: 110, title: 'When the cell tower dies', shot: [2.6, -1.8, 7, 0.8, -0.3], panel: 'teams', spot: () => [3.9, -1.9], look: 'Cyan hops between radio relays', layers: { comms: true },
    text: 'A cell tower goes down. Crews switch to hilltop radio relays automatically.',
  },
  {
    t: 118, title: 'Getting 1,860 people out', shot: [0.6, -2.4, 6.5, 0.8, -0.35], panel: 'evac', spot: () => [2.0, -2.8], look: 'Yellow dots = cars leaving Pine Hollow', layers: { comms: false },
    text: () => { const s = evacRun('split'), w = evacRun('west'); return `Every one of ${s.cars} cars is simulated. Using both roads, everyone is out in ${Math.round(s.clearMin)} minutes instead of ${Math.round(w.clearMin)}.`; },
  },
  {
    t: 160, title: 'The line is cut, the lights stay on', shot: [1.8, -0.8, 7.5, 0.8, -0.4], panel: 'grid', spot: () => [1.6, -1.2], look: 'Ridge Substation stays lit', layers: { grid: true },
    text: 'The power line is cut, but the hospital stays lit thanks to the switch.',
  },
  {
    t: 190, title: 'Contained', shot: [2.6, -3.0, 7, 0.85, -0.25], panel: 'fire', spot: () => [2.0, -2.8], look: 'Engine 41 at Pine Hollow', layers: { grid: false, odds: false },
    text: () => SIM.contained ? 'Engine 41 arrives by the safer road. The fire stops short of the homes.' : 'Engine 41 never made it. The fire keeps moving toward Pine Hollow.',
  },
  {
    t: 212, title: 'Sealed', shot: 'all', panel: 'cases', spot: null, look: 'The evidence pack in Cases',
    text: 'Everything is sealed as tamper-proof evidence for the Sheriff.',
  },
  {
    t: 226, title: 'Your turn', shot: 'all', panel: 'overview', spot: null, look: 'The timeline at the bottom',
    text: 'Your turn. Drag the timeline back, turn off Auto-approve and decide differently. The night changes.',
  },
];

export const chapterAt = t => { let k = 0; for (let i = 0; i < CHAPTERS.length; i++) if (CHAPTERS[i].t <= t + 1e-6) k = i; return k; };
export const textOf = c => typeof c.text === 'function' ? c.text() : c.text;
export const readTime = c => Math.min(7, Math.max(3.5, textOf(c).split(/\s+/).length / 3.4)); // seconds

// The 60-second tour: six headline moments, one plain sentence each.
// Each step plays the real simulation from t0 to t1 while the camera holds
// on the subject, so what you see is the system running, not a recording.
export const TOUR = [
  {
    t0: 9, t1: 20, shot: [-6.4, -0.95, 3.4, 0.8, -1.1], spot: f => { const a = f.tracks.filter(x => x.domain === 'air'); return a.length ? [a.reduce((s, x) => s + x.p[0], 0) / a.length, a.reduce((s, x) => s + x.p[1], 0) / a.length] : [-7, -0.8]; },
    title: 'Drones head for the power plant',
    line: 'Radar and radio pick up three drones coming in low over the sea.',
    why: 'Two different sensors agree, so it isn\'t a bird.',
  },
  {
    t0: 19, t1: 25.5, shot: [-3.9, -2.0, 3.6, 0.6, -0.6], spot: () => VEH,
    title: 'It finds the pilot',
    line: `Timing the remote control's radio points to a gray SUV parked nearby.`,
    why: 'No faces needed. Just radio and math.',
  },
  {
    t0: 25.5, t1: 33, shot: [-4.1, -1.9, 3.6, 0.88, -0.6], spot: f => { const d = f.drones.find(x => x.id === 'D-2'); return d && d.alt > 0 ? d.p : [-4.4, -1.6]; }, props: true,
    title: 'A person approves every move',
    line: 'The system suggests sending our drone to follow. The officer approves.',
    why: 'It suggests. People decide.',
  },
  {
    t0: 72, t1: 88, shot: [1.6, -2.6, 12, 0.7, -0.35], spot: () => [4.75, -4.05],
    title: 'A fire, seen from space',
    line: 'A passing satellite spots a hot spot on the ridge before anyone calls it in.',
    why: 'Minutes earlier means a much smaller fire.',
  },
  {
    t0: 90, t1: 104, shot: [3.2, -3.4, 8, 0.85, -0.3], spot: () => [4.75, -4.05], layers: { odds: true },
    title: 'It predicts where the fire goes',
    line: 'The forecast runs 100 times on the real hills. Red is where it will likely spread.',
    why: 'Crews go where they will actually matter.',
  },
  {
    t0: 118, t1: 175, shot: [0.6, -2.4, 6.5, 0.8, -0.35], spot: () => [2.0, -2.8], layers: { odds: false },
    title: 'Everyone gets out in time',
    line: () => `It plans the evacuation. Every one of ${evacRun('split').cars} cars is simulated, using both roads out.`,
    why: () => `Everyone is out in ${Math.round(evacRun('split').clearMin)} minutes instead of ${Math.round(evacRun('west').clearMin)}.`,
  },
];
export const TOUR_STEP_MS = 8000;
export const val = v => typeof v === 'function' ? v() : v;
