//! Atlas engine. Runs in the browser as WebAssembly with no imports, so the
//! same burst and seed give the same answer on every machine.

pub mod detective;
pub mod rng;
pub mod sparse;
pub mod wasm;
pub mod water;

use detective::{Belief, Detective, Sensors, Trust, World};
use water::Net;

pub const TRUST: Trust = Trust { model_error: 0.15, widen: 4.5 };

pub struct Atlas {
    pub net: Net,
    pub sensors: Sensors,
    pub detective: Detective,
}

impl Atlas {
    pub fn new(net: Net, trust: Trust) -> Self {
        let (normal, g) = net.solve(&net.resistance(None), &net.base, None);
        let sensors = Sensors::place(&net, &normal);
        let detective = Detective::new(&net, &sensors, &g, trust);
        Atlas { net, sensors, detective }
    }

    /// pipes.bin: u32 junctions, u32 pipes, then f32 x,y per junction, then
    /// u16 a, u16 b, f32 length (m), f32 diameter (m) per pipe. Little endian.
    pub fn parse(bytes: &[u8]) -> Net {
        let u32_at = |o: usize| u32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        let u16_at = |o: usize| u32::from(u16::from_le_bytes(bytes[o..o + 2].try_into().unwrap()));
        let f32_at = |o: usize| f32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        let (n, m) = (u32_at(0) as usize, u32_at(4) as usize);
        let xy = (0..n).map(|i| [f32_at(8 + 8 * i), f32_at(12 + 8 * i)]).collect();
        let at = |k: usize| 8 + 8 * n + 12 * k;
        Net::new(
            xy,
            (0..m).map(|k| (u16_at(at(k)), u16_at(at(k) + 2))).collect(),
            (0..m).map(|k| f64::from(f32_at(at(k) + 4))).collect(),
            (0..m).map(|k| f64::from(f32_at(at(k) + 8))).collect(),
        )
    }
}

/// One burst being investigated.
pub struct Case {
    world: World,
    sum: Vec<f64>,
    count: f64,
}

impl Case {
    pub fn new(a: &Atlas, leak: u32, size: f64, seed: u32) -> Self {
        let world = World::new(&a.net, &a.sensors, leak, size, seed);
        let sum = vec![0.0; world.before.len()];
        Case { world, sum, count: 0.0 }
    }

    pub fn count(&self) -> f64 {
        self.count
    }

    pub fn change(&self) -> Vec<f64> {
        self.sum.iter().zip(&self.world.before).map(|(s, b)| s / self.count - b).collect()
    }

    /// Take one more reading of every sensor.
    pub fn read(&mut self, a: &Atlas) {
        for (s, r) in self.sum.iter_mut().zip(self.world.reading(&a.net, &a.sensors)) {
            *s += r;
        }
        self.count += 1.0;
    }

    /// What Atlas believes once the first `heard` sensors have reported.
    pub fn think(&self, a: &Atlas, heard: usize) -> Belief {
        a.detective.think(&self.change(), self.count, heard)
    }
}

/// A crew hears a burst within this distance of where it stops.
pub const HEARING: f32 = 300.0;

/// Where the crew goes, in order: the likeliest spot, then the likeliest one
/// outside everything already checked.
pub fn route(net: &Net, b: &Belief, stops: usize) -> Vec<u32> {
    let mut open: Vec<bool> = net.fixed.iter().map(|f| !f).collect();
    let mut out = Vec::new();
    while out.len() < stops {
        let mut best: Option<usize> = None;
        for v in 0..open.len() {
            if open[v] && best.map_or(true, |w| b.p[v] > b.p[w]) {
                best = Some(v);
            }
        }
        let Some(s) = best else { break };
        out.push(s as u32);
        for v in 0..open.len() {
            open[v] &= apart(net, s, v) > HEARING;
        }
    }
    out
}

fn apart(net: &Net, a: usize, b: usize) -> f32 {
    let (p, q) = (net.xy[a], net.xy[b]);
    ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt()
}

/// How many stops the crew needs to hear the burst.
pub fn crew(net: &Net, b: &Belief, leak: u32) -> usize {
    let r = route(net, b, 200);
    r.iter().position(|&v| apart(net, v as usize, leak as usize) <= HEARING).map_or(999, |i| i + 1)
}
