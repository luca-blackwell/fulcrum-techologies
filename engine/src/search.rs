//! The search. It never sees where the break is: it gets one number per sensor,
//! how much that sensor changed, and compares it with the change every possible
//! break would cause.

/// How far Atlas distrusts its own model, and how much to widen its beliefs.
/// Tuned on practice breaks, then checked on different ones (examples/measure.rs).
#[derive(Clone, Copy)]
pub struct Trust {
    pub model_error: f64,
    pub widen: f64,
}

pub struct Search {
    /// Where each possible break is.
    pub places: Vec<[f32; 2]>,
    /// Places a break can't be.
    pub barred: Vec<bool>,
    pub sensors: Vec<[f32; 2]>,
    /// Change at each sensor (row) if the break were at each place (column).
    pub react: Vec<Vec<f64>>,
    /// Ordinary jitter between sensors (sensors × sensors), before averaging.
    pub jitter: Vec<f64>,
    /// The size of the break is unknown, so fit it (a burst can be big or small;
    /// a blocked road is just blocked).
    pub any_size: bool,
    pub trust: Trust,
}

/// What the sensors said: the change at each one, and how much averaging
/// has shrunk their ordinary jitter.
pub struct Evidence {
    pub change: Vec<f64>,
    pub shrink: f64,
}

pub struct Belief {
    /// Probability per place.
    pub p: Vec<f32>,
    /// Smallest group of places holding 90% of the probability, likeliest first.
    pub likely: Vec<u32>,
}

/// A crew notices a break within this distance of where it stops, metres.
pub const HEARING: f32 = 300.0;

impl Search {
    /// Weigh every place using only the first `heard` sensors.
    pub fn think(&self, e: &Evidence, heard: usize) -> Belief {
        let all = e.change.len();
        let s = heard.clamp(1, all);
        let l = self.spread(e, s);
        let whiten = |x: &mut [f64]| {
            for i in 0..s {
                let mut v = x[i];
                for k in 0..i {
                    v -= l[i * s + k] * x[k];
                }
                x[i] = v / l[i * s + i];
            }
        };
        let mut seen = e.change[..s].to_vec();
        whiten(&mut seen);
        let mut sig = vec![0.0; s];
        let score: Vec<f64> = (0..self.places.len())
            .map(|v| {
                if self.barred[v] {
                    return f64::NEG_INFINITY;
                }
                for (x, row) in sig.iter_mut().zip(&self.react) {
                    *x = row[v];
                }
                whiten(&mut sig);
                let match_: f64 = sig.iter().zip(&seen).map(|(a, b)| a * b).sum();
                let size: f64 = sig.iter().map(|a| a * a).sum();
                let fit = if !self.any_size {
                    match_ - size / 2.0
                } else if match_ > 0.0 {
                    match_ * match_ / size / 2.0
                } else {
                    0.0
                };
                fit / self.trust.widen
            })
            .collect();
        Belief::from_scores(&score)
    }

    /// Cholesky factor of how sensors can differ without any break, plus model error.
    fn spread(&self, e: &Evidence, s: usize) -> Vec<f64> {
        let all = e.change.len();
        let mut l = vec![0.0; s * s];
        for i in 0..s {
            for j in 0..=i {
                let mut v = self.jitter[i * all + j] * e.shrink;
                if i == j {
                    v += (self.trust.model_error * e.change[i]).powi(2) + 1e-14;
                }
                for k in 0..j {
                    v -= l[i * s + k] * l[j * s + k];
                }
                l[i * s + j] = if i == j { v.max(1e-18).sqrt() } else { v / l[j * s + j] };
            }
        }
        l
    }

    /// How far each sensor moved compared with an ordinary day (1 = ordinary).
    pub fn surprise(&self, e: &Evidence) -> Vec<f32> {
        let s = e.change.len();
        (0..s).map(|i| (e.change[i] / (self.jitter[i * s + i] * e.shrink).sqrt()) as f32).collect()
    }

    /// Where the crew goes, in order: the likeliest place, then the likeliest one
    /// out of earshot of everywhere already checked.
    pub fn route(&self, b: &Belief, stops: usize) -> Vec<u32> {
        let mut open: Vec<bool> = self.barred.iter().map(|x| !x).collect();
        let mut out = Vec::new();
        while out.len() < stops {
            let next = (0..open.len()).filter(|&v| open[v]).reduce(|a, v| if b.p[v] > b.p[a] { v } else { a });
            let Some(s) = next else { break };
            out.push(s as u32);
            for (v, o) in open.iter_mut().enumerate() {
                *o &= apart(self.places[s], self.places[v]) > HEARING;
            }
        }
        out
    }
}

impl Belief {
    fn from_scores(score: &[f64]) -> Self {
        let top = score.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        let mut p: Vec<f64> = score.iter().map(|x| (x - top).exp()).collect();
        let sum: f64 = p.iter().sum();
        p.iter_mut().for_each(|x| *x /= sum);
        let mut order: Vec<u32> = (0..p.len() as u32).collect();
        order.sort_by(|&a, &b| p[b as usize].total_cmp(&p[a as usize]).then(a.cmp(&b)));
        let mut held = 0.0;
        let enough = order.iter().position(|&v| {
            held += p[v as usize];
            held >= 0.9
        });
        order.truncate(enough.map_or(order.len(), |i| i + 1));
        Belief { p: p.iter().map(|&x| x as f32).collect(), likely: order }
    }
}

pub fn apart(p: [f32; 2], q: [f32; 2]) -> f32 {
    ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt()
}

/// Pick `count` of `from`, each as far as possible from the ones already picked.
pub fn scatter(xy: &[[f32; 2]], from: &[u32], count: usize) -> Vec<u32> {
    let mut out: Vec<u32> = from.first().copied().into_iter().collect();
    let mut near = vec![f32::MAX; from.len()];
    while out.len() < count.min(from.len()) {
        let last = xy[*out.last().unwrap() as usize];
        let mut best = 0;
        for (i, &v) in from.iter().enumerate() {
            let p = xy[v as usize];
            near[i] = near[i].min((p[0] - last[0]).powi(2) + (p[1] - last[1]).powi(2));
            if near[i] > near[best] {
                best = i;
            }
        }
        out.push(from[best]);
    }
    out
}
