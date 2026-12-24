// The page "How it works" goes further than the cards in the demo: the rest of
// the equations, more of the code that runs, and how a full system is built.
// tex() draws the formulas; `code` lists real functions, printed from source.

import { echo, distances, glow, pixelTemp, powerFlow, headStart, seal } from '../js/physics.js';
import { listen, findSmoke, sameGrain, weakest, bestNewCamera } from '../js/helpers.js';
import { Fusion, hungarian } from '../js/fusion.js';
import { solve, arrivals } from '../js/tdoa.js';
import { rothermel, arrivalMap, stretch } from '../js/fire.js';
import { members, accumulate, summarize } from '../js/ensemble.js';
import { simulate, caught } from '../js/evac.js';
import { load, conv, pool, dense } from '../js/nn.js';
import { stare, picture, tell } from '../js/flicker.js';
import { clues, fireIn } from '../js/sky.js';
import { seenFire, readWind, windAfter, testFix } from '../js/windread.js';
import { route, clearance, signalLeft, commsPath } from '../js/net.js';
import { behavior } from '../js/intruder.js';
import { embed, check, turnShift } from '../js/faces.js';

export const GROUPS = [
  ['ai', 'AI in every part', ['steps']],
  ['drones', 'Three drones at night', ['radar', 'flicker', 'sound', 'track', 'pilot']],
  ['fire', 'A fire nobody has called in', ['heat', 'sky', 'smoke', 'mast', 'patch', 'spread', 'odds']],
  ['choices', 'What to do about it', ['road', 'leave', 'power', 'radio']],
  ['person', 'Someone at the fence', ['walk', 'view', 'points', 'compare', 'photo']],
  ['proof', 'Proof, and the next night', ['seal', 'gap']],
];

export const DEEP = {
  steps: {
    math: [
      ['y_{rcd} = b_d + \\sum_{i,j,k} W_{ijkd} \\, x_{r+i, c+j, k}', 'A convolution. One small window of weights W slides over the whole picture, so a pattern is found wherever it is.'],
      ['W \\leftarrow W - η \\, \\frac{∂ L}{∂ W}', 'Learning. L is how wrong the network was. Every weight moves a little in the direction that makes L smaller, many thousands of times.'],
    ],
    code: [load, conv, pool, dense],
    build: 'The networks were trained in Python with JAX, then their numbers were saved as 16 bit files that the page loads. The scripts are in the project. Physics stays next to every network: when the two disagree, the system says so.',
  },
  flicker: {
    math: [
      ['s ( t ) = \\sum_i a_i \\, e^{-i 4 π R_i ( t ) / λ}', 'The echo. Every part of the target, at its own distance R, adds a small wave. A turning blade changes R hundreds of times a second.'],
      ['X ( f , m ) = \\sum_n s_n \\, w_{n-mH} \\, e^{-2 π i f n / N}', 'The picture. A Fourier transform of each short piece of the echo: time goes across, speed goes up.'],
    ],
    code: [stare, picture, tell],
    build: 'A real one is trained on recorded echoes of many drones and birds, with rain and turning wind turbines in between. It also needs a fourth answer, "something I have never seen", so that it never guesses.',
  },
  sky: {
    math: [
      ['T = \\frac{1}{b_2} ( \\frac{k_2}{\\ln ( k_1 / L + 1 )} - b_1 )', 'From light L to temperature T. The constants come inside each NOAA file.'],
      ['L = - w \\, [ y \\ln p + ( 1 - y ) \\ln ( 1 - p ) ]', 'What it was trained to make small. y is 1 for a fire that kept burning and 0 for a flash seen once, p is its answer, and w keeps the two kinds in balance.'],
    ],
    code: [clues, fireIn],
    build: 'A full system joins this with satellites that fly lower and see smaller fires, and with cameras. Google\'s FireSat plans more than 50 satellites that see a fire of 5 by 5 meters, every 20 minutes, by about 2030.',
  },
  mast: {
    math: [
      ['L = \\frac{| w - \\hat{w} |^2}{2 s^2} + 2 \\ln s', 'It learned two things at once: the wind w, and how wrong it usually is, s. Saying "I am sure" and being wrong costs the most.'],
      ['P ( | w - \\hat{w} | \\le q \\, s ) = 0.9', 'Checked afterwards on 8,000 new fires, so the 90% it promises is really 90%. This is called conformal calibration.'],
    ],
    code: [seenFire, readWind],
    build: 'The edge of the fire comes from drones and satellites with infrared, so smoke does not hide it. A full system reads the dryness of the brush in the same way and does it again with every new picture.',
  },
  patch: {
    math: [['\\text{gap} = \\frac{| m - f |}{\\sqrt{s_m^2 + s_f^2}} > 4', 'When the two are more than four times their normal error apart, that is not bad luck. One of them is broken.']],
    code: [windAfter, testFix],
    build: 'This is how AI engineers work now: read the logs, find the cause, write the change, run it on recorded nights, release it to a small part first and go back if anything looks worse. It can change how things are measured. It can\'t change the safety limits or its own tests.',
  },
  radar: {
    math: [
      ['Δφ = \\frac{4 π v T}{λ} \\quad v = \\frac{λ \\, Δφ}{4 π T}', 'Speed. From one sweep to the next, a moving object turns the phase of its echo. v is speed, T the time between sweeps, λ the wavelength.'],
      ['ΔR = \\frac{c}{2 B} = 1 \\, \\text{m}', 'Detail. Only the width B of the sweep decides how close two things can be and still show as two.'],
      ['P_{cell} \\ge α \\, \\frac{1}{N} \\sum_{i=1}^{N} P_i \\quad α = N ( P_{false}^{-1/N} - 1 )', 'Target or noise? Each cell is compared with its own neighbors, never with a fixed line. This is called CFAR, and α sets the rate of false alarms.'],
    ],
    code: [echo, distances],
    build: 'A real radar repeats this for hundreds of sweeps and many antennas. One Fourier transform gives distance, a second gives speed, a third gives direction, about ten times a second on a small processor.',
  },
  sound: {
    math: [['X_k = \\sum_{n=0}^{N-1} x_n \\, e^{-2 π i k n / N}', 'The Fourier transform: how much of each note is in N samples of sound. Here N is 8,192, about one second.']],
    code: [listen],
    build: 'A ring of microphones also gives direction, from the tiny delay between them. The spectrum then goes to a small network trained on many drones, trucks and windy nights.',
  },
  track: {
    math: [
      ['\\hat{x} = F x \\quad P = F P F^T + Q', 'Predict. F moves the position by the speed. P is how unsure we are, and Q makes it grow, because the drone may turn.'],
      ['K = P H^T ( H P H^T + R )^{-1}', 'How much to trust the new dot. R is how wrong that sensor usually is, so a sharp camera counts more than a vague radar.'],
      ['x = \\hat{x} + K ( z - H \\hat{x} ) \\quad P = ( I - K H ) \\hat{P}', 'Correct. The surprise pulls the estimate toward the dot, and the uncertainty shrinks.'],
    ],
    code: [Fusion.prototype.innov, hungarian],
    build: 'Production trackers run this in C++ for hundreds of objects. They order the measurements by the moment they were made, not the moment they arrived, and test every new version on recorded nights.',
  },
  pilot: {
    math: [
      ['Δx = ( J^T W J )^{-1} J^T W r', 'Each step solves for the correction. r is how wrong each time gap still is, J how it changes when the guess moves, W how much to trust each antenna.'],
      ['C = ( J^T W J )^{-1}', 'The same matrix is the uncertainty. Its two axes are the ellipse on the map.'],
    ],
    code: [arrivals, solve],
    build: 'The time gap comes from sliding two recordings over each other until they match. Clocks are locked to GPS, because an error of 20 billionths of a second moves the pilot by 6 meters.',
  },
  heat: {
    math: [
      ['L = p \\, B ( λ , T_{fire} ) + ( 1 - p ) \\, B ( λ , T_{ground} )', 'One pixel is 375 m wide. If a share p of it burns, the two lights add up.'],
      ['T_4 - T_5 \\ge \\text{mean} + 3 δ \\quad \\text{and} \\quad T_4 - T_5 \\ge \\text{mean} + 9 K', 'The night test NOAA uses: the gap between the two colors must stand out from the pixels around it. δ is how much those normally differ.'],
    ],
    code: [glow, pixelTemp],
    build: 'Ground stations turn raw satellite data into fire points within minutes. Clouds are removed first, and by day the reflection of the sun is too.',
  },
  smoke: {
    math: [['\\text{IoU} = \\frac{\\text{overlap}}{\\text{union}} \\quad L_k = L_{k-1} + \\ln \\frac{P ( \\text{seen} | \\text{smoke} )}{P ( \\text{seen} | \\text{not~smoke} )}', 'One picture is never an alarm. Boxes in the same place are joined, and the evidence L adds up picture by picture until it is strong enough.']],
    code: [findSmoke],
    build: 'A trained network (the YOLO family) runs on a small computer on the tower. What decides its quality is the training pictures: fog, dust and low clouds, from towers it has never seen in the test.',
  },
  spread: {
    math: [
      ['φ_w = C \\, U^B ( \\frac{β}{β_{best}} )^{-E} \\quad φ_s = 5.275 \\, β^{-0.3} \\, \\text{tan}^2 θ', 'Wind and slope. U is the wind at flame height, β how tightly the brush is packed, θ how steep the hill is.'],
      ['η = 1 - 2.59 \\, r + 5.11 \\, r^2 - 3.52 \\, r^3', 'Water. r is the water in the brush divided by the amount that puts the fire out. At r = 1 nothing burns.'],
      ['R ( θ ) = R_{ahead} \\, \\frac{1 - e}{1 - e \\, \\cos θ}', 'Direction. Wind stretches the fire into an ellipse, and e says how much. It runs ahead, creeps to the sides and backs up slowly.'],
    ],
    code: [rothermel, stretch, arrivalMap],
    build: 'Real forecasts load a fuel map of the whole country in 30 m cells and new weather every hour, and add two things this demo leaves out: fire in the treetops and embers that fly ahead.',
  },
  odds: {
    math: [['w_i = \\exp ( - \\frac{d_i^2}{2 s^2} )', 'When a drone sees the real fire line, forecasts that match it count more. d is how much forecast i disagrees with the picture. The demo gives every forecast the same weight; a full system does this after every flight.']],
    code: [members, accumulate, summarize],
    build: 'Each forecast is independent, so a data center runs thousands at once. They are then checked against past fires: when the system says 80%, it should happen 8 times out of 10.',
  },
  road: {
    math: [['T ( v ) = \\min_u [ T ( u ) + \\frac{\\text{length} ( u , v )}{\\text{speed}} ]', 'Dijkstra: the fastest time to a crossing v is the best time to a neighbor u, plus the road between them. Roads the fire gets to first are left out.']],
    code: [headStart, route],
    build: 'The route is worked out again whenever the forecast changes, and it always keeps a second way out for the crew.',
  },
  leave: {
    math: [
      ['y_i = \\min ( n_i , \\, Q , \\, N - n_{i+1} )', 'Traffic, piece by piece: cars that move on are the ones waiting, or what the road can carry, or the room left ahead, whichever is smallest. This is why jams grow backwards.'],
      ['T \\ge \\frac{\\text{cars}}{\\text{cars~per~minute}} + \\text{drive~time}', 'The check on paper. No plan may beat this, and none does.'],
    ],
    code: [simulate, caught],
    build: 'Every program was also tested on 100 other fires and with another wind, so a trick that only works tonight doesn\'t win. A county adds live traffic counts and writes new versions all night, while the fire moves.',
  },
  power: {
    math: [
      ['P_m = \\sum_n \\frac{θ_m - θ_n}{x_{mn}}', 'Written once for every substation, this is a set of equations. The code solves them together for the angles θ, and the angles give the power on every line.'],
      ['f_l^{after} = f_l + D_{lk} \\, f_k', 'Losing line k moves its power to the others. The table D is worked out once, so testing every possible failure takes milliseconds. The demo solves the grid again instead, because it has only three stations.'],
    ],
    code: [powerFlow],
    build: 'The utility confirms the plan with a full model that includes voltage, then switches through its own control system, which has its own safety locks.',
  },
  radio: {
    math: [
      ['\\text{left} = P_t + G - 20 \\, \\text{log} \\frac{4 π d f}{c} - J - \\text{noise}', 'The budget of a link, in decibels: what is sent, minus what distance d and the hill J take away. It must stay above zero with some to spare.'],
      ['J = 6.9 + 20 \\, \\text{log} ( \\sqrt{ ( ν - 0.1 )^2 + 1 } + ν - 0.1 )', 'What a ridge costs, from the UN\'s radio agency. ν says how far the ridge reaches into the oval.'],
    ],
    code: [clearance, signalLeft, commsPath],
    build: 'In the field each radio also sends small probes and counts how many come back, so the plan follows what is measured and not only what was calculated.',
  },
  walk: {
    math: [['P ( \\text{alarm} ) = \\frac{1}{1 + e^{-( w \\cdot x + b )}}', 'A trained version learns the weights w from examples instead of having them written by hand. Ours are written, so anyone can read them.']],
    code: [behavior],
    build: 'The software follows 17 joints of the body, never the face, and compares the movement with what is normal at that place and hour.',
  },
  view: {
    math: [['n = \\frac{f \\, h}{Z}', 'How many pixels tall a person is: f is the lens in pixels, h the height of the person, Z the distance. Below about 40 the camera can say "person" but not much more.']],
    code: [sameGrain],
    build: 'The camera that follows a person predicts where they will be when the motor arrives, because the picture is already a tenth of a second old.',
  },
  points: {
    math: [['e = \\frac{f ( x )}{| f ( x ) |}', 'The list always has length 1, so only its direction matters. That makes comparing two faces a single multiplication.']],
    code: [embed],
    build: 'The network runs on the camera\'s own computer. The picture stays there, and only the numbers of people who agreed to it are stored.',
  },
  compare: {
    math: [['P ( \\text{any~false~match} ) = 1 - ( 1 - p )^N', 'Why the list must be short. With 1 mistake in a million per comparison, 12 staff give almost no false matches. A list of a million people gives one 63% of the time.']],
    code: [check],
    build: 'The line is chosen from thousands of pairs of different people filmed by the same cameras, never by feel.',
  },
  photo: {
    math: [['Δ_{nose} = \\frac{x_{nose} - x_{eyes}}{\\text{eye~distance}}', 'Measured against the distance between the eyes, so it works at any size and from any distance.']],
    code: [turnShift],
    build: 'Several weak tests are joined: movement, the grid of a phone screen, the color of a pulse in the skin, and heat.',
  },
  seal: {
    math: [['\\text{proof~length} = \\text{log}_2 N', 'Large logs join the fingerprints in pairs, like a tournament. One entry among a million is then proven with only 20 fingerprints, without showing the others.']],
    code: [seal],
    build: 'Every entry about a decision also stores the version of the code, the forecast and the settings, so a stranger can run it again and get the same answer.',
  },
  gap: {
    math: [], code: [weakest, bestNewCamera],
    build: 'The same search is run after every change at the site: a new shed, a broken lamp, a tree that grew.',
  },
};
