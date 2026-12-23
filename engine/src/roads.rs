//! Traffic. Every driver takes the quickest route given everyone else's choice
//! (user equilibrium), found with the bi-conjugate Frank–Wolfe method.

use crate::bytes::{Reader, FAR};
use crate::geo::{apart, Point};
use std::cmp::Ordering;
use std::collections::BinaryHeap;

pub struct Road {
    /// 0 is a highway, 4 a small through street.
    pub class: u8,
    pub line: Vec<Point>,
    /// One-way lanes that belong to it, as positions in `Roads::lanes`.
    pub lanes: Vec<u32>,
    /// Traffic lanes each way.
    pub wide: usize,
    /// Only links two other roads.
    pub ramp: bool,
}

pub struct Lane {
    pub a: u32,
    pub b: u32,
    /// Seconds to drive it when empty.
    pub free: f64,
    /// Vehicles an hour before it clogs.
    pub cap: f64,
    pub road: u32,
}

/// Vehicles an hour leaving one corner, and where they go.
#[derive(Clone)]
pub struct Trips {
    pub from: u32,
    pub to: Vec<(u32, f64)>,
}

pub struct Roads {
    pub xy: Vec<Point>,
    pub roads: Vec<Road>,
    pub lanes: Vec<Lane>,
    /// lanes[first[v]..first[v + 1]] leave corner v.
    first: Vec<u32>,
    /// How much longer a road takes when it is exactly full. The textbook 0.15 is for
    /// open highways; streets with traffic lights lose far more. Set so that the evening
    /// rush is as slow as it was measured in this city.
    pub slow: f64,
    /// Everyday traffic in the busiest hour.
    pub everyday: Vec<Trips>,
    /// Short trips inside a neighborhood in that hour, per lane. They are too small for
    /// `everyday`, which only knows trips between zones, and they keep to their street.
    pub local: Vec<f64>,
}

const MOST_ZONES: usize = 200;
/// Beyond this many times its capacity, a road slows in a straight line instead of
/// with the fourth power, which was never meant for jams that bad.
const JAM: f64 = 1.5;

pub struct Flow {
    /// Vehicles an hour per lane.
    pub x: Vec<f64>,
    /// How far from perfect balance the answer is (0 = perfect).
    pub gap: f64,
}

/// What the roads are like on a night.
#[derive(Clone)]
pub struct Day {
    /// 1 on a dry road. Wet roads carry less.
    pub dry: f64,
    /// Lanes nobody may use.
    pub closed: Vec<u32>,
}

pub const DRY: Day = Day { dry: 1.0, closed: Vec::new() };
/// Seconds that make a closed lane the last thing anyone would choose.
const SHUT: f64 = 1e5;

/// Seconds to drive a lane carrying `x` vehicles an hour, and how fast that grows.
fn drive(l: &Lane, slow: f64, x: f64, dry: f64) -> (f64, f64) {
    let cap = l.cap * dry;
    let r = x / cap;
    let c = r.min(JAM);
    let slope = 4.0 * slow * c * c * c;
    (l.free * (1.0 + slow * (c * c) * (c * c) + slope * (r - c)), l.free * slope / cap)
}

impl Roads {
    /// roads.bin: u32 corners, u32 roads, u32 zones; per corner f32 x, y; per road
    /// u16 a, u16 b, u8 class, i8 one-way, u8 points, u8 traffic lanes each way (plus 128
    /// for a ramp), u16 cars an hour each way before it clogs, u16 km/h, f32 length, then
    /// i16 x,y per point in half metres; per zone u16 corner; f32 `slow`; then f32 cars in the busiest
    /// hour from each zone to each other; per road u16 local cars in the busiest hour, each way.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        let (n, m, z) = (r.count(20_000)?, r.count(40_000)?, r.count(MOST_ZONES)?);
        let xy = (0..n).map(|_| Some([r.f32(-FAR, FAR)?, r.f32(-FAR, FAR)?])).collect::<Option<Vec<Point>>>()?;
        let (mut roads, mut lanes) = (Vec::new(), Vec::new());
        for road in 0..m as u32 {
            let (a, b) = (r.index(n)?, r.index(n)?);
            let (class, one, points, wide) = (r.u8()?, r.u8()? as i8, r.u8()?, r.u8()?);
            let (cap, speed) = (f64::from(r.u16()?), f64::from(r.u16()?));
            let len = f64::from(r.f32(0.0, FAR)?);
            if points < 2 || cap < 1.0 || speed < 1.0 || !(1..=9).contains(&(wide & 127)) {
                return None;
            }
            let mut line = Vec::new();
            for _ in 0..points {
                line.push([f32::from(r.i16()?) / 2.0, f32::from(r.i16()?) / 2.0]);
            }
            let free = len / (speed / 3.6) + 4.0;
            if one >= 0 {
                lanes.push(Lane { a, b, free, cap, road });
            }
            if one <= 0 {
                lanes.push(Lane { a: b, b: a, free, cap, road });
            }
            roads.push(Road { class, line, lanes: Vec::new(), wide: usize::from(wide & 127), ramp: wide > 127 });
        }
        let zones = (0..z).map(|_| r.index(n)).collect::<Option<Vec<_>>>()?;
        let slow = f64::from(r.f32(0.05, 5.0)?);
        let mut everyday = Vec::new();
        for (i, &from) in zones.iter().enumerate() {
            let to = zones.iter().map(|&v| Some((v, f64::from(r.f32(0.0, 1e5)?)))).collect::<Option<Vec<_>>>()?;
            everyday.push(Trips { from, to: to.into_iter().enumerate().filter(|&(j, _)| j != i).map(|(_, t)| t).collect() });
        }
        let around = (0..m).map(|_| r.u16().map(f64::from)).collect::<Option<Vec<_>>>()?;
        r.done()?;
        lanes.sort_by_key(|l| l.a);
        let mut first = vec![0u32; n + 1];
        for (i, l) in lanes.iter().enumerate() {
            first[l.a as usize + 1] += 1;
            roads[l.road as usize].lanes.push(i as u32);
        }
        for v in 0..n {
            first[v + 1] += first[v];
        }
        let local = lanes.iter().map(|l| around[l.road as usize]).collect();
        let net = Roads { xy, roads, lanes, first, slow, everyday, local };
        // Every corner must be reachable from every zone.
        let free: Vec<f64> = net.lanes.iter().map(|l| l.free).collect();
        let mut tree = Tree::new(n);
        net.everyday.iter().all(|t| {
            tree.grow(&net, &[t.from], &free);
            tree.dist.iter().all(|d| d.is_finite())
        }).then_some(net)
    }

    /// Trips ending minus trips starting at each corner.
    pub fn balance(&self, trips: &[Trips]) -> Vec<f64> {
        let mut out = vec![0.0; self.xy.len()];
        for t in trips {
            for &(v, n) in &t.to {
                out[t.from as usize] -= n;
                out[v as usize] += n;
            }
        }
        out
    }

    /// Seconds to drive lane `i` when it carries `x`, and how fast that grows.
    fn drive(&self, i: usize, x: f64, day: &Day) -> (f64, f64) {
        if day.closed.contains(&(i as u32)) { (SHUT, 0.0) } else { drive(&self.lanes[i], self.slow, x, day.dry) }
    }

    /// Seconds to drive each lane when the city carries `x`.
    pub fn times(&self, x: &[f64], day: &Day) -> Vec<f64> {
        x.iter().enumerate().map(|(i, &x)| self.drive(i, x, day).0).collect()
    }

    /// Seconds each lane costs everyone when one more car joins it: its own trip, and
    /// what it adds to the trips of those already there.
    pub fn burden(&self, x: &[f64], day: &Day) -> Vec<f64> {
        x.iter().enumerate().map(|(i, &x)| { let (t, slope) = self.drive(i, x, day); t + x * slope }).collect()
    }

    /// Metres of each lane.
    pub fn metres(&self) -> Vec<f64> {
        let long = |r: &Road| r.line.windows(2).map(|p| f64::from(apart(p[0], p[1]))).sum::<f64>();
        self.lanes.iter().map(|l| long(&self.roads[l.road as usize])).collect()
    }

    /// Whether every corner can still be reached from every zone, and every zone from it.
    pub fn joined(&self, day: &Day) -> bool {
        let t = self.times(&vec![0.0; self.lanes.len()], day);
        let mut tree = Tree::new(self.xy.len());
        self.everyday.iter().all(|z| {
            tree.grow(self, &[z.from], &t);
            z.to.iter().all(|&(v, _)| tree.dist[v as usize] < SHUT)
        })
    }

    /// Move whatever drives on closed lanes to the quickest way around them.
    pub fn detour(&self, x: &mut [f64], day: &Day) {
        let t = self.times(x, day);
        let mut tree = Tree::new(self.xy.len());
        for &i in &day.closed {
            let i = i as usize;
            let around = [Trips { from: self.lanes[i].a, to: vec![(self.lanes[i].b, std::mem::take(&mut x[i]))] }];
            for (x, y) in x.iter_mut().zip(self.load(&mut tree, &t, &around).0) {
                *x += y;
            }
        }
    }

    /// Settle traffic until it is within `gap` of balance or `rounds` run out.
    /// `led` is traffic that keeps to its route whatever happens. `warm` must already
    /// carry every trip, and `led`.
    pub fn settle(&self, trips: &[Trips], day: &Day, led: Option<&[f64]>, warm: Option<Vec<f64>>, gap: f64, rounds: usize) -> Flow {
        let m = self.lanes.len();
        let mut tree = Tree::new(self.xy.len());
        let cold = warm.is_none();
        let mut x = warm.unwrap_or_else(|| self.load(&mut tree, &self.times(&vec![0.0; m], day), trips).0);
        if let (Some(led), true) = (led, cold) {
            x.iter_mut().zip(led).for_each(|(x, l)| *x += l);
        }
        let mut last: Option<Vec<f64>> = None;
        let mut off = 1.0;
        for _ in 0..rounds {
            let t = self.times(&x, day);
            let spent: f64 = t.iter().zip(&x).map(|(t, x)| t * x).sum();
            let (mut y, mut least) = self.load(&mut tree, &t, trips);
            for (i, &l) in led.into_iter().flatten().enumerate() {
                y[i] += l;
                least += l * t[i];
            }
            off = (spent - least) / spent.max(1e-12);
            if off < gap {
                break;
            }
            // Blend with the last direction so rounds don't undo each other.
            let blend = last.as_ref().map_or(0.0, |p| {
                let (mut a, mut b) = (0.0, 0.0);
                for i in 0..m {
                    let bend = self.drive(i, x[i], day).1;
                    a += bend * (p[i] - x[i]) * (y[i] - x[i]);
                    b += bend * (p[i] - x[i]) * (y[i] - p[i]);
                }
                if b != 0.0 && a / b > 0.0 { (a / b).min(0.99) } else { 0.0 }
            });
            let goal: Vec<f64> = match &last {
                Some(p) => (0..m).map(|i| blend * p[i] + (1.0 - blend) * y[i]).collect(),
                None => y,
            };
            let (mut lo, mut hi) = (0.0, 1.0);
            for _ in 0..18 {
                let s = (lo + hi) / 2.0;
                let slope: f64 = (0..m).map(|i| (goal[i] - x[i]) * self.drive(i, x[i] + s * (goal[i] - x[i]), day).0).sum();
                if slope > 0.0 { hi = s } else { lo = s }
            }
            let s = (lo + hi) / 2.0;
            for i in 0..m {
                x[i] += s * (goal[i] - x[i]);
            }
            last = Some(goal);
        }
        Flow { x, gap: off }
    }

    /// Send every trip down its quickest route. Also returns the total time that takes, in seconds.
    pub fn load(&self, tree: &mut Tree, t: &[f64], trips: &[Trips]) -> (Vec<f64>, f64) {
        let mut y = vec![0.0; self.lanes.len()];
        let mut total = 0.0;
        let mut carry = vec![0.0; self.xy.len()];
        for one in trips {
            tree.grow(self, &[one.from], t);
            carry.fill(0.0);
            for &(v, n) in &one.to {
                carry[v as usize] += n;
                total += n * tree.dist[v as usize];
            }
            for &v in tree.order.iter().skip(1).rev() {
                let c = carry[v as usize];
                if c > 0.0 {
                    let e = tree.via[v as usize] as usize;
                    y[e] += c;
                    carry[self.lanes[e].a as usize] += c;
                }
            }
        }
        (y, total)
    }
}

pub fn scale(trips: &mut [Trips], by: f64) {
    trips.iter_mut().flat_map(|t| &mut t.to).for_each(|(_, n)| *n *= by);
}

/// Quickest routes from one corner, or the nearest of several, to all others (Dijkstra), reusing its memory.
pub struct Tree {
    pub dist: Vec<f64>,
    via: Vec<u32>,
    order: Vec<u32>,
    done: Vec<bool>,
    heap: BinaryHeap<Next>,
}

#[derive(PartialEq)]
struct Next(f64, u32);
impl Eq for Next {}
impl Ord for Next {
    fn cmp(&self, o: &Self) -> Ordering {
        o.0.total_cmp(&self.0).then(o.1.cmp(&self.1))
    }
}
impl PartialOrd for Next {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}

impl Tree {
    /// Lanes on the route to `v`, last one first.
    pub fn path<'a>(&'a self, net: &'a Roads, v: u32) -> impl Iterator<Item = usize> + 'a {
        let mut at = v;
        std::iter::from_fn(move || {
            (self.dist[at as usize] > 0.0).then(|| {
                let l = self.via[at as usize] as usize;
                at = net.lanes[l].a;
                l
            })
        })
    }

    pub fn new(n: usize) -> Self {
        Tree { dist: vec![0.0; n], via: vec![0; n], order: Vec::new(), done: vec![false; n], heap: BinaryHeap::new() }
    }

    pub fn grow(&mut self, net: &Roads, from: &[u32], t: &[f64]) {
        self.dist.fill(f64::INFINITY);
        self.done.fill(false);
        self.order.clear();
        for &v in from {
            self.dist[v as usize] = 0.0;
            self.heap.push(Next(0.0, v));
        }
        while let Some(Next(d, v)) = self.heap.pop() {
            if std::mem::replace(&mut self.done[v as usize], true) {
                continue;
            }
            self.order.push(v);
            for e in net.first[v as usize]..net.first[v as usize + 1] {
                let (w, nd) = (net.lanes[e as usize].b, d + t[e as usize]);
                if nd < self.dist[w as usize] {
                    self.dist[w as usize] = nd;
                    self.via[w as usize] = e;
                    self.heap.push(Next(nd, w));
                }
            }
        }
    }
}
