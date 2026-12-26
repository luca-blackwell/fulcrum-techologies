// What the cards say about building and training. `build` is how a full system
// is built, `train` how its network learns, and `py` a few lines of the training
// script, shortened. The scripts themselves are in tools/sentinel-models.

export const GROUPS = [
  ['live', 'Real storms and hot spots', ['feeds', 'warn', 'near', 'dive']],
  ['flight', 'The drone that follows', ['scan', 'steer', 'guard']],
  ['ai', 'AI in every part', ['steps', 'bus']],
  ['drones', 'Three drones at night', ['radar', 'doppler', 'flicker', 'sound', 'eye', 'attend', 'link', 'track', 'pilot']],
  ['fire', 'A fire nobody has called in', ['heat', 'pixels', 'sky', 'smoke', 'watch', 'geo', 'mast', 'patch', 'spread', 'odds', 'survey', 'hover', 'correct', 'outcome']],
  ['radio', 'When the tower is gone', ['radio']],
  ['person', 'Someone at the fence', ['walk', 'view', 'follow', 'points', 'compare', 'photo']],
  ['proof', 'Proof, and the next night', ['seal', 'merkle', 'gap']],
];

export const DEEP = {
  feeds: {
    build: "One small program at the edge of the network asks each source every few minutes and keeps the last good answer, with its time. Everyone who looks gets the same copy, so the sources are never flooded. Your own feeds join in the same way: outages, crews, work orders.",
  },
  warn: {
    build: "The same check runs on your server every minute, for thousands of sites and lines. A new warning that reaches one of them becomes a message to the right person. A warning that reaches nobody stays silent.",
  },
  near: {
    build: "In a full system the hot spots are first compared with a list of known hot places, such as steel works and gas flares. What is left is checked against wind and slope, so a fire that moves toward you counts as closer than one that moves away.",
  },
  dive: {
    build: "For the real thing we load sharper pictures of every one of your sites, and the heights of the ground around them. Then you can go from the whole country to one gate in a few seconds, on a normal laptop.",
  },
  scan: {
    build: "The laser and a motion sensor run on the drone itself. Each new sweep is matched with the last ones, so the drone knows where it is even without GPS. The map stays on board, so it also works when the radio is lost.",
  },
  steer: {
    build: "The part that finds the person is a trained network. The part that keeps the distance is not: it is a short list of rules that anyone can read and test, and it always has the last word. We fly thousands of simulated nights before the first real one.",
    train: "The person finder learns from thermal video of people walking, running, crouching and hiding, in rain, fog and summer heat, and from animals, so a deer doesn't start a chase.",
  },
  guard: {
    build: "An app on the phones your guards already have. It opens by itself on the alarm, shows the video in under a second, and keeps the recording with its time and place.",
  },
  outcome: {
    build: "It reads your own map of lines, switches and customers, so the answer names your line and your customers. Every new picture of the fire updates it, and the control room sees how sure the forecast is.",
  },
  eye: {
    build: "On a tower the network runs on a small graphics chip next to the camera, 30 or more pictures a second. Only the answers leave the tower, not the video.",
    train: "With thermal video of drones, birds, planes and helicopters. Drones and birds from one clip are pasted into the sky of another, so it also learns crowded skies. Whole clips are kept away for the test. More hours of video, from more places, is what takes it toward 99%.",
    py: "# focal loss: easy sky counts for little\nfocal = -(pos * (1 - q) ** 2 * q.log()\n          + (1 - pos) * (1 - heat) ** 4 * q ** 2 * (1 - q).log()).sum()",
  },
  attend: {
    build: "On a tower, a graphics chip does this for 30 or more pictures a second. Attention is mostly multiplying large tables of numbers, which is what those chips are made for.",
    train: "Nobody tells it where to look. The attention layers start at random and learn, picture by picture, which parts of the sky help the answer.",
  },
  link: {
    build: "The camera track and the radar track then go into the same filter as in the next card. The camera knows the direction very well, and the radar knows the distance.",
    train: "It sees three pictures in a row and has to say where each thing was in the first one. Clips are played faster, slower and mirrored, so it learns movement and not one place.",
  },
  bus: {
    build: "In a full system this is a log such as Kafka or NATS: every message is written once, with the time it was measured, and every other part reads from it. It keeps working when the internet is gone, because it runs on site.",
  },
  doppler: {
    build: "The Fourier transforms run on a signal chip or an FPGA next to the antenna, because the raw data is far too much for a network cable. Only the hits leave the radar.",
  },
  pixels: {
    build: "By day the limits are different, and pixels with sun glint, bright roofs and coasts are removed first. A list of known hot places, such as steel works, stops the same alarm every night.",
  },
  watch: {
    build: "The boxes a network draws first go through non-maximum suppression, so one smoke is not counted five times. Then each place on the horizon keeps its own evidence, day and night.",
  },
  geo: {
    build: "The lens is measured with a printed grid before the camera goes up the mast, because every lens bends the edges of the picture. If a second tower sees the smoke, its line replaces the satellite.",
  },
  survey: {
    build: "The planner cuts the tour so that every flight comes home with a quarter of its battery, and it adds a fence the autopilot will not cross. A person checks the airspace before takeoff.",
  },
  hover: {
    build: "The control is a cascade: position asks for speed, speed for tilt, tilt for turning rate, and each inner loop is about four times faster than the one around it. It is tested for hours in simulation before it flies.",
  },
  correct: {
    build: "It runs again after every pass of the drone, and it also corrects the dryness of the brush and the wind behind each forecast. The latest research uses networks that make thousands of such fires in seconds.",
  },
  follow: {
    build: "The zoom follows too: closer when the person is far, wider when the filter is unsure. If the person goes behind a building, the camera waits where they should come out.",
  },
  merkle: {
    build: "The root is published every few minutes somewhere the owner of the log can't change it, and signed with a key inside a hardware chip.",
  },
  steps: {
    build: "Each network does one job and can be replaced without touching the others. Physics stays next to every network: when the two disagree, the system says so.",
    train: "All six learn the same way. The network guesses, a loss function measures how wrong it was, and every weight moves a little in the direction that makes the loss smaller. Millions of times.",
    py: "for picture, answer in data:\n    loss = wrong(network(picture), answer)\n    loss.backward()\n    optimizer.step()\n    optimizer.zero_grad()",
  },
  flicker: {
    build: "A real one is trained on recorded echoes of many drones and birds, with rain and turning wind turbines in between. It also needs a fourth answer, \"something I have never seen\", so that it never guesses.",
    train: "With radar echoes of drones, birds and empty sky, buried in more and more noise. A full system adds recorded echoes, rain and turning wind turbines.",
    py: "loss = cross_entropy(network(echo), kind)\n# more noise every round, down to the faintest echo",
  },
  sky: {
    build: "A full system joins this with satellites that fly lower and see smaller fires, and with cameras. Google's FireSat plans more than 50 satellites that see a fire of 5 by 5 meters, every 20 minutes, by about 2030.",
    train: "With real pictures from the GOES-18 satellite. Fires that kept burning are one side, flashes seen only once are the other. The days in the test are never days it learned from.",
  },
  mast: {
    build: "The edge of the fire comes from drones and satellites with infrared, so smoke does not hide it. The network runs again with every new picture.",
    train: "With simulated fires on these hills, each with a different wind. It learns the wind and how unsure it is, so being confident and wrong costs the most.",
    py: "# learn the wind, and how unsure it is\nloss = ((wind - guess) ** 2).sum(-1) / (2 * s ** 2) + 2 * log(s)",
  },
  patch: {
    build: "This is how AI engineers work now: read the logs, find the cause, write the change, run it on recorded nights, release it to a small part first and go back if anything looks worse. It can change how things are measured. It can't change the safety limits or its own tests.",
  },
  radar: {
    build: "A real radar repeats this for hundreds of sweeps and many antennas. One Fourier transform gives distance, a second gives speed, a third gives direction, about ten times a second on a small processor.",
  },
  sound: {
    build: "A ring of microphones also gives direction, from the tiny delay between them. The spectrum then goes to a small network trained on many drones, trucks and windy nights.",
  },
  track: {
    build: "Production trackers run this in C++ for hundreds of objects. They order the measurements by the moment they were made, not the moment they arrived, and test every new version on recorded nights.",
  },
  pilot: {
    build: "The time gap comes from sliding two recordings over each other until they match. Clocks are locked to GPS, because an error of 20 billionths of a second moves the pilot by 6 meters.",
  },
  heat: {
    build: "Ground stations turn raw satellite data into fire points within minutes. Clouds are removed first, and by day the reflection of the sun is too.",
  },
  smoke: {
    build: "It starts from the drone network and keeps its sense for edges and texture. The camera reads every picture in overlapping pieces, because shrinking it would erase the smoke.",
    train: "With pictures from real watchtowers, and many false alarms on purpose: clouds, dust, sun and fog. A mark on a cloud costs a lot, a near miss costs little. Whole towers are kept away for the test.",
    py: "# start from the drone network, keep its eyes\nnet.load_state_dict(drone, strict=False)\nloss = focal(p, heat) + smooth_l1(size, true_size)",
  },
  spread: {
    build: "Real forecasts load a fuel map of the whole country in 30 m cells and new weather every hour, and add two things this demo leaves out: fire in the treetops and embers that fly ahead.",
  },
  odds: {
    build: "Each forecast is independent, so a data center runs thousands at once. They are then checked against past fires: when the system says 80%, it should happen 8 times out of 10.",
  },
  radio: {
    build: "In the field each radio also sends small probes and counts how many come back, so the plan follows what is measured and not only what was calculated.",
  },
  walk: {
    build: "The software follows 17 joints of the body, never the face, and compares the movement with what is normal at that place and hour.",
  },
  view: {
    build: "The camera that follows a person predicts where they will be when the motor arrives, because the picture is already a tenth of a second old.",
  },
  points: {
    build: "The network runs on the camera's own computer. The picture stays there, and only the numbers of people who agreed to it are stored.",
    train: "With many pictures of many people: day, night, glasses, caps, from the side. The loss pulls pictures of one person together and pushes different people apart.",
    py: "# ArcFace: the right person must win by a margin\ncos = F.linear(F.normalize(net(face)), F.normalize(people))\nangle = cos.acos()\nangle[right] += margin\nloss = F.cross_entropy(32 * angle.cos(), who)",
  },
  compare: {
    build: "The line is set by comparing many different people filmed by the same cameras, until a false match is rare enough. The staff list stays short, because every extra person is one more chance for a mistake.",
  },
  photo: {
    build: "Several weak tests are joined: movement, the grid of a phone screen, the color of a pulse in the skin, and heat.",
  },
  seal: {
    build: "Every entry about a decision also stores the version of the code, the forecast and the settings, so a stranger can run it again and get the same answer.",
  },
  gap: {
    build: "The same search is run after every change at the site: a new shed, a broken lamp, a tree that grew.",
  },
};
