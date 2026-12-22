//! Burst pipes. `World` is the real city with a burst Atlas isn't told about;
//! `build` makes the search that tries to find it.
//!
//! One linear solve per sensor gives how that sensor would react to a burst at
//! every junction at once, so all suspects are compared without simulating each.

use crate::rng::Rng;
use crate::search::{scatter, Evidence, Search, Trust};
use crate::water::{Net, State};

const PRESSURE: usize = 40;
const FLOW: usize = 40;
/// Readings averaged before the burst and after it.
const READINGS: usize = 12;
const PRESSURE_NOISE: f64 = 0.05; // metres of head
const FLOW_NOISE: f64 = 0.01; // share of normal flow
const DEMAND_NOISE: f64 = 0.2; // share of each junction's demand
const PIPE_NOISE: f64 = 0.1; // how wrong Atlas's idea of each pipe is
const BURST: f64 = 0.03; // m³/s, about 475 gallons a minute
pub const TRUST: Trust = Trust { model_error: 0.15, widen: 4.5 };

pub struct Pipes {
    pub net: Net,
    pub search: Search,
    meters: Meters,
}

struct Meters {
    nodes: Vec<u32>,
    pipes: Vec<u32>,
    noise: Vec<f64>,
}

impl Meters {
    fn place(net: &Net, normal: &State) -> Self {
        let all: Vec<u32> = (0..net.xy.len() as u32).filter(|&v| !net.fixed[v as usize]).collect();
        let nodes = scatter(&net.xy, &all, PRESSURE);
        // Every pipe leaving an inlet has a meter; the rest sit on busy pipes across town.
        let inlet = |k: u32| {
            let (a, b) = net.ends[k as usize];
            net.fixed[a as usize] != net.fixed[b as usize]
        };
        let every = 0..net.ends.len() as u32;
        let mut pipes: Vec<u32> = every.clone().filter(|&k| inlet(k)).take(FLOW - 1).collect();
        let mut busy: Vec<u32> = every.filter(|&k| net.diam[k as usize] >= 0.18 && !inlet(k)).collect();
        busy.sort_by(|&a, &b| normal.q[b as usize].abs().total_cmp(&normal.q[a as usize].abs()));
        let more = FLOW - pipes.len();
        pipes.extend(busy.iter().step_by((busy.len() / 2 / more).max(1)).take(more));
        let noise = nodes
            .iter()
            .map(|_| PRESSURE_NOISE)
            .chain(pipes.iter().map(|&k| FLOW_NOISE * normal.q[k as usize].abs() + 1e-4))
            .collect();
        Meters { nodes, pipes, noise }
    }

    /// One reading, with instrument noise averaged over `n` samples.
    fn read(&self, s: &State, rng: &mut Rng, n: f64) -> Vec<f64> {
        let values = self.nodes.iter().map(|&v| s.h[v as usize]).chain(self.pipes.iter().map(|&k| s.q[k as usize]));
        values.zip(&self.noise).map(|(v, sd)| v + sd / n.sqrt() * rng.gauss()).collect()
    }
}

impl Pipes {
    pub fn new(net: Net, trust: Trust) -> Self {
        let (normal, g) = net.solve(&net.resistance(None), &net.base, None);
        let meters = Meters::place(&net, &normal);
        let (react, jitter) = reactions(&net, &meters, &g);
        let mid = |k: u32| {
            let (a, b) = net.ends[k as usize];
            let (p, q) = (net.xy[a as usize], net.xy[b as usize]);
            [(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0]
        };
        let sensors =
            meters.nodes.iter().map(|&v| net.xy[v as usize]).chain(meters.pipes.iter().map(|&k| mid(k))).collect();
        let search =
            Search { places: net.xy.clone(), barred: net.fixed.clone(), sensors, react, jitter, any_size: true, trust };
        Pipes { net, search, meters }
    }

    /// Burst the pipe at `leak` in a city whose real pipes differ from the plans
    /// and whose demand never stands still. Returns only what the sensors saw.
    pub fn burst(&self, leak: u32, seed: u32) -> Evidence {
        let net = &self.net;
        let mut rng = Rng::new(seed);
        let rough: Vec<f64> = net.ends.iter().map(|_| (1.0 + PIPE_NOISE * rng.gauss()).max(0.5)).collect();
        let res = net.resistance(Some(&rough));
        let n = READINGS as f64;
        let (mut state, _) = net.solve(&res, &demand(net, &mut rng, n), None);
        let before = self.meters.read(&state, &mut rng, n);
        let mut after = vec![0.0; before.len()];
        for _ in 0..READINGS {
            let mut d = demand(net, &mut rng, 1.0);
            d[leak as usize] += BURST;
            state = net.solve(&res, &d, Some(&state)).0;
            for (a, r) in after.iter_mut().zip(self.meters.read(&state, &mut rng, 1.0)) {
                *a += r;
            }
        }
        Evidence { change: after.iter().zip(&before).map(|(a, b)| a / n - b).collect(), shrink: 2.0 / n }
    }
}

fn demand(net: &Net, rng: &mut Rng, n: f64) -> Vec<f64> {
    let sd = DEMAND_NOISE / n.sqrt();
    net.base.iter().map(|b| b * (1.0 + sd * rng.gauss()).max(0.0)).collect()
}

/// Each meter's reaction to 1 m³/s lost at every junction, and its everyday jitter.
fn reactions(net: &Net, meters: &Meters, g: &[f64]) -> (Vec<Vec<f64>>, Vec<f64>) {
    let f = net.factor(g);
    let n = net.xy.len();
    let pressure = meters.nodes.iter().map(|&v| vec![(v, -1.0)]);
    let flow = meters.pipes.iter().map(|&k| {
        let (a, b) = net.ends[k as usize];
        vec![(a, -g[k as usize]), (b, g[k as usize])]
    });
    let react: Vec<Vec<f64>> = pressure
        .chain(flow)
        .map(|pushes| {
            let mut e = vec![0.0; n];
            for (v, x) in pushes {
                if !net.fixed[v as usize] {
                    e[v as usize] += x;
                }
            }
            net.pattern.solve(&f, &e)
        })
        .collect();
    let s = react.len();
    let var: Vec<f64> = net.base.iter().map(|b| (DEMAND_NOISE * b).powi(2)).collect();
    let mut jitter = vec![0.0; s * s];
    for i in 0..s {
        for j in 0..=i {
            let mut c: f64 = (0..n).map(|v| react[i][v] * react[j][v] * var[v]).sum();
            if i == j {
                c += meters.noise[i].powi(2);
            }
            jitter[i * s + j] = c;
            jitter[j * s + i] = c;
        }
    }
    (react, jitter)
}
