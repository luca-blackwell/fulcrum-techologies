//! The search. `World` is the real city, with a burst Atlas is not told about.
//! `Detective` only ever receives the sensor readings that `World` hands out.
//!
//! One linear solve per sensor gives how that sensor would react to a burst at
//! every junction at once, so all suspects are compared without simulating each.

use crate::rng::Rng;
use crate::water::{spread, Net, State};

pub const PRESSURE: usize = 40;
pub const FLOW: usize = 40;
/// Readings averaged before the burst, and taken one by one after it.
pub const BEFORE: f64 = 12.0;
pub const READINGS: usize = 12;

const PRESSURE_NOISE: f64 = 0.05; // metres of head
const FLOW_NOISE: f64 = 0.01; // share of normal flow
const DEMAND_NOISE: f64 = 0.2; // share of each junction's demand
const PIPE_NOISE: f64 = 0.1; // how wrong Atlas's idea of each pipe is

/// How far Atlas distrusts its own model, and how much to widen its beliefs.
/// Tuned on simulated bursts, then checked on different ones (examples/measure.rs).
#[derive(Clone, Copy)]
pub struct Trust {
    pub model_error: f64,
    pub widen: f64,
}

pub struct Sensors {
    pub nodes: Vec<u32>,
    pub pipes: Vec<u32>,
    noise: Vec<f64>,
}

impl Sensors {
    pub fn place(net: &Net, normal: &State) -> Self {
        let all: Vec<u32> = (0..net.xy.len() as u32).filter(|&v| !net.fixed[v as usize]).collect();
        let nodes = spread(&net.xy, &all, PRESSURE);
        // Every pipe leaving an inlet has a meter; the rest sit on busy pipes across town.
        let mut pipes: Vec<u32> = (0..net.ends.len() as u32)
            .filter(|&k| net.fixed[net.ends[k as usize].0 as usize] != net.fixed[net.ends[k as usize].1 as usize])
            .collect();
        let mut busy: Vec<u32> = (0..net.ends.len() as u32)
            .filter(|k| net.diam[*k as usize] >= 0.18 && !pipes.contains(k))
            .collect();
        busy.sort_by(|&a, &b| normal.q[b as usize].abs().total_cmp(&normal.q[a as usize].abs()));
        let step = (busy.len() / 2 / (FLOW - pipes.len())).max(1);
        pipes.extend(busy.iter().step_by(step).take(FLOW - pipes.len()));
        let noise = nodes
            .iter()
            .map(|_| PRESSURE_NOISE)
            .chain(pipes.iter().map(|&k| FLOW_NOISE * normal.q[k as usize].abs() + 1e-4))
            .collect();
        Sensors { nodes, pipes, noise }
    }

    fn len(&self) -> usize {
        self.noise.len()
    }

    /// One reading, with instrument noise averaged over `n` samples.
    fn read(&self, s: &State, rng: &mut Rng, n: f64) -> Vec<f64> {
        let values = self.nodes.iter().map(|&v| s.h[v as usize]).chain(self.pipes.iter().map(|&k| s.q[k as usize]));
        values.zip(&self.noise).map(|(v, sd)| v + sd / n.sqrt() * rng.gauss()).collect()
    }
}

/// The true city: real pipes differ from the plans, and demand changes all the time.
pub struct World {
    res: Vec<f64>,
    demand_rng: Rng,
    leak: (u32, f64),
    state: State,
    pub before: Vec<f64>,
}

impl World {
    pub fn new(net: &Net, sensors: &Sensors, leak: u32, size: f64, seed: u32) -> Self {
        let mut rng = Rng::new(seed);
        let rough: Vec<f64> = net.ends.iter().map(|_| (1.0 + PIPE_NOISE * rng.gauss()).max(0.5)).collect();
        let res = net.resistance(Some(&rough));
        let demand = vary(net, &mut rng, BEFORE);
        let (state, _) = net.solve(&res, &demand, None);
        let before = sensors.read(&state, &mut rng, BEFORE);
        World { res, demand_rng: rng, leak: (leak, size), state, before }
    }

    pub fn reading(&mut self, net: &Net, sensors: &Sensors) -> Vec<f64> {
        let mut demand = vary(net, &mut self.demand_rng, 1.0);
        demand[self.leak.0 as usize] += self.leak.1;
        self.state = net.solve(&self.res, &demand, Some(&self.state)).0;
        sensors.read(&self.state, &mut self.demand_rng, 1.0)
    }
}

fn vary(net: &Net, rng: &mut Rng, n: f64) -> Vec<f64> {
    let sd = DEMAND_NOISE / n.sqrt();
    net.base.iter().map(|b| b * (1.0 + sd * rng.gauss()).max(0.0)).collect()
}

pub struct Detective {
    /// Reaction of each sensor (row) to 1 m³/s lost at each junction (column).
    react: Vec<Vec<f64>>,
    /// Ordinary jitter between sensors for one reading, before averaging.
    jitter: Vec<f64>,
    fixed: Vec<bool>,
    pub trust: Trust,
}

pub struct Belief {
    /// Probability per junction.
    pub p: Vec<f32>,
    pub best: u32,
    /// Smallest group of junctions holding 90% of the probability.
    pub likely: Vec<u32>,
}

impl Detective {
    pub fn new(net: &Net, sensors: &Sensors, normal_g: &[f64], trust: Trust) -> Self {
        let f = net.factor(normal_g);
        let n = net.xy.len();
        let mut react = Vec::with_capacity(sensors.len());
        for &v in &sensors.nodes {
            let mut e = vec![0.0; n];
            e[v as usize] = -1.0;
            react.push(net.pattern.solve(&f, &e));
        }
        for &k in &sensors.pipes {
            let (a, b) = net.ends[k as usize];
            let mut e = vec![0.0; n];
            if !net.fixed[a as usize] {
                e[a as usize] = -normal_g[k as usize];
            }
            if !net.fixed[b as usize] {
                e[b as usize] = normal_g[k as usize];
            }
            react.push(net.pattern.solve(&f, &e));
        }
        let s = sensors.len();
        let var: Vec<f64> = net.base.iter().map(|b| (DEMAND_NOISE * b).powi(2)).collect();
        let mut jitter = vec![0.0; s * s];
        for i in 0..s {
            for j in 0..=i {
                let mut c: f64 = (0..n).map(|v| react[i][v] * react[j][v] * var[v]).sum();
                if i == j {
                    c += sensors.noise[i].powi(2);
                }
                jitter[i * s + j] = c;
                jitter[j * s + i] = c;
            }
        }
        Detective { react, jitter, fixed: net.fixed.clone(), trust }
    }

    /// How far each sensor moved compared with an ordinary day (1 = ordinary).
    pub fn surprise(&self, change: &[f64], count: f64) -> Vec<f32> {
        let s = change.len();
        let shrink = 1.0 / BEFORE + 1.0 / count;
        (0..s).map(|i| (change[i] / (self.jitter[i * s + i] * shrink).sqrt()) as f32).collect()
    }

    /// `change` = average after minus average before, from `count` readings after.
    /// Only the first `heard` sensors have reported so far.
    pub fn think(&self, change: &[f64], count: f64, heard: usize) -> Belief {
        let all = change.len();
        let s = heard.clamp(1, all);
        let change = &change[..s];
        let n = self.fixed.len();
        let shrink = 1.0 / BEFORE + 1.0 / count;
        let mut l = vec![0.0; s * s];
        for i in 0..s {
            for j in 0..=i {
                let mut v = self.jitter[i * all + j] * shrink;
                if i == j {
                    v += (self.trust.model_error * change[i]).powi(2) + 1e-14;
                }
                for k in 0..j {
                    v -= l[i * s + k] * l[j * s + k];
                }
                l[i * s + j] = if i == j { v.sqrt() } else { v / l[j * s + j] };
            }
        }
        let whiten = |x: &mut Vec<f64>| {
            for i in 0..s {
                let mut v = x[i];
                for k in 0..i {
                    v -= l[i * s + k] * x[k];
                }
                x[i] = v / l[i * s + i];
            }
        };
        let mut seen = change.to_vec();
        whiten(&mut seen);
        let mut score = vec![f64::MIN; n];
        let mut sig = vec![0.0; s];
        let mut best = 0;
        for v in 0..n {
            if self.fixed[v] {
                continue;
            }
            for i in 0..s {
                sig[i] = self.react[i][v];
            }
            whiten(&mut sig);
            let (mut a, mut b) = (0.0, 0.0);
            for i in 0..s {
                a += sig[i] * seen[i];
                b += sig[i] * sig[i];
            }
            // Best-fitting burst size for this junction; a burst can only lose water.
            score[v] = if a > 0.0 { a * a / b / 2.0 / self.trust.widen } else { 0.0 };
            if score[v] > score[best] {
                best = v;
            }
        }
        let top = score[best];
        let mut p: Vec<f64> = score.iter().map(|x| (x - top).exp()).collect();
        let sum: f64 = p.iter().sum();
        p.iter_mut().for_each(|x| *x /= sum);
        let mut order: Vec<u32> = (0..n as u32).collect();
        order.sort_by(|&a, &b| p[b as usize].total_cmp(&p[a as usize]).then(a.cmp(&b)));
        let mut held = 0.0;
        let mut likely = Vec::new();
        for v in order {
            held += p[v as usize];
            likely.push(v);
            if held >= 0.9 {
                break;
            }
        }
        Belief { p: p.iter().map(|&x| x as f32).collect(), best: best as u32, likely }
    }
}
