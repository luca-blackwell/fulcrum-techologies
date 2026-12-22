//! Blocked roads. Re-settling traffic for every road takes minutes, so it was
//! done ahead of time (`study`, saved as blocks.bin). The block a visitor makes
//! is still simulated live, on a day the study never saw.

use crate::bytes::Reader;
use crate::rng::Rng;
use crate::roads::Roads;
use crate::search::{scatter, Evidence, Search, Trust};

const COUNTERS: usize = 80;
const TRIP_NOISE: f64 = 0.15; // how much each pair of areas varies day to day
const DAYS_BEFORE: f64 = 10.0; // ordinary days Atlas has already seen
const COUNT_NOISE: f64 = 0.03; // how wrong a counter is
/// Quieter roads leave too little trace to be worth offering, vehicles an hour.
const MIN_FLOW: f64 = 900.0;
const GAP: f64 = 3e-4;
const ROUNDS: usize = 60;
pub const TRUST: Trust = Trust { model_error: 0.05, widen: 2.2 };

pub struct Blocks {
    pub net: Roads,
    pub search: Search,
    /// Road behind each place in the search.
    pub roads: Vec<u32>,
    counters: Vec<u32>,
    normal: Vec<f64>,
}

/// What the ahead-of-time study found.
pub struct Study {
    pub counters: Vec<u32>,
    pub roads: Vec<u32>,
    pub normal: Vec<f32>,
    pub jitter: Vec<f32>,
    /// Change at each counter, road by road.
    pub react: Vec<i16>,
}

/// What a day looks like to Atlas before and after, plus the true flows for drawing.
pub struct Day {
    pub evidence: Evidence,
    /// Change per road, vehicles an hour. For the picture only.
    pub shift: Vec<f32>,
}

impl Study {
    /// Which roads can be blocked, and where the counters go.
    pub fn plan(net: &Roads, inside: impl Fn([f32; 2]) -> bool) -> Self {
        let normal = net.settle(&net.trips, None, None, 1e-5, 1500).x;
        let flow = |r: usize| net.roads[r].lanes.iter().map(|&l| normal[l as usize]).sum::<f64>();
        let roads: Vec<u32> = (0..net.roads.len())
            .filter(|&r| inside(net.roads[r].mid) && flow(r) > MIN_FLOW)
            .map(|r| r as u32)
            .collect();
        let mids: Vec<[f32; 2]> = net.lanes.iter().map(|l| net.roads[l.road as usize].mid).collect();
        let busy: Vec<u32> = (0..net.lanes.len() as u32)
            .filter(|&l| normal[l as usize] > 250.0 && inside(mids[l as usize]))
            .collect();
        Study {
            counters: scatter(&mids, &busy, COUNTERS),
            roads,
            normal: normal.iter().map(|&x| x as f32).collect(),
            jitter: Vec::new(),
            react: Vec::new(),
        }
    }

    /// Change at every counter when `road` is blocked and nothing else differs.
    pub fn react_to(&self, net: &Roads, road: u32) -> Vec<i16> {
        let normal: Vec<f64> = self.normal.iter().map(|&x| f64::from(x)).collect();
        let x = net.settle(&net.trips, Some(road), Some(&normal), 1e-4, 150).x;
        self.counters.iter().map(|&l| (x[l as usize] - normal[l as usize]).round() as i16).collect()
    }

    /// Change at every counter between two ordinary days.
    pub fn ordinary(&self, net: &Roads, seed: u32) -> Vec<f64> {
        let normal: Vec<f64> = self.normal.iter().map(|&x| f64::from(x)).collect();
        let mut rng = Rng::new(seed);
        let a = net.settle(&day(net, &mut rng, 1.0), None, Some(&normal), GAP, ROUNDS).x;
        let b = net.settle(&day(net, &mut rng, 1.0), None, Some(&normal), GAP, ROUNDS).x;
        self.counters.iter().map(|&l| b[l as usize] - a[l as usize]).collect()
    }

    /// blocks.bin: u32 lanes, u32 counters, u32 roads, then the fields in order.
    pub fn save(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for n in [self.normal.len(), self.counters.len(), self.roads.len()] {
            out.extend((n as u32).to_le_bytes());
        }
        out.extend(self.counters.iter().chain(&self.roads).flat_map(|&v| (v as u16).to_le_bytes()));
        out.extend(self.normal.iter().chain(&self.jitter).flat_map(|v| v.to_le_bytes()));
        out.extend(self.react.iter().flat_map(|v| v.to_le_bytes()));
        out
    }

    pub fn parse(bytes: &[u8], net: &Roads) -> Option<Self> {
        let mut r = Reader(bytes);
        let (l, c, n) = (r.count(80_000)?, r.count(400)?, r.count(40_000)?);
        if l != net.lanes.len() {
            return None;
        }
        let study = Study {
            counters: (0..c).map(|_| r.index(l)).collect::<Option<_>>()?,
            roads: (0..n).map(|_| r.index(net.roads.len())).collect::<Option<_>>()?,
            normal: (0..l).map(|_| r.f32(0.0, 1e6)).collect::<Option<_>>()?,
            jitter: (0..c * c).map(|_| r.f32(-1e12, 1e12)).collect::<Option<_>>()?,
            react: (0..c * n).map(|_| r.i16()).collect::<Option<_>>()?,
        };
        r.done()?;
        (0..c).all(|i| study.jitter[i * c + i] > 0.0).then_some(study)
    }
}

/// Trips on an average of `n` days.
fn day(net: &Roads, rng: &mut Rng, n: f64) -> Vec<f64> {
    let sd = TRIP_NOISE / n.sqrt();
    net.trips.iter().map(|t| t * (1.0 + sd * rng.gauss()).max(0.0)).collect()
}

impl Blocks {
    pub fn new(net: Roads, s: Study, trust: Trust) -> Self {
        let c = s.counters.len();
        let normal: Vec<f64> = s.normal.iter().map(|&x| f64::from(x)).collect();
        let mut jitter: Vec<f64> = s.jitter.iter().map(|&x| f64::from(x)).collect();
        for (i, &l) in s.counters.iter().enumerate() {
            jitter[i * c + i] += 2.0 * (COUNT_NOISE * normal[l as usize]).powi(2) + 25.0;
        }
        let search = Search {
            places: s.roads.iter().map(|&r| net.roads[r as usize].mid).collect(),
            barred: vec![false; s.roads.len()],
            sensors: s.counters.iter().map(|&l| net.roads[net.lanes[l as usize].road as usize].mid).collect(),
            react: (0..c).map(|i| (0..s.roads.len()).map(|r| f64::from(s.react[r * c + i])).collect()).collect(),
            jitter,
            any_size: false,
            trust,
        };
        Blocks { net, search, roads: s.roads, counters: s.counters, normal }
    }

    /// Block the road at `place`: ten ordinary days, then one with it shut.
    pub fn block(&self, place: u32, seed: u32) -> Day {
        let mut rng = Rng::new(seed);
        let road = self.roads[place as usize];
        let a = self.net.settle(&day(&self.net, &mut rng, DAYS_BEFORE), None, Some(&self.normal), GAP, ROUNDS).x;
        let b = self.net.settle(&day(&self.net, &mut rng, 1.0), Some(road), Some(&self.normal), GAP, ROUNDS).x;
        let mut count = |x: &[f64], l: u32, n: f64| x[l as usize] + COUNT_NOISE / n.sqrt() * self.normal[l as usize] * rng.gauss();
        let change = self.counters.iter().map(|&l| count(&b, l, 1.0) - count(&a, l, DAYS_BEFORE)).collect();
        let shift = |r: &crate::roads::Road| r.lanes.iter().map(|&l| b[l as usize] - a[l as usize]).sum::<f64>() as f32;
        Day { evidence: Evidence { change, shrink: (1.0 + 1.0 / DAYS_BEFORE) / 2.0 }, shift: self.net.roads.iter().map(shift).collect() }
    }
}
