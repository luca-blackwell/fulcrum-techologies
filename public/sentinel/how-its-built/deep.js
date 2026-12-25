// The page "How it works" goes further than the cards in the demo: the rest of
// the equations, more of the code that runs, and how a full system is built.
// tex() draws the formulas; `code` lists real functions, printed from source.

import { echo, distances, glow, pixelTemp, seal } from '../js/physics.js';
import { listen, findSmoke, sameGrain, weakest, bestNewCamera } from '../js/helpers.js';
import { Fusion, hungarian } from '../js/fusion.js';
import { solve, arrivals } from '../js/tdoa.js';
import { rothermel, arrivalMap, stretch } from '../js/fire.js';
import { members, accumulate, summarize } from '../js/ensemble.js';
import { load, conv, pool, dense } from '../js/nn.js';
import { attend, things, namer } from '../js/eye.js';
import { link, faces, tower } from '../js/vision.js';
import { stare, picture, tell } from '../js/flicker.js';
import { clues, fireIn } from '../js/sky.js';
import { seenFire, readWind, windAfter, testFix } from '../js/windread.js';
import { clearance, signalLeft, commsPath } from '../js/net.js';
import { behavior } from '../js/intruder.js';
import { turnShift } from '../js/faces.js';
import { traffic, inOrder } from '../js/bus.js';
import { fft, burst, distanceSpeed, cfar, steer } from '../js/doppler.js';
import { kelvin, fireTest, sizeUp } from '../js/pixels.js';
import { addUp, places } from '../js/watch.js';
import { direction, pin, hidden } from '../js/geo.js';
import { edgeCells, weigh, quantile, alive } from '../js/correct.js';
import { legTime, sweep, around, mission } from '../js/survey.js';
import { Where, Hold, fly } from '../js/hover.js';
import { Motor, chase } from '../js/follow.js';
import { root, proof, check as checkProof } from '../js/merkle.js';

export const GROUPS = [
  ['ai', 'AI in every part', ['steps', 'bus']],
  ['drones', 'Three drones at night', ['radar', 'doppler', 'flicker', 'sound', 'eye', 'attend', 'link', 'track', 'pilot']],
  ['fire', 'A fire nobody has called in', ['heat', 'pixels', 'sky', 'smoke', 'watch', 'geo', 'mast', 'patch', 'spread', 'odds', 'survey', 'hover', 'correct']],
  ['radio', 'When the tower is gone', ['radio']],
  ['person', 'Someone at the fence', ['walk', 'view', 'follow', 'points', 'compare', 'photo']],
  ['proof', 'Proof, and the next night', ['seal', 'merkle', 'gap']],
];

export const DEEP = {
  eye: {
    math: [['y = x + W_2 \\, σ ( W_1 \\, \\text{depth}_{5 \\times 5} ( x ) )', 'One block. First each channel looks around by itself in a window of 5 by 5, then two layers mix the channels, and the result is added to what was there. Eight blocks like this do most of the seeing.'],
      ['x = 4 ( c + Δx ) , \\quad w = 16 \\, e^{s}', 'The answer is a map of 80 by 64 squares. In each square: how sure it is of every kind, where inside the square the thing sits, and the logarithm of its size.']],
    code: [things],
    build: 'It learned from 297 clips of thermal video, with 68 other clips kept away for the test. While it learned, drones and birds from one clip were pasted into the sky of another, so it also knows crowded skies.',
  },
  attend: {
    math: [['w_{ij} = \\frac{e^{q_i \\cdot k_j / \\sqrt{d}}}{\\sum_m e^{q_i \\cdot k_m / \\sqrt{d}}}', 'The share patch i takes from patch j. Four of these run side by side in each layer, and each one learns to look for something else.']],
    code: [attend],
    build: 'The multiplication is a small piece of WebAssembly, 6.5 kilobytes, that works on four numbers at a time. On a tower a graphics chip does the same work for 30 or more pictures a second.',
  },
  link: {
    math: [['\\text{cost}_{ij} = | \\hat{x}_i - x_j |', 'The distance between where thing i says it was and where thing j really stood. The smallest one is linked first, and nothing farther than 14 pixels is ever linked.']],
    code: [link],
    build: 'The camera track and the radar track then go into the same filter as in the next card. The camera knows the direction very well, and the radar knows the distance.',
  },
  bus: {
    math: [['\\text{age} = t_{used} - t_{measured}', 'The price of waiting. Every message is a little older when the tracker gets it, so the tracker also works out how far each thing has moved since then.']],
    code: [traffic, inOrder],
    build: 'In a full system this is a log such as Kafka or NATS: every message is written once, with the time it was measured, and every other part reads from it. It keeps working when the internet is gone, because it runs on site.',
  },
  doppler: {
    math: [
      ['s ( n , m ) = a \\, e^{2 π i ( \\frac{2 S R}{c} \\frac{n}{f_s} + \\frac{2 v}{λ} m T_c )}', 'One echo in the raw data: sample n of sweep m. The first part turns with distance R, the second with speed v. Two Fourier transforms pull them apart.'],
      ['v_{most} = \\frac{λ}{4 T_c} \\quad Δv = \\frac{λ}{2 M T_c}', 'The limits. Shorter sweeps T can measure faster things, and more sweeps M tell closer speeds apart. Here that is 80 m/s and 1.25 m/s.'],
      ['y ( φ ) = | \\sum_k z_k \\, e^{-i π k \\, \\sin φ} |^2', 'Direction. z is what each of the eight antennas measured. Turn them back for an angle φ and add: they only add up for the right angle.'],
    ],
    code: [fft, burst, distanceSpeed, cfar, steer],
    build: 'The Fourier transforms run on a signal chip or an FPGA next to the antenna, because the raw data is far too much for a network cable. Only the hits leave the radar.',
  },
  pixels: {
    math: [
      ['T = \\frac{h c / λ k}{\\ln ( 1 + 2 h c^2 / λ^5 L )}', 'Planck\'s law, turned around: from the light L the satellite measures to a temperature.'],
      ['L_j = p \\, B ( λ_j , T_f ) + ( 1 - p ) \\, B ( λ_j , T_g ) \\quad j = 1, 2', 'Two colors, two unknowns: the heat of the fire T and the share p of the pixel that burns. Jeff Dozier published this in 1981. The code solves it by halving.'],
    ],
    code: [kelvin, fireTest, sizeUp],
    build: 'By day the limits are different, and pixels with sun glint, bright roofs and coasts are removed first. A list of known hot places, such as steel works, stops the same alarm every night.',
  },
  watch: {
    math: [['P = \\frac{1}{1 + e^{-L}}', 'From the evidence L back to a chance. L = 0 is 50%, L = 2.9 is 95%. The start, about 1 in 50, is L = −4.']],
    code: [addUp, places],
    build: 'The boxes a network draws first go through non-maximum suppression, so one smoke is not counted five times. Then each place on the horizon keeps its own evidence, day and night.',
  },
  geo: {
    math: [
      ['d = R_{tilt} \\, K^{-1} ( u , v , 1 )^T', 'From pixel (u, v) to a direction d. K holds the lens: how many pixels one radian is, and where the middle of the picture is.'],
      ['h ( d ) = \\frac{d^2}{2 \\cdot \\frac{4}{3} R_{Earth}}', 'The Earth curves away, and the air bends light a little back. At 4 km it is only 1 meter, at 20 km it is 24.'],
    ],
    code: [direction, pin, hidden],
    build: 'The lens is measured with a printed grid before the camera goes up the mast, because every lens bends the edges of the picture. If a second tower sees the smoke, its line replaces the satellite.',
  },
  survey: {
    math: [['\\text{gap} = \\frac{h \\, w}{f} ( 1 - o )', 'The space between two lines: flying height h, sensor width w, lens f, and overlap o of two thirds, so the pictures can be joined into one map.']],
    code: [legTime, sweep, around, mission],
    build: 'The planner cuts the tour so that every flight comes home with a quarter of its battery, and it adds a fence the autopilot will not cross. A person checks the airspace before takeoff.',
  },
  hover: {
    math: [
      ['x_{k+1} = F x_k + G ( a_k - b ) \\quad P_{k+1} = F P_k F^T + Q', 'Two hundred times a second: position and speed move on with the measured push a, minus the bias b of the sensor, which the filter learns on its own.'],
      ['\\frac{y^2}{H P H^T + R} \\gt 25', 'The gate. If the GPS point is more than five standard deviations away, it is a reflection from a hill or a roof and is refused. Five in a row mean the filter itself is wrong.'],
    ],
    code: [Where, Hold, fly],
    build: 'The control is a cascade: position asks for speed, speed for tilt, tilt for turning rate, and each inner loop is about four times faster than the one around it. It is tested for hours in simulation before it flies.',
  },
  correct: {
    math: [['N_{alive} = \\frac{1}{\\sum_k w_k^2}', 'How many forecasts still really count. When this gets too low, the good ones are copied with small changes, and the forecast goes on from there. That step is called resampling.']],
    code: [edgeCells, weigh, quantile, alive],
    build: 'It runs again after every pass of the drone, and it also corrects the dryness of the brush and the wind behind each forecast. The latest research uses networks that make thousands of such fires in seconds.',
  },
  follow: {
    math: [['\\hat{θ}_{now} = \\hat{θ} + \\hat{θ}\' ( n + 1 ) Δt', 'Where the person is now, from where they were n = 3 frames ago and how fast they move. An alpha-beta filter, a small Kalman filter with fixed gains, supplies both.']],
    code: [Motor, chase],
    build: 'The zoom follows too: closer when the person is far, wider when the filter is unsure. If the person goes behind a building, the camera waits where they should come out.',
  },
  merkle: {
    math: [['\\text{leaf} = H ( 0 \\Vert d ) \\quad \\text{pair} = H ( 1 \\Vert a \\Vert b )', 'Entries and pairs start with a different sign, so nobody can pass a pair off as an entry. That was a real attack.']],
    code: [root, proof, checkProof],
    build: 'The root is published every few minutes somewhere the owner of the log can\'t change it, and signed with a key inside a hardware chip.',
  },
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
    math: [['L_{pixel} = - ( 1 - y )^4 \\, p^2 \\ln ( 1 - p )', 'What a wrong mark costs while it learns. y is close to 1 right next to real smoke, so a near miss is cheap, and a mark on a cloud is expensive.']],
    code: [tower],
    build: 'It started from the drone network and kept its sense for edges and texture. Then it learned from 11,124 tower pictures, 1,461 of them false alarms of an older system: clouds, dust, sun and fog. Fourteen sites were kept away for the test.',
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
    math: [['w_i = \\exp ( - \\frac{d_i^2}{2 s^2} )', 'When a drone sees the real fire line, forecasts that match it count more. d is how much forecast i disagrees with the picture. The card about the forecast that corrects itself shows this step.']],
    code: [members, accumulate, summarize],
    build: 'Each forecast is independent, so a data center runs thousands at once. They are then checked against past fires: when the system says 80%, it should happen 8 times out of 10.',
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
    code: [namer],
    build: 'The network runs on the camera\'s own computer. The picture stays there, and only the numbers of people who agreed to it are stored.',
  },
  compare: {
    math: [['P ( \\text{any~false~match} ) = 1 - ( 1 - p )^N', 'Why the list must be short. With 1 mistake in a million per comparison, 12 staff give almost no false matches. A list of a million people gives one 63% of the time.']],
    code: [faces],
    build: 'The line at 0.76 comes from 781,810 comparisons between different people, so that one in 1,000 passes. At one in 10,000 it would find 72% instead of 95%. The hardest pictures are those with a cap or sunglasses: 89%.',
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
