//! Traffic. Every driver takes the quickest route given everyone else's choice
//! (user equilibrium), found with the bi-conjugate Frank–Wolfe method.

use crate::bytes::{Reader, FAR};
use crate::search::{apart, scatter};
use std::cmp::Ordering;
use std::collections::BinaryHeap;

pub struct Road {
    pub a: u32,
    pub b: u32,
    /// Middle of the road.
    pub mid: [f32; 2],
    /// One-way lanes that belong to it, as positions in `Roads::lanes`.
    pub lanes: Vec<u32>,
}

pub struct Lane {
    pub a: u32,
    pub b: u32,
    /// Seconds to drive it when empty.
    free: f64,
    /// Vehicles an hour before it clogs.
    cap: f64,
    pub road: u32,
}

pub struct Roads {
    pub xy: Vec<[f32; 2]>,
    pub roads: Vec<Road>,
    pub lanes: Vec<Lane>,
    /// lanes[first[v]..first[v + 1]] leave corner v.
    first: Vec<u32>,
    zones: Vec<u32>,
    /// Vehicles an hour between each pair of zones.
    pub trips: Vec<f64>,
}

const ZONES: usize = 80;
const TOTAL: f64 = 62_000.0;
/// What is left of a blocked road.
const BLOCKED: f64 = 0.02;

pub struct Flow {
    /// Vehicles an hour per lane.
    pub x: Vec<f64>,
    /// How far from perfect balance the answer is (0 = perfect).
    pub gap: f64,
}

impl Roads {
    /// roads.bin: u32 corners, u32 roads; per corner f32 x, y, share of trips; per
    /// road u16 a, u16 b, u8 class, i8 one-way, u8 points, u8 0, u16 capacity,
    /// u16 km/h, f32 length, then i16 x,y per point in half metres.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        let (n, m) = (r.count(20_000)?, r.count(40_000)?);
        let (mut xy, mut pull) = (Vec::new(), Vec::new());
        for _ in 0..n {
            xy.push([r.f32(-FAR, FAR)?, r.f32(-FAR, FAR)?]);
            pull.push(f64::from(r.f32(0.0, 1.0)?));
        }
        let (mut roads, mut lanes) = (Vec::new(), Vec::new());
        for road in 0..m as u32 {
            let (a, b) = (r.index(n)?, r.index(n)?);
            let (_class, one, points, _) = (r.u8()?, r.u8()? as i8, r.u8()?, r.u8()?);
            let (cap, speed) = (f64::from(r.u16()?), f64::from(r.u16()?));
            let len = f64::from(r.f32(0.0, FAR)?);
            if points < 2 || cap < 1.0 || speed < 1.0 {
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
            roads.push(Road { a, b, mid: middle(&line), lanes: Vec::new() });
        }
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
        let mut net = Roads { xy, roads, lanes, first, zones: Vec::new(), trips: Vec::new() };
        net.set_trips(&pull);
        // Every corner must be reachable from every zone.
        let free: Vec<f64> = net.lanes.iter().map(|l| l.free).collect();
        let mut tree = Tree::new(n);
        net.zones.iter().all(|&z| {
            tree.grow(&net, z, &free);
            tree.dist.iter().all(|d| d.is_finite())
        }).then_some(net)
    }

    /// Trips between zones: more between bigger places, fewer between distant ones.
    fn set_trips(&mut self, pull: &[f64]) {
        let mut order: Vec<u32> = (0..self.xy.len() as u32).collect();
        order.sort_by(|&a, &b| pull[b as usize].total_cmp(&pull[a as usize]).then(a.cmp(&b)));
        let busy = &order[..order.len() / 3 + 1];
        self.zones = scatter(&self.xy, busy, ZONES);
        let mut weight = vec![0.0; self.zones.len()];
        for (v, p) in pull.iter().enumerate() {
            let near = (0..self.zones.len())
                .min_by(|&i, &j| {
                    let d = |k: usize| apart(self.xy[self.zones[k] as usize], self.xy[v]);
                    d(i).total_cmp(&d(j))
                })
                .unwrap_or(0);
            weight[near] += p;
        }
        let at = |k: usize| self.xy[self.zones[k] as usize];
        let z = self.zones.len();
        self.trips = (0..z * z)
            .map(|k| {
                let (i, j) = (k / z, k % z);
                if i == j { 0.0 } else { weight[i] * weight[j] * f64::from(-apart(at(i), at(j)) / 7000.0).exp() }
            })
            .collect();
        let sum: f64 = self.trips.iter().sum::<f64>().max(1e-12);
        self.trips.iter_mut().for_each(|t| *t *= TOTAL / sum);
    }

    /// Trips ending minus trips starting at each corner.
    pub fn balance(&self, trips: &[f64]) -> Vec<f64> {
        let z = self.zones.len();
        let mut out = vec![0.0; self.xy.len()];
        for (k, t) in trips.iter().enumerate() {
            out[self.zones[k / z] as usize] -= t;
            out[self.zones[k % z] as usize] += t;
        }
        out
    }

    /// Settle traffic until it is within `gap` of balance or `rounds` run out.
    pub fn settle(&self, trips: &[f64], blocked: Option<u32>, warm: Option<&[f64]>, gap: f64, rounds: usize) -> Flow {
        let m = self.lanes.len();
        let cap: Vec<f64> =
            self.lanes.iter().map(|l| if Some(l.road) == blocked { l.cap * BLOCKED } else { l.cap }).collect();
        let time = |x: f64, i: usize| {
            let r = x / cap[i];
            self.lanes[i].free * (1.0 + 0.15 * (r * r) * (r * r))
        };
        let mut tree = Tree::new(self.xy.len());
        let mut x = match warm {
            Some(w) => w.to_vec(),
            None => {
                let free: Vec<f64> = (0..m).map(|i| time(0.0, i)).collect();
                self.load(&mut tree, &free, trips).0
            }
        };
        let mut last: Option<Vec<f64>> = None;
        let mut off = 1.0;
        for _ in 0..rounds {
            let t: Vec<f64> = (0..m).map(|i| time(x[i], i)).collect();
            let spent: f64 = t.iter().zip(&x).map(|(t, x)| t * x).sum();
            let (y, least) = self.load(&mut tree, &t, trips);
            off = (spent - least) / spent.max(1e-12);
            if off < gap {
                break;
            }
            // Blend with the last direction so rounds don't undo each other.
            let blend = last.as_ref().map_or(0.0, |p| {
                let (mut a, mut b) = (0.0, 0.0);
                for i in 0..m {
                    let bend = self.lanes[i].free * 0.6 * x[i].powi(3) / cap[i].powi(4);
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
                let slope: f64 = (0..m).map(|i| (goal[i] - x[i]) * time(x[i] + s * (goal[i] - x[i]), i)).sum();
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

    /// Send every trip down its quickest route. Also returns the total time that takes.
    fn load(&self, tree: &mut Tree, t: &[f64], trips: &[f64]) -> (Vec<f64>, f64) {
        let z = self.zones.len();
        let mut y = vec![0.0; self.lanes.len()];
        let mut total = 0.0;
        let mut carry = vec![0.0; self.xy.len()];
        for i in 0..z {
            tree.grow(self, self.zones[i], t);
            carry.fill(0.0);
            for j in 0..z {
                let v = self.zones[j] as usize;
                carry[v] += trips[i * z + j];
                total += trips[i * z + j] * tree.dist[v];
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

fn middle(line: &[[f32; 2]]) -> [f32; 2] {
    let total: f32 = line.windows(2).map(|w| apart(w[0], w[1])).sum();
    let mut left = total / 2.0;
    for w in line.windows(2) {
        let d = apart(w[0], w[1]);
        if d >= left && d > 0.0 {
            let t = left / d;
            return [w[0][0] + (w[1][0] - w[0][0]) * t, w[0][1] + (w[1][1] - w[0][1]) * t];
        }
        left -= d;
    }
    line[0]
}

/// Quickest routes from one corner to all others (Dijkstra), reusing its memory.
struct Tree {
    dist: Vec<f64>,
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
    fn new(n: usize) -> Self {
        Tree { dist: vec![0.0; n], via: vec![0; n], order: Vec::new(), done: vec![false; n], heap: BinaryHeap::new() }
    }

    fn grow(&mut self, net: &Roads, from: u32, t: &[f64]) {
        self.dist.fill(f64::INFINITY);
        self.done.fill(false);
        self.order.clear();
        self.dist[from as usize] = 0.0;
        self.heap.push(Next(0.0, from));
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
