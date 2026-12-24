// The guide box on the right. Three parts, always in plain words:
//  1. What this is (the whole demo in two sentences)
//  2. What's happening now (the story chapter for the current moment)
//  3. You clicked (what the thing you clicked is, what it's for, how it works)
// Every click anywhere on the page is looked up here and explained.

import { DEVICES, DRONES, TEAMS, PLACES } from './world.js';
import { esc } from './util.js';

const D = (title, what, how) => ({ title, what, how });

// ---- explanations by kind ----
export const EXPLAIN = {
  // map: moving things
  'track:air': D('Unknown drone', 'A drone that isn\'t ours, near the power plant.', 'Radar, radio and cameras all agree it\'s a drone. The ring shows how precisely we know where it is.'),
  'track:air:decoy': D('Decoy drone', 'Flew in with the intruder to confuse tracking. It never crossed the fence.', 'The tracker predicts where each drone goes next, so names never swap when paths cross.'),
  'track:ground': D('SUV of interest', 'A gray SUV not on tonight\'s visitor list.', 'A camera read its plate. The pilot\'s radio signal came from right beside it.'),
  'track:surface': D('Boat', 'A boat seen by the harbor radar.', 'Radar and the ship\'s transponder agree on which boat it is.'),
  pilot: D('Drone pilot', 'Where the person flying the drone is.', 'Three receivers time the remote\'s radio. Each pink curve is one timing gap; the pilot is where they cross.'),
  vehicle: D('SUV 8KDV291', 'The car the drone pilot used.', 'Our drone D-2 followed it so the Sheriff always knew where it was.'),
  person: D('Person at the plant', 'Someone trying to get into the power plant.', 'Their face matches nobody on the staff list. The system never says who they are, because it does not know.'),
  fire: D('The fire', 'A wildfire on the ridge. The glow is what has burned.', 'Orange lines show where it will be every 15 minutes.'),
  'drone': D('Our drone', 'One of our drones (blue). It flies only when a person approves.', 'It flies itself, avoids the hills and comes home when the battery runs low.'),
  'team:guard': D('Guard team', 'Two plant security officers, shown by GPS.', ''),
  'team:fire': D('Fire engine', 'A county fire engine, shown by GPS.', 'Its route is planned around roads the fire will cut.'),
  'team:police': D('Sheriff unit', 'A deputy in a patrol car, shown by GPS.', 'Gets the plate, photos and a live position once sharing is approved.'),
  // devices
  'dev:radar': D('Radar', 'Sees anything that moves, even in the dark.', 'The dashed circle is how far it can see.'),
  'dev:rf': D('Radio receiver', 'Listens for drone remote controls.', 'Three of them with precise clocks can locate the pilot.'),
  'dev:cam': D('Camera', 'A security camera. Some see heat, some read plates.', 'Faces are blurred unless it\'s staff who agreed to it.'),
  'dev:wx': D('Weather mast', 'Measures wind and humidity.', 'Feeds the fire forecast live.'),
  'dev:tower': D('Cell tower', 'Carries crews\' messages and video.', 'If it fails, crews switch to radio relays.'),
  'dev:relay': D('Radio relay', 'A hilltop radio that passes messages along.', 'Messages only hop between relays that can see each other over the hills.'),
  // places
  'place:plant': D('The power plant', 'The white outline is its fence. The air above is a no-fly zone.', ''),
  'place:port': D('The port', 'Where ships come and go.', ''),
  'place:town': D('Town', 'People live here.', ''),
  'place:hospital': D('Hospital', 'It must never lose power.', ''),
  'place:eoc': D('Operations center', 'Where the people using this screen sit.', ''),
  'place:station': D('Fire station', 'Where engines and a drone are based.', ''),
  // left menu
  'panel:overview': D('Overview', 'The whole situation at a glance.', ''),
  'panel:person': D('Person at the plant', 'How the system noticed them, and how the face check works.', 'Move the match line, or change who stands at the door.'),
  'panel:helpers': D('AI helpers', 'Ten smaller helpers. Open one and try it.', 'They all run in your browser. Nothing is sent anywhere.'),
  'panel:tracks': D("What's moving", 'Everything the sensors see moving, and how sure the system is.', ''),
  'panel:cams': D('Cameras', 'Live video. Boxes show what the AI recognizes.', 'Faces are blurred. Unblurring needs a reason and is logged.'),
  'panel:drones': D('Our drones', 'Send a drone anywhere or draw it a route.', ''),
  'panel:teams': D('Crews and radio', 'Where every crew is, and how their messages get through.', ''),
  'panel:sats': D('Satellites', 'Which satellites can see the county, and when.', 'Computed from real orbital physics.'),
  'panel:fire': D('Fire forecast', 'Where the fire will go and when.', 'Run 100 times with different wind to get the odds.'),
  'panel:evac': D('Evacuation traffic', 'Every evacuating car, simulated.', 'Shows how long it takes before anyone is told to leave.'),
  'panel:grid': D('Power', 'The power lines near the fire.', 'Finds a switch that keeps everyone powered.'),
  'panel:devices': D('Equipment', 'Every sensor and whether it works.', ''),
  'panel:entities': D('Connections', 'How the drone links to the SUV and an earlier sighting.', 'By place, time and plates. Never by face.'),
  'panel:cases': D('Cases and evidence', 'Every incident, in order.', 'Sealed so nothing can be changed later.'),
  'panel:access': D('Who did what', 'Roles and a record of every action.', ''),
  'panel:threats': D('Threat queue', 'Every unknown drone, ranked by risk, with the reasons.', 'Our own drones are listed but never scored.'),
  'panel:crew': D('Crew phone', "What a crew sees on their own tablet.", 'Job, safest road, radio path and messages.'),
  'panel:zones': D('Evacuation zones', 'Each neighborhood and its status: Clear, Ready, Warning or Order.', 'Set by how soon the fire could arrive.'),
  'panel:alert': D('Public alert', 'The emergency alert residents get on their phones.', 'English and Spanish, with a page that shows the way out.'),
  'panel:rules': D('Rules', 'The rule behind every suggestion.', 'Switch one off and the night replays without it.'),
  'panel:report': D('Report and export', 'How fast each step happened, and files for other tools.', 'Prints to PDF. Exports GeoJSON, KML, TAK and CAP.'),
  'layer:zones': D('Evacuation zones', 'Colored by status: green Clear, blue Ready, amber Warning, red Order.', ''),
  'layer:trails': D('Trails', 'Where every drone, crew and the SUV has been tonight.', ''),
  // layers
  'layer:tracks': D('Moving things', 'Drones, cars and boats.', ''),
  'layer:sensors': D('Sensors', 'Radars, cameras and receivers.', ''),
  'layer:fire': D('Fire forecast', 'Where the fire will be every 15 minutes.', ''),
  'layer:odds': D('Fire odds', 'Red: the fire reaches it in most of 100 forecasts.', ''),
  'layer:wind': D('Wind', 'The fire spreads the way the wind blows.', ''),
  'layer:grid': D('Power lines', 'Lines (purple) and substations.', ''),
  'layer:comms': D('Radio relays', 'The path crews\' messages take.', ''),
  'layer:coverage': D('Camera coverage', 'What cameras can see (blue) and blind spots (red).', ''),
  'layer:airspace': D('No-fly zones', 'Restricted airspace.', ''),
  'layer:roads': D('Roads', 'The road network.', ''),
  'layer:contours': D('Height lines', 'Each line is one height above sea level.', ''),
  'view': D('Camera views', 'Jump to a view. Drag to rotate, scroll to zoom.', ''),
  // top and bottom bar
  role: D('Signed in as', 'Switch who you are. Each role sees different things.', ''),
  hood: D('Under the hood', 'Live numbers on what the system is computing.', ''),
  clock: D('Clock', 'The time in the story.', ''),
  play: D('Play / pause', 'Plays or pauses the night.', ''),
  speed: D('Speed', 'Faster or slower.', ''),
  guideb: D('Story', 'Tells the night in short chapters, or stops telling it.', ''),
  timeline: D('Timeline', 'The whole night. Drag to jump anywhere.', 'Change a decision and the rest of the night changes.'),
  auto: D('Auto-approve', 'Off means you make the decisions.', ''),
  reset: D('Restart', 'Starts the night again.', ''),
  proposal: D('Suggestion', 'The system suggests, a person decides.', ''),
  feed: D('Camera feed', 'Rendered live from the real terrain.', ''),
};

export const INTRO = 'A control room for a made-up county. It watches, predicts and suggests. A person decides.';

// Work out what a click on the page was about.
export function whatWasClicked(t, f) {
  const mk = t.closest('.mk');
  if (mk) {
    const id = mk.dataset.id;
    if (id.startsWith('tr-')) {
      const tr = f.tracks.find(x => x.id === id.slice(3));
      if (!tr) return null;
      if (tr.domain === 'air') return f.lead && tr.id !== f.lead ? 'track:air:decoy' : 'track:air';
      return 'track:' + tr.domain;
    }
    if (id.startsWith('dr-')) return 'drone';
    if (id.startsWith('tm-')) { const T = TEAMS.find(x => x.id === id.slice(3)); return T ? 'team:' + T.kind : null; }
    if (id.startsWith('dv-')) { const d = DEVICES.find(x => x.id === id.slice(3)); return d ? 'dev:' + d.kind : null; }
    if (id === 'person') return 'person';
    if (id === 'pilot') return 'pilot';
    if (id === 'veh') return 'vehicle';
    if (id === 'fire') return 'fire';
    if (id.startsWith('pl-')) { const p = PLACES.find(x => x.id === id.slice(3)); return p ? 'place:' + p.kind : null; }
    return null;
  }
  const b = t.closest('#rail button'); if (b) return 'panel:' + b.dataset.p;
  const l = t.closest('#layers button'); if (l) return l.dataset.l ? 'layer:' + l.dataset.l : 'view';
  if (t.closest('#role, .who')) return 'role';
  if (t.closest('#hoodb')) return 'hood';
  if (t.closest('.clock')) return 'clock';
  if (t.closest('#play')) return 'play';
  if (t.closest('#spd')) return 'speed';
  if (t.closest('#guideb')) return 'guideb';
  if (t.closest('#track')) return 'timeline';
  if (t.closest('.auto')) return 'auto';
  if (t.closest('#reset')) return 'reset';
  if (t.closest('.prop')) return 'proposal';
  if (t.closest('canvas.feed, .feedwrap, #feed')) return 'feed';
  return undefined; // not something we explain: keep the current explanation
}

// Name to show for the specific thing (e.g. "C-7 · Gate 2 approach").
export function nameFor(t) {
  const mk = t.closest('.mk');
  if (!mk) return '';
  const id = mk.dataset.id;
  if (id.startsWith('dv-')) { const d = DEVICES.find(x => x.id === id.slice(3)); return d ? `${d.id} · ${d.name}` : ''; }
  if (id.startsWith('dr-')) { const d = DRONES.find(x => x.id === id.slice(3)); return d ? `${d.id} · ${d.name} · ${d.model}` : ''; }
  if (id.startsWith('tm-')) { const T = TEAMS.find(x => x.id === id.slice(3)); return T ? `${T.name} · ${T.who}` : ''; }
  if (id.startsWith('pl-')) { const p = PLACES.find(x => x.id === id.slice(3)); return p ? p.name : ''; }
  if (id.startsWith('tr-')) return id.slice(3);
  return '';
}

export function explainHtml(key, name) {
  const e = EXPLAIN[key];
  if (!e) return '';
  return `<h4>${esc(e.title)}${name ? `<small>${esc(name)}</small>` : ''}</h4>
    <p>${esc(e.what)}</p>
    ${e.how ? `<p class="gq">${esc(e.how)}</p>` : ''}`;
}
