//! Distances on the map. Coordinates are metres from the centre.

pub type Point = [f32; 2];

pub fn apart(p: Point, q: Point) -> f32 {
    ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt()
}

/// Distance from `p` to the nearest part of a line.
pub fn from_line(p: Point, line: &[Point]) -> f32 {
    line.windows(2)
        .map(|w| {
            let d = [w[1][0] - w[0][0], w[1][1] - w[0][1]];
            let len = (d[0] * d[0] + d[1] * d[1]).max(1e-6);
            let t = (((p[0] - w[0][0]) * d[0] + (p[1] - w[0][1]) * d[1]) / len).clamp(0.0, 1.0);
            apart(p, [w[0][0] + t * d[0], w[0][1] + t * d[1]])
        })
        .fold(f32::MAX, f32::min)
}

/// Whether `p` is inside an outline.
pub fn inside(p: Point, ring: &[Point]) -> bool {
    let mut odd = false;
    for (i, a) in ring.iter().enumerate() {
        let b = ring[(i + 1) % ring.len()];
        if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] {
            odd = !odd;
        }
    }
    odd
}

/// Position in `xy` of the point nearest to `p`.
pub fn nearest(p: Point, xy: &[Point]) -> Option<usize> {
    (0..xy.len()).min_by(|&i, &j| apart(p, xy[i]).total_cmp(&apart(p, xy[j])))
}

/// Pick `count` of `from`, each as far as possible from the ones already picked.
pub fn scatter(xy: &[Point], from: &[u32], count: usize) -> Vec<u32> {
    let mut out: Vec<u32> = from.first().copied().into_iter().collect();
    let mut near = vec![f32::MAX; from.len()];
    while out.len() < count.min(from.len()) {
        let last = xy[out[out.len() - 1] as usize];
        let mut best = 0;
        for (i, &v) in from.iter().enumerate() {
            near[i] = near[i].min(apart(xy[v as usize], last));
            if near[i] > near[best] {
                best = i;
            }
        }
        out.push(from[best]);
    }
    out
}
