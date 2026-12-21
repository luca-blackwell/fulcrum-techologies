// The guide box on the right. Three parts, always in plain words:
//  1. What this is (the whole demo in two sentences)
//  2. What's happening now (the story chapter for the current moment)
//  3. You clicked (what the thing you clicked is, what it's for, how it works)
// Every click anywhere on the page is looked up here and explained.

import { DEVICES, DRONES, TEAMS, PLACES } from './world.js';
import { esc } from './util.js';

const D = (title, what, why, how) => ({ title, what, why, how });

// ---- explanations by kind ----
export const EXPLAIN = {
  // map: moving things
  'track:air': D('Unknown drone', 'A drone that is not ours, flying near the power plant. Red means "not ours and not allowed".', 'Drones over a power plant can be used to spy on it or worse. The sooner it is spotted, the sooner someone can respond.', 'Radar sees something flying, radio receivers hear its remote control, and a camera confirms it looks like a drone. Each sensor alone can be wrong; when they agree, the "% sure" goes up. The ring around it shows how precisely we know where it is.'),
  'track:air:decoy': D('Decoy drone', 'One of the two drones that came in with the intruder but never crossed the fence.', 'Decoys try to distract operators and confuse tracking systems by flying across the real drone\'s path.', 'The tracker predicts where every drone should be next and matches each radar blip to the right one, so even when their paths cross, the names never get swapped.'),
  'track:ground': D('SUV of interest', 'A gray SUV whose number plate was read by a camera. It is not on tonight\'s visitor list.', 'It turned out to be where the drone\'s pilot was sitting.', 'Plate-reading cameras note every car near the plant. The system only flags a car when other facts point to it, here: the pilot\'s radio signal came from right next to it.'),
  'track:surface': D('Boat', 'A boat at sea, seen by the harbor radar.', 'Boats are normal near a port. Showing them lets the system rule them out quickly.', 'Ships broadcast their name and position on a transponder. When the radar blip and the transponder agree, the system knows exactly which boat it is.'),
  pilot: D('Drone pilot', 'Where the person flying the drone is standing.', 'The drone came in from the sea, which makes it look like the pilot is on a boat. Finding the real spot (on land, next to an SUV) is what lets the Sheriff stop them.', 'The remote control sends radio bursts. Three receivers note the exact moment each burst arrives. Radio travels 300 m in a millionth of a second, so tiny differences in arrival time tell where it came from. Each pink curve is one such difference; the pilot is where they cross.'),
  vehicle: D('SUV 8KDV291', 'The car the drone pilot used.', 'It is the link between the drone and a person the Sheriff can stop.', 'Cameras read its plate when it parked and when it drove off. Our drone D-2 followed it so the Sheriff always knew where it was.'),
  fire: D('The fire', 'A wildfire on the ridge east of Pine Hollow. The glowing patch is what has burned so far.', 'It is heading toward homes, a power line and a cell tower.', 'A satellite spotted the heat first, a ridge camera confirmed it, and a drone mapped the real edge. The orange lines show where the model says the fire will be every 15 minutes.'),
  'drone': D('Our drone', 'One of our own drones (blue). It lives on a charging dock and flies when someone approves it.', 'Drones can get close to see what is happening without putting a person in danger.', 'It flies itself to where it is sent, keeps a safe distance from other aircraft, streams video back, and returns to its dock when the battery runs low. You can send it somewhere or draw it a route.'),
  'team:guard': D('Guard team', 'Two security officers from the power plant, shown by the GPS in their radios.', 'They secure the gate and watch from inside the fence, without chasing anyone.', 'Their position updates live. Instructions and messages go to their tablets.'),
  'team:fire': D('Fire engine', 'A county fire engine and its crew, shown by GPS.', 'They protect homes and stop the fire from spreading.', 'The system plans their route around roads the fire will cut, and keeps them in contact even when a cell tower goes down.'),
  'team:police': D('Sheriff unit', 'A Sheriff\'s deputy in a patrol car, shown by GPS.', 'Only the Sheriff can stop and question people. The system just gives them what they need.', 'Once the watch officer approves sharing, the deputy gets the plate, photos and a live position of the SUV.'),
  // devices
  'dev:radar': D('Radar', 'A radar that sweeps the sky (or the sea) and sees anything that moves, even in the dark.', 'It is the first thing to notice a drone or boat, from kilometres away.', 'It sends out radio pulses and listens for echoes. It can\'t tell a bird from a drone on its own, so its reports are checked against other sensors. The dashed yellow circle is how far it can see.'),
  'dev:rf': D('Radio receiver', 'A receiver that listens for the radio signals drones use to talk to their remote controls.', 'Almost every drone is flown by radio, so hearing that signal is a strong sign there is a drone, and it can lead to the pilot.', 'Three of these receivers have very precise clocks. Comparing when each one hears the same signal tells where it came from.'),
  'dev:cam': D('Camera', 'A security camera, some with heat vision, some that read number plates.', 'Cameras confirm what other sensors suspect, and record evidence.', 'AI on each camera boxes what it recognises: drones, people, cars, heat. Faces are blurred unless the person is staff who agreed to badge matching.'),
  'dev:wx': D('Weather mast', 'A small weather station measuring wind, gusts and humidity.', 'Wind decides where a fire goes and how fast.', 'Its live readings feed straight into the fire forecast.'),
  'dev:tower': D('Cell tower', 'A mobile phone tower that crews use to send messages and video.', 'If it goes down, crews near the fire could lose contact.', 'When a tower fails, crews\' tablets automatically switch to radio relays, and to satellite as a last resort.'),
  'dev:relay': D('Radio relay', 'A small solar-powered radio on a hilltop that passes messages along.', 'It keeps crews in contact where there is no phone signal.', 'Messages hop from relay to relay, but only between relays that can "see" each other over the real hills. The system works out the path for each message.'),
  // places
  'place:plant': D('The power plant', 'Coastline Energy Center, a power plant on the coast. The white outline is its fence.', 'It powers most of the county. The airspace above it is a no-fly zone.', 'Radar, radio receivers and cameras around the fence watch for anything that shouldn\'t be there.'),
  'place:port': D('The port', 'Port of Calder, where ships come and go.', 'Busy, but normally harmless. The system watches it so it can tell normal from unusual.', 'A harbor radar and ship transponders show every boat.'),
  'place:town': D('Town', 'A town in the county.', 'People live here. Everything the system does is ultimately to keep them safe.', 'Its streets, power and phone coverage are part of the live model.'),
  'place:hospital': D('Hospital', 'Calder Valley Hospital.', 'It must never lose power. That is why the system works so hard to keep its substation fed.', 'It is fed by Feeder R2 from Ridge Substation.'),
  'place:eoc': D('Operations center', 'Where the people using this screen sit.', 'This is the "control room" for the whole county.', ''),
  'place:station': D('Fire station', 'A fire station, where engines and a drone are based.', 'Response starts here.', ''),
  // left menu
  'panel:overview': D('Overview', 'A summary of the whole situation: open cases, what is moving, units out, fire size, power cuts, people evacuated.', 'One glance tells you whether things are calm or not.', 'Every number is computed live from the sensors and the models.'),
  'panel:tracks': D("What's moving", 'A list of everything the sensors can see moving: drones, cars, boats.', 'It shows how sure the system is about each one, and which sensors saw it.', 'This is where three crossing drones are kept apart. Open "How the tracker works" for the maths.'),
  'panel:cams': D('Cameras', 'Live video from the cameras and our drones.', 'Seeing is believing: cameras confirm what the other sensors suspect.', 'Boxes show what the AI recognises. Faces are blurred; unblurring needs a reason and is logged.'),
  'panel:drones': D('Our drones', 'Our three drones and what each is doing.', 'You can send a drone anywhere or draw it a route.', 'The system checks the route clears the hills and that the battery will last.'),
  'panel:teams': D('Crews and radio', 'Where every crew is, and how their messages get through.', 'Crews must stay in contact, especially near a fire.', 'Each message takes the best path: phone network, then hilltop radio relays, then satellite.'),
  'panel:sats': D('Satellites', 'Which satellites can see the county right now, and when the next ones come.', 'Satellites only see the county for a few minutes at a time. One of them found the fire.', 'Their positions are computed from real orbital physics.'),
  'panel:fire': D('Fire forecast', 'Where the fire will go, and when it will reach homes, roads and power lines.', 'Knowing "how long until it gets here" is what decides when to evacuate.', 'The forecast is run 100 times with slightly different wind, so it can say how likely each outcome is.'),
  'panel:evac': D('Evacuation', 'A car-by-car simulation of everyone leaving Pine Hollow.', 'It tells you how long the evacuation will take before anyone is told to leave, and which roads to use.', 'Each household leaves when it is ready, and each road can only pass so many cars a minute, so queues form realistically.'),
  'panel:grid': D('Power', 'A live model of the power lines near the fire.', 'If the fire forces a line to be cut, people and the hospital could lose power.', 'The model knows which line feeds what, so it can find a switch that keeps everyone powered.'),
  'panel:devices': D('Equipment', 'Every sensor, tower and relay, and whether it is working.', 'A sensor that is down or out of date is a blind spot.', 'Out-of-date software is flagged and can be updated from here.'),
  'panel:entities': D('Connections', 'How the system tied the drone to the SUV and to a sighting three nights ago.', 'Connecting the dots turns an alarm into a case the Sheriff can act on.', 'It links things by place, time, number plates and radio signatures. Never by face.'),
  'panel:cases': D('Cases and evidence', 'Every incident, with everything that happened, in order.', 'The Sheriff and insurers need evidence they can trust.', 'Each item is sealed with a digital fingerprint linked to the previous one, so nothing can be changed afterwards without it showing.'),
  'panel:access': D('Who did what', 'Who can do what, and a record of every action anyone took.', 'Powerful tools need accountability.', 'Try switching who is signed in (top right): each role sees and can do different things.'),
  // layers
  'layer:tracks': D('Moving things', 'Shows or hides drones, cars and boats on the map.', '', ''),
  'layer:sensors': D('Sensors', 'Shows or hides radars, cameras, radio receivers and other equipment.', '', ''),
  'layer:fire': D('Fire forecast', 'Shows the fire and the orange lines of where it will be every 15 minutes.', '', ''),
  'layer:odds': D('Fire odds', 'Colours the map by how likely the fire is to reach each spot by 3:25 AM: red in most of the 100 forecast runs, yellow in a few.', '', ''),
  'layer:wind': D('Wind', 'Shows the wind as moving streaks. The fire spreads the way the wind blows.', '', ''),
  'layer:grid': D('Power lines', 'Shows the power lines (purple) and substations.', '', ''),
  'layer:comms': D('Radio relays', 'Shows the path each crew\'s messages take through the hilltop relays.', '', ''),
  'layer:coverage': D('Camera coverage', 'Shows what the cameras can actually see (blue) and the blind spots behind hills and buildings (red hatching).', '', 'Computed from the real terrain: thousands of line-of-sight checks.'),
  'layer:airspace': D('No-fly zones', 'Shows the restricted airspace around the plant and the port.', '', ''),
  'layer:roads': D('Roads', 'Shows the road network.', '', ''),
  'layer:contours': D('Height lines', 'Shows contour lines: each line is a constant height above sea level.', '', ''),
  'view': D('Camera views', 'Jump the map to the whole county, the plant, the ridge, or a flat top-down view. You can also drag to rotate and scroll to zoom.', '', ''),
  // top and bottom bar
  role: D('Signed in as', 'Pretend to be a different person: the watch officer, an analyst, the plant\'s security lead, or an auditor.', 'Each person only sees and can do what their job needs. Try it: the auditor can\'t watch live video.', ''),
  analyst: D('Ask the analyst', 'Ask questions in plain English, like "Where did the drone come from?"', 'It answers with links to the evidence, so you can check it.', 'It can suggest actions, but never take them. A person always decides.'),
  hood: D('Under the hood', 'Live numbers on what the system is computing, and how each part works.', 'For anyone curious about the technology.', ''),
  clock: D('Clock', 'The time in the story. The night starts at 1:52 AM. The whole night plays in about 4 minutes.', '', ''),
  play: D('Play / pause', 'Plays or pauses the night.', '', ''),
  speed: D('Speed', 'Plays the night faster or slower.', '', ''),
  guideb: D('Guide', 'Turns the guided tour on or off. When on, the map moves to each important moment and slows down so you can read.', '', ''),
  timeline: D('Timeline', 'The whole night from 1:52 to 2:52 AM. Each tick is an event: red is serious, green is resolved, purple is a suggestion. Drag to jump anywhere.', 'You can go back and change a decision, and watch the rest of the night change.', ''),
  auto: D('Auto-approve', 'When on, the watch officer approves each suggestion after a few seconds, so the story plays by itself.', 'Turn it off to make the decisions yourself. Decline a suggestion and see what happens.', ''),
  reset: D('Restart', 'Starts the night again from the beginning and clears your decisions.', '', ''),
  proposal: D('Suggestion', 'The system suggests an action, with the reason.', 'The system never acts on its own: a person approves or declines every suggestion.', 'With Auto-approve on, the watch officer approves after a few seconds. Turn it off to decide yourself.'),
  feed: D('Camera feed', 'Live video, with what the AI recognises boxed.', '', 'The video is rendered from the real terrain and the scene, as the camera would see it.'),
};

export const INTRO = 'A live control room for a made-up county on the California coast. Sensors watch a power plant, a port and the hills; the system connects what they see, predicts what happens next, and suggests what to do. A person approves every action.';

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
    if (id === 'pilot') return 'pilot';
    if (id === 'veh') return 'vehicle';
    if (id === 'fire') return 'fire';
    if (id.startsWith('pl-')) { const p = PLACES.find(x => x.id === id.slice(3)); return p ? 'place:' + p.kind : null; }
    return null;
  }
  const b = t.closest('#rail button'); if (b) return 'panel:' + b.dataset.p;
  const l = t.closest('#layers button'); if (l) return l.dataset.l ? 'layer:' + l.dataset.l : 'view';
  if (t.closest('#role, .who')) return 'role';
  if (t.closest('#askb')) return 'analyst';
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
    ${e.why ? `<div class="gq"><b>Why it matters</b><p>${esc(e.why)}</p></div>` : ''}
    ${e.how ? `<div class="gq"><b>How it works</b><p>${esc(e.how)}</p></div>` : ''}`;
}
