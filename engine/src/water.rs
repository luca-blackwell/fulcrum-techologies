//! The water network: steady flow through every pipe (Hazen–Williams), solved
//! with Newton's method.

use crate::bytes::{Reader, FAR};
use crate::search::scatter;
use crate::sparse::{Factor, Pattern};

pub struct Net {
    pub xy: Vec<[f32; 2]>,
    pub ends: Vec<(u32, u32)>,
    len: Vec<f64>,
    pub diam: Vec<f64>,
    /// Nodes held at a known level: the five places water enters.
    pub fixed: Vec<bool>,
    pub inlets: Vec<u32>,
    /// Everyday demand per junction, m³/s, from the street frontage it serves.
    pub base: Vec<f64>,
    pub pattern: Pattern,
}

#[derive(Clone)]
pub struct State {
    /// Head relative to the inlets, metres.
    pub h: Vec<f64>,
    /// Flow per pipe, m³/s.
    pub q: Vec<f64>,
}

const DEMAND_PER_M: f64 = 6e-7;
const INLETS: usize = 5;

impl Net {
    /// pipes.bin: u32 junctions, u32 pipes, then f32 x,y per junction, then
    /// u16 a, u16 b, f32 length (m), f32 diameter (m) per pipe. Little endian.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        let (n, m) = (r.count(20_000)?, r.count(40_000)?);
        let mut xy = Vec::with_capacity(n);
        for _ in 0..n {
            xy.push([r.f32(-FAR, FAR)?, r.f32(-FAR, FAR)?]);
        }
        let (mut ends, mut len, mut diam) = (Vec::new(), Vec::new(), Vec::new());
        for _ in 0..m {
            ends.push((r.index(n)?, r.index(n)?));
            len.push(f64::from(r.f32(0.0, FAR)?));
            diam.push(f64::from(r.f32(0.05, 5.0)?));
        }
        r.done()?;
        let big = diam.iter().filter(|&&d| d >= 0.24).count();
        (big > INLETS && connected(n, &ends)).then(|| Net::new(xy, ends, len, diam))
    }

    fn new(xy: Vec<[f32; 2]>, ends: Vec<(u32, u32)>, len: Vec<f64>, diam: Vec<f64>) -> Self {
        let n = xy.len();
        let mut base = vec![0.0; n];
        for (k, &(a, b)) in ends.iter().enumerate() {
            base[a as usize] += len[k] * DEMAND_PER_M;
            base[b as usize] += len[k] * DEMAND_PER_M;
        }
        let mut big: Vec<u32> = ends
            .iter()
            .zip(&diam)
            .filter(|(_, &d)| d >= 0.24)
            .flat_map(|(&(a, b), _)| [a, b])
            .collect();
        big.sort_unstable();
        big.dedup();
        let inlets = scatter(&xy, &big, INLETS);
        let mut fixed = vec![false; n];
        for &v in &inlets {
            fixed[v as usize] = true;
        }
        let pattern = Pattern::new(n, &ends, &fixed);
        Net { xy, ends, len, diam, fixed, inlets, base, pattern }
    }

    /// Resistance per pipe. `rough` scales each pipe's smoothness around the textbook value.
    pub fn resistance(&self, rough: Option<&[f64]>) -> Vec<f64> {
        (0..self.ends.len())
            .map(|k| {
                let c = 110.0 * rough.map_or(1.0, |r| r[k]);
                10.67 * self.len[k].max(5.0) / (c.powf(1.852) * self.diam[k].powf(4.87))
            })
            .collect()
    }

    /// Returns the steady state and the linearised conductances around it.
    pub fn solve(&self, res: &[f64], demand: &[f64], warm: Option<&State>) -> (State, Vec<f64>) {
        let (n, m) = (self.xy.len(), self.ends.len());
        let mut q = warm.map_or_else(|| vec![0.01; m], |s| s.q.clone());
        let mut g = vec![0.0; m];
        let mut y = vec![0.0; m];
        let mut h = vec![0.0; n];
        for _ in 0..40 {
            let mut rhs: Vec<f64> = demand.iter().map(|d| -d).collect();
            for k in 0..m {
                let hl = res[k] * q[k].abs().max(1e-5).powf(0.852);
                g[k] = 1.0 / (1.852 * hl);
                y[k] = q[k] - g[k] * hl * q[k];
                rhs[self.ends[k].0 as usize] -= y[k];
                rhs[self.ends[k].1 as usize] += y[k];
            }
            h = self.pattern.solve(&self.pattern.factor(&g), &rhs);
            let (mut change, mut total) = (0.0, 0.0);
            for k in 0..m {
                let (a, b) = self.ends[k];
                let next = y[k] + g[k] * (h[a as usize] - h[b as usize]);
                change += (next - q[k]).abs();
                total += next.abs();
                q[k] = next;
            }
            if change < 1e-5 * total {
                break;
            }
        }
        (State { h, q }, g)
    }

    pub fn factor(&self, g: &[f64]) -> Factor {
        self.pattern.factor(g)
    }
}

/// Every junction must be reachable, or the equations have no answer.
fn connected(n: usize, ends: &[(u32, u32)]) -> bool {
    let mut near = vec![Vec::new(); n];
    for &(a, b) in ends {
        near[a as usize].push(b);
        near[b as usize].push(a);
    }
    let mut seen = vec![false; n];
    seen[0] = true;
    let mut todo = vec![0u32];
    let mut count = 0;
    while let Some(v) = todo.pop() {
        count += 1;
        for &w in &near[v as usize] {
            if !std::mem::replace(&mut seen[w as usize], true) {
                todo.push(w);
            }
        }
    }
    count == n
}
