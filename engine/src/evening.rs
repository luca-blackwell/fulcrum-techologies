//! One Friday night, from 4 PM to 1 AM, with and without a stadium.
//!
//! The streets, stations, car parks and hospitals are real. How many people drive,
//! when they leave and how full the car parks are is invented, and listed here.

use crate::bytes::Reader;
use crate::geo::{apart, from_line, inside, nearest, scatter, Point};
use crate::places::Places;
use crate::rng::Rng;
use crate::roads::{scale, Day, Flow, Roads, Tree, Trips, DRY};
use std::collections::HashMap;
use std::sync::Mutex;

pub const HOURS: usize = 9;
/// Everyday traffic by hour, as a share of the busiest one.
const EVERYDAY: [f64; HOURS] = [0.95, 1.0, 0.92, 0.7, 0.52, 0.42, 0.34, 0.24, 0.16];
/// Kickoff is at 7:30 and it's over at about 10.
const ARRIVE: [f64; HOURS] = [0.0, 0.15, 0.45, 0.35, 0.05, 0.0, 0.0, 0.0, 0.0];
const LEAVE: [f64; HOURS] = [0.0, 0.0, 0.0, 0.0, 0.0, 0.05, 0.75, 0.2, 0.0];
/// Leaving when the crowd is asked to stay for food and music.
const LINGER: [f64; HOURS] = [0.0, 0.0, 0.0, 0.0, 0.0, 0.05, 0.45, 0.5, 0.0];

const PER_CAR: f64 = 2.5; // what US cities plan for (FHWA)
const FULL_CAR: f64 = 1.2; // times as many when parking is cheaper for full cars
/// Share of drivers who follow signs to a road that is worse for them and better for
/// everyone, as Google and Seattle assumed, and how many times the signs are improved.
const FOLLOW: f64 = 0.3;
const SIGNS: usize = 3;
const WORTH_SIGNS: f64 = 0.1; // share of the cars that must be on the road in an hour
/// Share of fans on the train when a station is at the door, and how fast it falls with the walk.
const TRAIN: f64 = 0.4;
const TRAIN_WALK: f64 = 900.0;
const MORE_TRAINS: f64 = 1.5;
const WALK_SPEED: f64 = 80.0; // metres a minute
const DETOUR: f64 = 1.25; // streets are longer than a straight line
const FREE_SPACES: f64 = 0.5; // share of each car park still empty
const OWN_SPACES: f64 = 3000.0; // built with the stadium
const FARTHEST: f32 = 3000.0; // metres anyone will park from the gate
const DOORS: usize = 14; // corners the car parks empty onto

/// Half the size of the stadium, metres, and how much room a highway needs.
pub const SIZE: Point = [150.0, 120.0];
const HIGHWAY_ROOM: f32 = 190.0;
const HOSPITAL_ROOM: f32 = 260.0;
const EDGE: [Point; 2] = [[-800.0, -6450.0], [4950.0, 2050.0]];
/// Where to look for the best place. This stays clear of the edge of the map, so that
/// the streets, car parks and stations all around it are known.
const SEARCH: [Point; 2] = [[-350.0, -6000.0], [4500.0, 1600.0]];
const SPACING: f32 = 450.0; // between the places tried
/// An ambulance gets past about half of a jam.
const SIREN: f64 = 0.5;

const WET: f64 = 0.88;
const WET_DRIVE: f64 = 1.1; // times as many fans drive when it rains

const GAP: f64 = 1e-3;
const ROUNDS: usize = 40;
const QUICK_GAP: f64 = 2e-3;
const QUICK_ROUNDS: usize = 8;

pub struct City {
    pub roads: Roads,
    pub places: Places,
    /// Traffic on an ordinary Friday, hour by hour.
    ordinary: Vec<Vec<f64>>,
    /// The whole evening compared with its two worst hours, before the game and after
    /// (tests/engine.rs checks this holds).
    worth: [f64; 2],
    /// The zone nearest to each lane, whose people make its short trips.
    home: Vec<usize>,
    /// Traffic without the stadium on other kinds of night, once worked out.
    other: Mutex<HashMap<Kind, Vec<f64>>>,
}

/// Hour, everyday traffic, how much roads carry, and how exactly it was worked out.
type Kind = (usize, u64, u64, u64);
const MOST_KINDS: usize = 100;

/// What can be changed about a stadium.
#[derive(Clone, Copy)]
pub struct Choice {
    pub at: Point,
    pub seats: f64,
    pub more_trains: bool,
    pub linger: bool,
    /// Signs send some fans around the worst jams.
    pub signs: bool,
    pub full_cars: bool,
    /// Kickoff an hour later.
    pub later: bool,
    /// A road nobody can use that evening.
    pub closed: Option<u32>,
    /// Wet roads carry less, and more fans drive.
    pub rain: bool,
    /// Everyday traffic that night, 1 on an ordinary Friday.
    pub busy: f64,
    pub guess: Guess,
}

/// Our own guesses, as a multiple of the usual one, to see how much they matter.
#[derive(Clone, Copy)]
pub struct Guess {
    pub per_car: f64,
    pub train: f64,
    pub free_spaces: f64,
}

pub const USUAL: Guess = Guess { per_car: 1.0, train: 1.0, free_spaces: 1.0 };

impl Choice {
    pub fn new(at: Point, seats: f64) -> Self {
        Choice { at, seats, more_trains: false, linger: false, signs: false, full_cars: false, later: false, closed: None, rain: false, busy: 1.0, guess: USUAL }
    }

    /// Share of their usual traffic roads can carry.
    pub fn dry(&self) -> f64 {
        if self.rain { WET } else { 1.0 }
    }
}

/// How the fans get there.
pub struct Plan {
    pub choice: Choice,
    pub station: usize,
    /// Metres on foot from that station.
    pub station_walk: f64,
    pub train_share: f64,
    pub cars: f64,
    /// Average minutes on foot from car to gate.
    pub park_walk: f64,
    /// Cars left in each car park, by position in `Places::parks`.
    pub parked: Vec<(usize, f64)>,
    /// The same cars, by the corner they reach the streets at.
    doors: Vec<(u32, f64)>,
}

/// How a night can differ from the usual one. All 1 on the usual night.
#[derive(Clone, Copy)]
pub struct Night {
    pub everyday: f64,
    pub turnout: f64,
    pub driving: f64,
    pub dry: f64,
}

impl Night {
    /// Night 0 is the usual one.
    pub fn new(n: u32) -> Self {
        if n == 0 {
            return Night { everyday: 1.0, turnout: 1.0, driving: 1.0, dry: 1.0 };
        }
        let mut r = Rng::new(n.wrapping_mul(0x9E37_79B9));
        let everyday = (1.0 + 0.08 * r.gauss()).clamp(0.75, 1.25);
        let turnout = 0.7 + 0.3 * r.unit();
        let rain = r.unit() < 0.3; // roads carry less, and more people drive
        Night { everyday, turnout, driving: if rain { WET_DRIVE } else { 1.0 }, dry: if rain { WET } else { 1.0 } }
    }

    /// The same night, with the weather and traffic someone chose.
    fn chosen(self, c: &Choice) -> Self {
        let wet = c.rain || self.dry < 1.0;
        Night { everyday: self.everyday * c.busy, driving: if wet { WET_DRIVE } else { 1.0 }, dry: if wet { WET } else { 1.0 }, ..self }
    }
}

pub struct Hour {
    /// Extra hours spent on the road by people who aren't going to the game.
    pub lost: f64,
    pub with: Vec<f64>,
    pub without: Vec<f64>,
    pub gap: f64,
    /// The same extra hours by zone, half where each trip starts and half where it ends.
    pub who: Vec<f64>,
    /// Hours fans spend driving, the same on empty roads, and the metres they drive.
    pub fans: [f64; 3],
}

impl City {
    /// evening.bin: u32 hours, u32 lanes, f32 worth of the hour before the game and of
    /// the hour after it, then f32 vehicles an hour per lane, hour by hour.
    pub fn parse(roads: &[u8], places: &[u8], evening: &[u8]) -> Option<Self> {
        let roads = Roads::parse(roads)?;
        let places = Places::parse(places)?;
        let mut r = Reader(evening);
        let (h, m) = (r.count(HOURS)?, r.count(80_000)?);
        if h != HOURS || m != roads.lanes.len() {
            return None;
        }
        let worth = [f64::from(r.f32(0.0, 10.0)?), f64::from(r.f32(0.0, 10.0)?)];
        let ordinary = (0..h)
            .map(|_| (0..m).map(|_| r.f32(0.0, 1e6).map(f64::from)).collect::<Option<Vec<f64>>>())
            .collect::<Option<_>>()?;
        r.done()?;
        let zones: Vec<Point> = roads.everyday.iter().map(|t| roads.xy[t.from as usize]).collect();
        let home = roads.lanes.iter().map(|l| nearest(roads.xy[l.a as usize], &zones)).collect::<Option<_>>()?;
        Some(City { roads, places, ordinary, worth, home, other: Mutex::default() })
    }

    /// Work out one hour of evening.bin.
    pub fn study(roads: &Roads, hour: usize) -> Vec<f64> {
        let night = Night::new(0);
        roads.settle(&everyday(roads, hour, night), &DRY, Some(&local(roads, hour, night)), None, 1e-5, 1500).x
    }

    /// Whether a stadium fits here.
    pub fn fits(&self, p: Point) -> bool {
        let on_map = (0..2).all(|i| (EDGE[0][i]..=EDGE[1][i]).contains(&p[i]));
        on_map
            && self.places.hospitals.iter().all(|&h| apart(h, p) > HOSPITAL_ROOM)
            && self.roads.roads.iter().filter(|r| r.class <= 1).all(|r| from_line(p, &r.line) > HIGHWAY_ROOM)
            && !self.places.waters.iter().any(|w| inside(p, w) || from_line(p, w) < SIZE[1])
    }

    /// The nearest place where it fits.
    pub fn snap(&self, p: Point) -> Option<Point> {
        if !p.iter().all(|v| v.is_finite()) {
            return None;
        }
        let p = [p[0].clamp(EDGE[0][0], EDGE[1][0]).round(), p[1].clamp(EDGE[0][1], EDGE[1][1]).round()];
        (0..40).find_map(|ring| {
            let around = if ring == 0 { 1 } else { 16 };
            (0..around)
                .map(|k| {
                    let a = f64::from(k) * std::f64::consts::TAU / 16.0;
                    let r = f64::from(ring) * 30.0;
                    [(f64::from(p[0]) + r * a.cos()).round() as f32, (f64::from(p[1]) + r * a.sin()).round() as f32]
                })
                .find(|&q| self.fits(q))
        })
    }

    /// Places all over the city, to compare.
    pub fn spots(&self) -> Vec<Point> {
        let steps = |i: usize| ((SEARCH[1][i] - SEARCH[0][i]) / SPACING) as i32;
        let mut out = Vec::new();
        for y in 0..=steps(1) {
            for x in 0..=steps(0) {
                let p = [SEARCH[0][0] + x as f32 * SPACING, SEARCH[0][1] + y as f32 * SPACING];
                if self.fits(p) {
                    out.push(p);
                }
            }
        }
        out
    }

    pub fn plan(&self, choice: Choice) -> Option<Plan> {
        let guess = [choice.guess.per_car, choice.guess.train, choice.guess.free_spaces];
        if !self.fits(choice.at) || !(1000.0..=100_000.0).contains(&choice.seats) || !guess.iter().all(|g| (0.5..=2.0).contains(g)) || !(0.5..=1.5).contains(&choice.busy) {
            return None;
        }
        if choice.closed.is_some_and(|r| !self.can_close(r)) {
            return None;
        }
        let gate = |p: Point| f64::from(apart(p, choice.at)) * DETOUR;
        let station = nearest(choice.at, &self.places.stations)?;
        let station_walk = gate(self.places.stations[station]);
        let more = if choice.more_trains { MORE_TRAINS } else { 1.0 };
        let train_share = TRAIN * choice.guess.train * more * (-(station_walk / TRAIN_WALK).powf(1.5)).exp();
        let full = if choice.full_cars { FULL_CAR } else { 1.0 };
        let cars = choice.seats * (1.0 - train_share) / (PER_CAR * choice.guess.per_car * full);

        // The closest car parks fill first.
        let mut near: Vec<(usize, f64)> = (0..self.places.parks.len())
            .filter(|&i| apart(self.places.parks[i].0, choice.at) < FARTHEST)
            .map(|i| (i, gate(self.places.parks[i].0)))
            .collect();
        near.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
        let own = cars.min(OWN_SPACES);
        let (mut left, mut walked, mut parked) = (cars - own, 0.0, Vec::new());
        for (i, metres) in near {
            let n = left.min(self.places.parks[i].1 * FREE_SPACES * choice.guess.free_spaces);
            if n <= 0.0 {
                break;
            }
            parked.push((i, n));
            walked += n * metres;
            left -= n;
        }
        // Whoever finds nothing parks on the street, spread like the rest and far away.
        walked += left * f64::from(FARTHEST);
        let doors = self.doors(choice.at, own, &parked, left);
        Some(Plan { choice, station, station_walk, train_share, cars, park_walk: walked / cars / WALK_SPEED, parked, doors })
    }

    /// Lanes of a road.
    fn lanes_of(&self, road: u32) -> Option<&Vec<u32>> {
        self.roads.roads.get(road as usize).map(|r| &r.lanes)
    }

    /// Whether the city still holds together without this road.
    pub fn can_close(&self, road: u32) -> bool {
        self.lanes_of(road).is_some_and(|l| self.roads.joined(&Day { dry: 1.0, closed: l.clone() }))
    }

    /// Gather the car parks onto a few corners, so the traffic stays quick to work out.
    fn doors(&self, at: Point, own: f64, parked: &[(usize, f64)], street: f64) -> Vec<(u32, f64)> {
        let xy = &self.roads.xy;
        let mut order: Vec<u32> = (0..xy.len() as u32).collect();
        order.sort_by(|&a, &b| apart(xy[a as usize], at).total_cmp(&apart(xy[b as usize], at)).then(a.cmp(&b)));
        let gates = &order[..order.len().min(4)];
        let mut each = vec![0.0; xy.len()];
        for &v in gates {
            each[v as usize] += own / gates.len() as f64;
        }
        for &(i, n) in parked {
            if let Some(v) = nearest(self.places.parks[i].0, xy) {
                each[v] += n;
            }
        }
        let used: Vec<u32> = order.iter().copied().filter(|&v| each[v as usize] > 0.0).collect();
        let doors = scatter(xy, &used, DOORS);
        let at_door: Vec<Point> = doors.iter().map(|&v| xy[v as usize]).collect();
        let mut out: Vec<(u32, f64)> = doors.iter().map(|&v| (v, street / doors.len() as f64)).collect();
        for v in used {
            if let Some(d) = nearest(xy[v as usize], &at_door) {
                out[d].1 += each[v as usize];
            }
        }
        out
    }

    /// Cars going to the game and home again in one hour.
    fn fans(&self, plan: &Plan, hour: usize, night: Night) -> Vec<Trips> {
        let leave = if plan.choice.linger { LINGER } else { LEAVE };
        let share = night.turnout * night.driving;
        // A later kickoff moves everything by an hour.
        let Some(hour) = hour.checked_sub(usize::from(plan.choice.later)) else { return Vec::new() };
        let (come, go) = (ARRIVE[hour] * share, leave[hour] * share);
        let home: Vec<(u32, f64)> = self.roads.everyday.iter().map(|t| (t.from, t.to.iter().map(|(_, n)| n).sum())).collect();
        let all: f64 = home.iter().map(|(_, n)| n).sum();
        let mut out = Vec::new();
        if come > 0.0 {
            out.extend(home.iter().map(|&(v, n)| Trips { from: v, to: plan.doors.iter().map(|&(d, c)| (d, c * come * n / all)).collect() }));
        }
        if go > 0.0 {
            out.extend(plan.doors.iter().map(|&(d, c)| Trips { from: d, to: home.iter().map(|&(v, n)| (v, c * go * n / all)).collect() }));
        }
        out
    }

    /// One hour of the evening, with and without the stadium.
    pub fn hour(&self, plan: &Plan, hour: usize, night: Night, gap: f64, rounds: usize) -> Option<Hour> {
        let usual = self.ordinary.get(hour)?;
        let night = night.chosen(&plan.choice);
        let roads = &self.roads;
        let (people, near) = (everyday(roads, hour, night), local(roads, hour, night));
        let open = Day { dry: night.dry, closed: Vec::new() };
        let day = Day { dry: night.dry, closed: plan.choice.closed.and_then(|r| self.lanes_of(r)).cloned().unwrap_or_default() };
        let without = if night.everyday == 1.0 && night.dry == 1.0 {
            usual.clone()
        } else {
            let kind = (hour, night.everyday.to_bits(), night.dry.to_bits(), gap.to_bits() ^ rounds as u64);
            let known = self.other.lock().ok()?.get(&kind).cloned();
            match known {
                Some(x) => x,
                None => {
                    let warm = usual.iter().map(|x| x * night.everyday).collect();
                    let x = roads.settle(&people, &open, Some(&near), Some(warm), gap, rounds).x;
                    let mut other = self.other.lock().ok()?;
                    if other.len() >= MOST_KINDS {
                        other.clear();
                    }
                    other.insert(kind, x.clone());
                    x
                }
            }
        };
        let fans = self.fans(plan, hour, night);
        if fans.is_empty() && day.closed.is_empty() {
            return Some(Hour { lost: 0.0, with: without.clone(), without, gap: 0.0, who: vec![0.0; people.len()], fans: [0.0; 3] });
        }
        let mut tree = Tree::new(roads.xy.len());
        let before = roads.times(&without, &open);
        let mut warm = without.clone();
        roads.detour(&mut warm, &day);
        let mut moved = near.clone();
        roads.detour(&mut moved, &day);
        let extra = roads.load(&mut tree, &roads.times(&warm, &day), &fans).0;
        warm.iter_mut().zip(&extra).for_each(|(a, b)| *a += b);
        // Fans who leave a zone that everyday drivers leave too can share its routes.
        let mut flow = roads.settle(&merge(&people, &fans), &day, Some(&moved), Some(warm), gap, rounds);
        if plan.choice.signs && fans.iter().flat_map(|t| &t.to).map(|(_, n)| n).sum::<f64>() > WORTH_SIGNS * plan.cars {
            flow = self.guide((&people, &moved), &fans, &day, &without, flow, (gap, 2 * rounds));
        }
        let after = roads.times(&flow.x, &day);
        let mut spent = |t: &[f64]| roads.load(&mut tree, t, &people).1;
        // What short trips lose, lane by lane.
        let short: Vec<f64> = (0..near.len()).map(|l| (moved[l] * after[l] - near[l] * before[l]) / 3600.0).collect();
        let lost = (spent(&after) - spent(&before)) / 3600.0 + short.iter().sum::<f64>();
        let who = self.who(&people, &short, &before, &after);
        let fans = self.driven(&fans, &after);
        Some(Hour { lost, with: flow.x, without, gap: flow.gap, who, fans })
    }

    /// Signs send some of the fans where they do the least harm, and everyone else
    /// adjusts. Each round improves the signs with what the last one did to traffic;
    /// the round that costs everyday drivers least is kept, or none if none helps.
    fn guide(&self, (people, near): (&[Trips], &[f64]), fans: &[Trips], day: &Day, usual: &[f64], start: Flow, (gap, rounds): (f64, usize)) -> Flow {
        let roads = &self.roads;
        let mut tree = Tree::new(roads.xy.len());
        let part = |share: f64| { let mut t = fans.to_vec(); scale(&mut t, share); t };
        let (follow, others) = (part(FOLLOW), part(1.0 - FOLLOW));
        let rest = merge(people, &others);
        let mut cost = |x: &[f64]| { let t = roads.times(x, day); roads.load(&mut tree, &t, people).1 + near.iter().zip(&t).map(|(n, t)| n * t).sum::<f64>() };
        let (mut least, mut best) = (cost(&start.x), None);
        let mut x = start.x.clone();
        let mut led: Option<Vec<f64>> = None;
        let mut walk = Tree::new(roads.xy.len());
        for round in 0..SIGNS {
            let new = roads.load(&mut walk, &roads.burden(&x, day), &follow).0;
            let now: Vec<f64> = match &led {
                None => new,
                Some(old) => old.iter().zip(&new).map(|(o, n)| o + (n - o) / (round + 1) as f64).collect(),
            };
            // Begin from traffic that is nearly settled, or the savings are only noise.
            let warm = match &led {
                None => {
                    let mut warm = usual.to_vec();
                    roads.detour(&mut warm, day);
                    let own = roads.load(&mut walk, &roads.times(&x, day), &others).0;
                    warm.iter().zip(&own).zip(&now).map(|((w, o), l)| w + o + l).collect()
                }
                Some(old) => x.iter().zip(old).zip(&now).map(|((x, o), n)| (x - o + n).max(0.0)).collect(),
            };
            let fixed: Vec<f64> = now.iter().zip(near).map(|(a, b)| a + b).collect();
            let flow = roads.settle(&rest, day, Some(&fixed), Some(warm), gap, rounds);
            x.clone_from(&flow.x);
            let c = cost(&x);
            if c < least {
                (least, best) = (c, Some(flow));
            }
            led = Some(now);
        }
        best.unwrap_or(start)
    }

    /// Hours lost by the people of each zone, in the order of `Roads::everyday`.
    fn who(&self, people: &[Trips], short: &[f64], before: &[f64], after: &[f64]) -> Vec<f64> {
        let zone: Vec<u32> = people.iter().map(|t| t.from).collect();
        let mut out = vec![0.0; zone.len()];
        for (&z, lost) in self.home.iter().zip(short) {
            out[z] += lost;
        }
        let (mut a, mut b) = (Tree::new(self.roads.xy.len()), Tree::new(self.roads.xy.len()));
        for (i, t) in people.iter().enumerate() {
            a.grow(&self.roads, &[t.from], after);
            b.grow(&self.roads, &[t.from], before);
            for &(v, n) in &t.to {
                let half = n * (a.dist[v as usize] - b.dist[v as usize]) / 7200.0;
                out[i] += half;
                if let Some(j) = zone.iter().position(|&z| z == v) {
                    out[j] += half;
                }
            }
        }
        out
    }

    /// Hours fans drive when each lane takes `t`, the same on empty roads, and metres.
    fn driven(&self, fans: &[Trips], t: &[f64]) -> [f64; 3] {
        let roads = &self.roads;
        let mut tree = Tree::new(roads.xy.len());
        let (x, spent) = roads.load(&mut tree, t, fans);
        let empty: Vec<f64> = roads.lanes.iter().map(|l| l.free).collect();
        let quick = roads.load(&mut tree, &empty, fans).1;
        [spent / 3600.0, quick / 3600.0, x.iter().zip(roads.metres()).map(|(x, m)| x * m).sum()]
    }

    /// A quick estimate of the whole evening's lost hours, from the hour before kickoff
    /// and the hour everyone leaves. The other hours follow those two closely.
    pub fn estimate(&self, plan: &Plan, night: Night) -> Option<f64> {
        let [come, go] = self.worst(plan, night)?;
        Some(come * self.worth[0] + go * self.worth[1])
    }

    /// A quick look at the hours lost in the hour before the game and the one after.
    pub fn worst(&self, plan: &Plan, night: Night) -> Option<[f64; 2]> {
        let shift = usize::from(plan.choice.later);
        let one = |h: usize| Some(self.hour(plan, h + shift, night, QUICK_GAP, QUICK_ROUNDS)?.lost);
        Some([one(2)?, one(6)?])
    }

    pub fn usual_hour(&self, plan: &Plan, hour: usize) -> Option<Hour> {
        self.hour(plan, hour, Night::new(0), GAP, ROUNDS)
    }

    /// Minutes an ambulance needs from the nearest hospital to each corner.
    pub fn ambulance(&self, x: &[f64], day: &Day) -> Vec<f32> {
        let from: Vec<u32> = self.places.hospitals.iter().filter_map(|&h| nearest(h, &self.roads.xy)).map(|v| v as u32).collect();
        let t: Vec<f64> = self.roads.times(x, day).iter().zip(&self.roads.lanes).map(|(t, l)| l.free + SIREN * (t - l.free)).collect();
        let mut tree = Tree::new(self.roads.xy.len());
        tree.grow(&self.roads, &from, &t);
        tree.dist.iter().map(|d| (d / 60.0) as f32).collect()
    }
}

fn everyday(roads: &Roads, hour: usize, night: Night) -> Vec<Trips> {
    let mut trips = roads.everyday.clone();
    scale(&mut trips, EVERYDAY[hour] * night.everyday);
    trips
}

fn local(roads: &Roads, hour: usize, night: Night) -> Vec<f64> {
    roads.local.iter().map(|x| x * EVERYDAY[hour] * night.everyday).collect()
}

/// Join trips that start at the same corner, so its routes are worked out once.
fn merge(a: &[Trips], b: &[Trips]) -> Vec<Trips> {
    let mut out = a.to_vec();
    for t in b {
        match out.iter_mut().find(|o| o.from == t.from) {
            Some(o) => o.to.extend(&t.to),
            None => out.push(t.clone()),
        }
    }
    out
}
