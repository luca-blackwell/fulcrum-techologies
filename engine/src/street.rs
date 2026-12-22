//! Single cars around the stadium. `roads` says how much traffic each street gets;
//! this drives it, car by car, through real traffic lights.
//!
//! Cars follow the one in front (the Intelligent Driver Model of Treiber, Hennecke and
//! Helbing). Nobody knows the city's own light timings from open data, so each set of
//! lights is timed for an ordinary night, which is how fixed timings are made. Lights
//! that react give green to the side with the most pressure (Varaiya's max pressure).

use crate::evening::{City, Hour, Plan};
use crate::geo::{apart, Point};
use crate::rng::Rng;
use std::collections::VecDeque;

/// How far around the stadium cars are driven one by one, metres.
pub const REACH: f32 = 950.0;
/// Seconds per step.
pub const STEP: f64 = 0.5;
const FILL: f64 = 360.0; // seconds
const MEASURE: f64 = 600.0;
/// Most cars on screen. Beyond this, new ones wait outside.
pub const MOST: usize = 4000;

const MOST_ROWS: usize = 8;
const LONG: f64 = 4.6; // metres, a car
const SPACE: f64 = 2.0; // metres to the car in front when standing
const HEADWAY: f64 = 1.1; // seconds to the car in front
const PULL: f64 = 1.8; // m/s2, speeding up
const BRAKE: f64 = 2.5; // m/s2, a normal stop
const HARD: f64 = 7.0; // m/s2, the most a car can do
const WET: f64 = 0.92; // share of their usual speed people drive in the rain
const SLOW_TURN: f64 = 6.0; // m/s around a corner

const CYCLE: f64 = 90.0;
const AMBER: f64 = 4.0;
const SHORTEST: f64 = 12.0; // seconds of green
const LONGEST: f64 = 60.0;
const WALKERS: f64 = 20.0; // seconds people on foot get where only one street has cars
const SAME_LIGHTS: f32 = 45.0; // metres between corners that share a set
const AT_CORNER: f32 = 38.0; // metres from a light to the corner it belongs to
const GAP: f64 = 4.0; // seconds free on the bigger road before pulling out
const PATIENCE: f64 = 45.0; // seconds before someone lets you in

#[derive(Clone, Copy, PartialEq)]
enum Rule {
    /// Nothing to wait for.
    Free,
    /// Set of lights, and which of its two sides.
    Lights(usize, usize),
    /// Let the bigger road go first.
    Yield,
    /// One at a time.
    Turns,
}

struct Link {
    lane: usize,
    line: Vec<Point>,
    /// Metres from the start to each point.
    along: Vec<f64>,
    len: f64,
    limit: f64,
    /// Shift to the right of the street's middle line for each lane, metres.
    side: Vec<f64>,
    queue: Vec<VecDeque<usize>>,
    /// Links a car can go on to, with the share that does. The rest leave.
    next: Vec<(usize, f64, Turn)>,
    rule: Rule,
    /// Links whose traffic goes first.
    first: Vec<usize>,
    corner: usize,
    /// Cars an hour that come in here from outside, and seconds until the next.
    enter: f64,
    due: f64,
    outside: usize,
}

#[derive(Clone, Copy, PartialEq)]
enum Turn { Left, Straight, Right }

struct Lights {
    /// Seconds of green for each side.
    green: [f64; 2],
    now: usize,
    left: f64,
    amber: f64,
    /// Links that stop here, by side.
    sides: [Vec<usize>; 2],
}

#[derive(Clone, Copy)]
struct Car {
    link: usize,
    row: usize,
    at: f64,
    speed: f64,
    /// Position in the link's `next`, or none when it leaves.
    next: Option<usize>,
    waited: f64,
}

pub struct Street {
    links: Vec<Link>,
    lights: Vec<Lights>,
    cars: Vec<Option<Car>>,
    spare: Vec<usize>,
    last_turn: Vec<f64>,
    rng: Rng,
    smart: bool,
    pub time: f64,
    /// Since `forget`: seconds lost by everyone, seconds driven, metres driven, cars that left.
    pub lost: f64,
    spent: f64,
    metres: f64,
    pub left: usize,
}

fn heading(a: Point, b: Point) -> f64 {
    f64::from(b[1] - a[1]).atan2(f64::from(b[0] - a[0]))
}

/// How far to the left the road bends from one heading to another, -pi to pi.
fn bend(from: f64, to: f64) -> f64 {
    let d = (to - from).rem_euclid(std::f64::consts::TAU);
    if d > std::f64::consts::PI { d - std::f64::consts::TAU } else { d }
}

impl Street {
    /// `game` is whether the stadium is there or it is an ordinary night.
    pub fn new(city: &City, plan: &Plan, hour: &Hour, game: bool, smart: bool) -> Option<Self> {
        let net = &city.roads;
        let at = plan.choice.at;
        let shut = |l: usize| plan.choice.closed == Some(net.lanes[l].road);
        let near: Vec<usize> = (0..net.lanes.len())
            .filter(|&l| !shut(l) && net.roads[net.lanes[l].road as usize].line.iter().any(|&p| apart(p, at) < REACH))
            .collect();
        let mut place = vec![usize::MAX; net.lanes.len()];
        for (i, &l) in near.iter().enumerate() {
            place[l] = i;
        }
        let mut links: Vec<Link> = near.iter().map(|&l| Self::link(city, l, plan.choice.rain)).collect::<Option<_>>()?;

        let (mut into, mut out) = (vec![Vec::new(); net.xy.len()], vec![Vec::new(); net.xy.len()]);
        for (i, l) in net.lanes.iter().enumerate() {
            if !shut(i) {
                out[l.a as usize].push(i);
                into[l.b as usize].push(i);
            }
        }
        Self::turns(city, if game { &hour.with } else { &hour.without }, &mut links, &place, &into, &out);
        let lights = Self::rules(city, hour, &mut links, &place, &into);

        let mut rng = Rng::new(0x5EED);
        for l in &mut links {
            l.due = wait(l.enter, &mut rng);
        }
        let corners = net.xy.len();
        Some(Street {
            links, lights, cars: vec![None; MOST], spare: (0..MOST).rev().collect(), last_turn: vec![-1e9; corners],
            rng, smart, time: 0.0, lost: 0.0, spent: 0.0, metres: 0.0, left: 0,
        })
    }

    fn link(city: &City, l: usize, rain: bool) -> Option<Link> {
        let lane = &city.roads.lanes[l];
        let road = &city.roads.roads[lane.road as usize];
        let mut line = road.line.clone();
        let start = city.roads.xy[lane.a as usize];
        if apart(*line.first()?, start) > apart(*line.last()?, start) {
            line.reverse();
        }
        let mut along = vec![0.0];
        for w in line.windows(2) {
            along.push(along[along.len() - 1] + f64::from(apart(w[0], w[1])));
        }
        let len = along[along.len() - 1].max(1.0);
        let rows = road.wide.min(MOST_ROWS);
        let two_way = road.lanes.len() > 1;
        // Row 0 is the left one. Cars keep to the right of the middle line.
        let side = (0..rows).map(|k| 3.4 * (k as f64 + 0.5 - if two_way { 0.0 } else { rows as f64 / 2.0 })).collect();
        Some(Link {
            lane: l, line, along, len, limit: (len / (lane.free - 4.0).max(0.1)).clamp(6.0, 32.0) * if rain { WET } else { 1.0 }, side,
            queue: vec![VecDeque::new(); rows], next: Vec::new(), rule: Rule::Free, first: Vec::new(),
            corner: lane.b as usize, enter: 0.0, due: 0.0, outside: 0,
        })
    }

    /// Where cars go at each corner, so that every street gets the traffic `roads` gave it.
    fn turns(city: &City, x: &[f64], links: &mut [Link], place: &[usize], into: &[Vec<usize>], out: &[Vec<usize>]) {
        let net = &city.roads;
        let mut fed = vec![0.0; links.len()];
        for i in 0..links.len() {
            let (l, v) = (links[i].lane, links[i].corner);
            let back = |o: usize| net.lanes[o].road == net.lanes[l].road;
            let total: f64 = out[v].iter().filter(|&&o| !back(o)).map(|&o| x[o]).sum();
            let arriving: f64 = into[v].iter().map(|&o| x[o]).sum();
            let all = total.max(arriving - out[v].iter().filter(|&&o| back(o)).map(|&o| x[o]).sum::<f64>()).max(1e-9);
            let end = heading(links[i].line[links[i].line.len() - 2], links[i].line[links[i].line.len() - 1]);
            for &o in out[v].iter().filter(|&&o| !back(o)) {
                let (j, share) = (place[o], x[o] / all);
                if j == usize::MAX || share < 1e-3 {
                    continue;
                }
                let b = bend(end, heading(links[j].line[0], links[j].line[1]));
                let turn = if b > 0.8 { Turn::Left } else if b < -0.8 { Turn::Right } else { Turn::Straight };
                links[i].next.push((j, share, turn));
                fed[j] += x[l] * share;
            }
        }
        for (l, f) in links.iter_mut().zip(fed) {
            l.enter = (x[l.lane] - f).max(0.0);
        }
    }

    /// Who waits at each corner. Returns the sets of lights.
    fn rules(city: &City, hour: &Hour, links: &mut [Link], place: &[usize], into: &[Vec<usize>]) -> Vec<Lights> {
        let net = &city.roads;
        let class = |l: usize| { let r = &net.roads[net.lanes[l].road as usize]; if r.ramp { 5 } else { r.class } };
        let lit: Vec<usize> = (0..net.xy.len())
            .filter(|&v| into[v].iter().any(|&l| place[l] != usize::MAX && class(l) > 0))
            .filter(|&v| city.places.lights.iter().any(|&p| apart(p, net.xy[v]) < AT_CORNER))
            .collect();
        // Corners close together, as where a street has a median, share one set.
        let mut set = vec![usize::MAX; net.xy.len()];
        let mut sets = 0;
        for &v in &lit {
            let same = lit.iter().find(|&&w| set[w] != usize::MAX && apart(net.xy[v], net.xy[w]) < SAME_LIGHTS).map(|&w| set[w]);
            set[v] = same.unwrap_or_else(|| { sets += 1; sets - 1 });
        }
        let loads: Vec<f64> = links.iter().map(|l| hour.without[l.lane] / l.queue.len() as f64).collect();
        let ends = |l: &Link| heading(l.line[l.line.len() - 2], l.line[l.line.len() - 1]);
        let mut lights = Vec::new();
        for s in 0..sets {
            let here: Vec<usize> = (0..links.len())
                .filter(|&i| set[links[i].corner] == s && set[net.lanes[links[i].lane].a as usize] != s && class(links[i].lane) > 0)
                .collect();
            let axis = here.iter().copied().max_by(|&a, &b| loads[a].total_cmp(&loads[b])).map_or(0.0, |i| ends(&links[i]));
            let mut sides = [Vec::new(), Vec::new()];
            for &i in &here {
                let side = usize::from(bend(axis, ends(&links[i])).sin().abs() > 0.7);
                links[i].rule = Rule::Lights(s, side);
                sides[side].push(i);
            }
            let need = [0, 1].map(|k| sides[k].iter().map(|&i| loads[i]).fold(0.0, f64::max).max(1.0));
            let green = if sides[1].is_empty() {
                [CYCLE - WALKERS - 2.0 * AMBER, WALKERS]
            } else {
                let a = ((CYCLE - 2.0 * AMBER) * need[0] / (need[0] + need[1])).clamp(SHORTEST, CYCLE - 2.0 * AMBER - SHORTEST);
                [a, CYCLE - 2.0 * AMBER - a]
            };
            // Sets start at different moments, the same ones every time.
            lights.push(Lights { green, now: s % 2, left: green[s % 2] * ((s * 37 % 100) as f64 / 100.0), amber: 0.0, sides });
        }
        for link in links.iter_mut() {
            let (l, v) = (link.lane, link.corner);
            if link.rule != Rule::Free || set[v] != usize::MAX || class(l) == 0 || into[v].len() < 3 {
                continue;
            }
            let best = into[v].iter().map(|&o| class(o)).min().unwrap_or(0);
            if class(l) > best {
                link.first = into[v].iter().filter(|&&o| class(o) < class(l) && place[o] != usize::MAX).map(|&o| place[o]).collect();
                link.rule = Rule::Yield;
            } else if into[v].iter().all(|&o| class(o) == best) {
                link.rule = Rule::Turns;
            }
        }
        lights
    }

    /// Let the streets fill up, then measure for a while.
    pub fn warm_up(&mut self) {
        self.run(FILL);
        self.forget();
        self.run(MEASURE);
    }

    pub fn run(&mut self, seconds: f64) {
        for _ in 0..(seconds / STEP).round() as u32 {
            self.step();
        }
    }

    /// Forget what was measured so far, once the streets have filled up.
    pub fn forget(&mut self) {
        (self.lost, self.spent, self.metres, self.left) = (0.0, 0.0, 0.0, 0);
    }

    pub fn count(&self) -> usize {
        MOST - self.spare.len()
    }

    /// Metres a second, on average, since `forget`.
    pub fn speed(&self) -> f64 {
        self.metres / self.spent.max(1.0)
    }

    fn change_lights(&mut self) {
        for s in 0..self.lights.len() {
            let push = if self.smart { Some([0, 1].map(|k| self.pressure(&self.lights[s].sides[k]))) } else { None };
            let l = &mut self.lights[s];
            if l.amber > 0.0 {
                l.amber -= STEP;
                if l.amber <= 0.0 {
                    l.now = 1 - l.now;
                    l.left = if self.smart { 0.0 } else { l.green[l.now] };
                }
                continue;
            }
            let over = if let Some(push) = push {
                l.left += STEP; // seconds of green so far
                let other = push[1 - l.now];
                if l.sides[1].is_empty() {
                    l.left >= l.green[l.now]
                } else {
                    l.left >= SHORTEST && (other > push[l.now] * 1.2 + 2.0 || (l.left >= LONGEST && other > 0.0))
                }
            } else {
                l.left -= STEP;
                l.left <= 0.0
            };
            if over {
                l.amber = AMBER;
            }
        }
    }

    /// Cars close to the lights, less those already packed on the far side.
    fn pressure(&self, side: &[usize]) -> f64 {
        side.iter().map(|&i| {
            let l = &self.links[i];
            let here = l.queue.iter().flatten().filter(|&&c| self.cars[c].is_some_and(|c| l.len - c.at < 120.0)).count() as f64;
            let ahead: f64 = l.next.iter().map(|&(j, share, _)| {
                let n = &self.links[j];
                share * n.queue.iter().flatten().filter(|&&c| self.cars[c].is_some_and(|c| c.at < 60.0 && c.speed < 2.0)).count() as f64
            }).sum();
            (here - ahead).max(0.0)
        }).sum()
    }

    /// Whether the first car of link `i`, `d` metres from the corner, may cross.
    fn may_go(&self, i: usize, car: &Car, d: f64) -> bool {
        let l = &self.links[i];
        let free = match l.rule {
            Rule::Free => true,
            Rule::Lights(s, side) => {
                let s = &self.lights[s];
                s.now == side && (s.amber <= 0.0 || d < car.speed * car.speed / (2.0 * BRAKE))
            }
            Rule::Yield => {
                car.waited > PATIENCE || !l.first.iter().any(|&j| {
                    let m = &self.links[j];
                    m.queue.iter().filter_map(|q| q.front()).any(|&c| self.cars[c].is_some_and(|c| c.speed > 1.0 && (m.len - c.at) / c.speed < GAP))
                })
            }
            Rule::Turns => d < 4.0 && self.time - self.last_turn[l.corner] >= 2.0,
        };
        // Never stop in the middle of a crossing.
        free && match car.next {
            Some(n) => {
                let to = &self.links[l.next[n].0];
                self.last(to, self.row(to, l.next[n].2)).is_none_or(|c| c.at > LONG + SPACE + 1.0)
            }
            None => true,
        }
    }

    /// Last car in a row.
    fn last(&self, l: &Link, row: usize) -> Option<Car> {
        l.queue[row].back().and_then(|&c| self.cars[c])
    }

    /// The row with the most room at its start.
    fn roomiest(&self, l: &Link) -> usize {
        let room = |k: usize| self.last(l, k).map_or(1e9, |c| c.at + 2.0 * c.speed);
        (0..l.queue.len()).max_by(|&a, &b| room(a).total_cmp(&room(b))).unwrap_or(0)
    }

    /// Which row a car takes on its new street.
    fn row(&self, to: &Link, turn: Turn) -> usize {
        let last = to.queue.len() - 1;
        match turn {
            Turn::Left => 0,
            Turn::Right => last,
            Turn::Straight => self.roomiest(to),
        }
    }

    pub fn step(&mut self) {
        self.time += STEP;
        self.change_lights();
        for i in 0..self.links.len() {
            for row in 0..self.links[i].queue.len() {
                self.drive(i, row);
            }
        }
        for i in 0..self.links.len() {
            self.enter(i);
        }
    }

    fn drive(&mut self, i: usize, row: usize) {
        let mut ahead: Option<(f64, f64)> = None; // back of the car in front, and its speed
        let mut k = 0;
        while k < self.links[i].queue[row].len() {
            let id = self.links[i].queue[row][k];
            let Some(mut car) = self.cars[id] else { k += 1; continue };
            let l = &self.links[i];
            let (len, limit) = (l.len, l.limit);
            let mut want = limit;
            let mut go = false;
            let (gap, other) = match ahead {
                Some((back, v)) => (back - car.at, v),
                None => {
                    let d = len - car.at;
                    go = self.may_go(i, &car, d);
                    if go {
                        match car.next {
                            Some(n) => {
                                let (j, _, turn) = l.next[n];
                                if turn != Turn::Straight {
                                    want = want.min((SLOW_TURN * SLOW_TURN + 2.0 * BRAKE * d).sqrt());
                                }
                                let to = &self.links[j];
                                self.last(to, self.row(to, turn)).map_or((1e3, limit), |c| (d + c.at - LONG, c.speed))
                            }
                            None => (1e3, limit),
                        }
                    } else {
                        (d, 0.0)
                    }
                }
            };
            let gap = gap.max(0.1);
            let keep = SPACE + (car.speed * HEADWAY + car.speed * (car.speed - other) / (2.0 * (PULL * BRAKE).sqrt())).max(0.0);
            let pull = PULL * (1.0 - (car.speed / want).powi(4) - (keep / gap).powi(2));
            let speed = (car.speed + pull.clamp(-HARD, PULL) * STEP).clamp(0.0, want.max(car.speed - HARD * STEP));
            let mut moved = (car.speed + speed) / 2.0 * STEP;
            if !go || ahead.is_some() {
                moved = moved.min((gap - 0.5).max(0.0));
            }
            car.speed = if moved < 1e-3 { 0.0 } else { speed };
            car.at += moved;
            car.waited = if car.speed < 2.0 { car.waited + STEP } else { 0.0 };
            self.metres += moved;
            self.spent += STEP;
            self.lost += STEP * (1.0 - car.speed / limit).max(0.0);
            if car.at >= len && go && ahead.is_none() {
                self.links[i].queue[row].pop_front();
                self.last_turn[self.links[i].corner] = self.time;
                match car.next {
                    Some(n) => {
                        let (j, _, turn) = self.links[i].next[n];
                        car.row = self.row(&self.links[j], turn);
                        car.at = (car.at - len).min(self.links[j].len - 0.1);
                        car.link = j;
                        car.next = self.choose(j);
                        car.waited = 0.0;
                        self.links[j].queue[car.row].push_back(id);
                        self.cars[id] = Some(car);
                    }
                    None => self.remove(id),
                }
                continue; // the next car is now first
            }
            car.at = car.at.min(len);
            self.cars[id] = Some(car);
            ahead = Some((car.at - LONG, car.speed));
            k += 1;
        }
    }

    fn remove(&mut self, id: usize) {
        self.cars[id] = None;
        self.spare.push(id);
        self.left += 1;
    }

    fn choose(&mut self, i: usize) -> Option<usize> {
        let mut u = self.rng.unit();
        self.links[i].next.iter().position(|&(_, share, _)| { u -= share; u < 0.0 })
    }

    fn enter(&mut self, i: usize) {
        if self.links[i].enter < 1.0 {
            return;
        }
        self.links[i].due -= STEP;
        while self.links[i].due <= 0.0 {
            let more = wait(self.links[i].enter, &mut self.rng);
            self.links[i].due += more;
            self.links[i].outside += 1;
        }
        for _ in 0..self.links[i].queue.len().min(self.links[i].outside) {
            let l = &self.links[i];
            let row = self.roomiest(l);
            let last = self.last(l, row);
            let pace = last.map_or(l.limit, |c| c.speed.min(l.limit));
            if last.is_some_and(|c| c.at < LONG + SPACE + pace * HEADWAY) {
                break;
            }
            let Some(id) = self.spare.pop() else { break };
            let next = self.choose(i);
            self.cars[id] = Some(Car { link: i, row, at: 0.0, speed: pace, next, waited: 0.0 });
            self.links[i].queue[row].push_back(id);
            self.links[i].outside -= 1;
        }
        self.lost += self.links[i].outside as f64 * STEP;
    }

    /// Smallest distance between two cars in the same row, bumper to bumper, metres. For the tests.
    pub fn nearest_gap(&self) -> f64 {
        self.links.iter().flat_map(|l| &l.queue).flat_map(|q| {
            let at: Vec<f64> = q.iter().filter_map(|&c| self.cars[c].map(|c| c.at)).collect();
            at.windows(2).map(|w| w[0] - w[1] - LONG).collect::<Vec<_>>()
        }).fold(1e9, f64::min)
    }

    /// x, y, heading and speed of every car, always in the same place. Speed is -1 for an empty one.
    pub fn show(&self) -> Vec<f32> {
        let used = self.cars.iter().rposition(Option::is_some).map_or(0, |n| n + 1);
        self.cars[..used].iter().flat_map(|c| match c {
            None => [0.0, 0.0, 0.0, -1.0],
            Some(c) => {
                let l = &self.links[c.link];
                let i = l.along.partition_point(|&d| d <= c.at).clamp(1, l.line.len() - 1);
                let (a, b) = (l.line[i - 1], l.line[i]);
                let t = ((c.at - l.along[i - 1]) / (l.along[i] - l.along[i - 1]).max(1e-6)).clamp(0.0, 1.0);
                let h = heading(a, b);
                let side = l.side[c.row];
                let on = |k: usize| f64::from(a[k]) + t * f64::from(b[k] - a[k]);
                [(on(0) + side * h.sin()) as f32, (on(1) - side * h.cos()) as f32, h as f32, c.speed as f32]
            }
        }).collect()
    }

    /// Where cars stop for lights: x, y, and whether it is red (0), amber (1) or green (2).
    pub fn signals(&self) -> Vec<f32> {
        self.links.iter().filter_map(|l| {
            let Rule::Lights(s, side) = l.rule else { return None };
            let s = &self.lights[s];
            let colour = if s.now != side { 0.0 } else if s.amber > 0.0 { 1.0 } else { 2.0 };
            let (a, b) = (l.line[l.line.len() - 2], l.line[l.line.len() - 1]);
            let h = heading(a, b);
            let side = l.side[l.side.len() - 1] + 3.0;
            Some([(f64::from(b[0]) + side * h.sin()) as f32, (f64::from(b[1]) - side * h.cos()) as f32, colour])
        }).flatten().collect()
    }
}

/// Seconds until the next car when `n` come an hour, at random.
fn wait(n: f64, rng: &mut Rng) -> f64 {
    -(1.0 - rng.unit()).ln() * 3600.0 / n.max(1e-6)
}
