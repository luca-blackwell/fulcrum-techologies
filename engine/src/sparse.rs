//! Sparse LDLᵀ for the pipe network. The street pattern never changes, so the
//! elimination order and fill pattern are found once and only numbers change.

use std::collections::BTreeSet;

pub struct Pattern {
    n: usize,
    /// Elimination position -> node.
    perm: Vec<u32>,
    /// Node -> elimination position, or -1 for a node held at a known level.
    inv: Vec<i32>,
    col: Vec<usize>,
    row: Vec<u32>,
    /// Where each pipe's off-diagonal entry lives, if both ends are free.
    slot: Vec<Option<u32>>,
    ends: Vec<(u32, u32)>,
}

pub struct Factor {
    d: Vec<f64>,
    l: Vec<f64>,
}

impl Pattern {
    pub fn new(n: usize, ends: &[(u32, u32)], fixed: &[bool]) -> Self {
        let mut adj: Vec<BTreeSet<u32>> = vec![BTreeSet::new(); n];
        for &(a, b) in ends {
            if a != b && !fixed[a as usize] && !fixed[b as usize] {
                adj[a as usize].insert(b);
                adj[b as usize].insert(a);
            }
        }
        // Minimum degree: always eliminate the node with the fewest neighbours left.
        let mut queue: BTreeSet<(usize, u32)> =
            (0..n as u32).filter(|&v| !fixed[v as usize]).map(|v| (adj[v as usize].len(), v)).collect();
        let mut perm = Vec::with_capacity(queue.len());
        let mut cols: Vec<Vec<u32>> = Vec::with_capacity(queue.len());
        while let Some((_, v)) = queue.pop_first() {
            let near: Vec<u32> = std::mem::take(&mut adj[v as usize]).into_iter().collect();
            for &u in &near {
                queue.remove(&(adj[u as usize].len(), u));
                adj[u as usize].remove(&v);
                for &w in &near {
                    if w != u {
                        adj[u as usize].insert(w);
                    }
                }
                queue.insert((adj[u as usize].len(), u));
            }
            perm.push(v);
            cols.push(near);
        }
        let mut inv = vec![-1i32; n];
        for (i, &v) in perm.iter().enumerate() {
            inv[v as usize] = i as i32;
        }
        let mut col = vec![0usize];
        let mut row = Vec::new();
        for c in &cols {
            let mut r: Vec<u32> = c.iter().map(|&v| inv[v as usize] as u32).collect();
            r.sort_unstable();
            row.extend(r);
            col.push(row.len());
        }
        let slot = ends
            .iter()
            .map(|&(a, b)| {
                let (a, b) = (inv[a as usize], inv[b as usize]);
                if a < 0 || b < 0 || a == b {
                    return None;
                }
                let (lo, hi) = (a.min(b) as usize, a.max(b) as u32);
                (col[lo]..col[lo + 1]).find(|&j| row[j] == hi).map(|j| j as u32)
            })
            .collect();
        Pattern { n, perm, inv, col, row, slot, ends: ends.to_vec() }
    }

    /// Factor the weighted Laplacian with conductance `g` per pipe.
    pub fn factor(&self, g: &[f64]) -> Factor {
        let mut d = vec![0.0; self.perm.len()];
        let mut l = vec![0.0; self.row.len()];
        for (k, &(a, b)) in self.ends.iter().enumerate() {
            if a == b {
                continue;
            }
            for v in [a, b] {
                let i = self.inv[v as usize];
                if i >= 0 {
                    d[i as usize] += g[k];
                }
            }
            if let Some(s) = self.slot[k] {
                l[s as usize] -= g[k];
            }
        }
        for j in 0..d.len() {
            let (s, t) = (self.col[j], self.col[j + 1]);
            for x in s..t {
                let c = self.row[x] as usize;
                let f = l[x] / d[j];
                d[c] -= f * l[x];
                let mut y = self.col[c];
                for z in x + 1..t {
                    while self.row[y] != self.row[z] {
                        y += 1;
                    }
                    l[y] -= f * l[z];
                }
            }
            for v in &mut l[s..t] {
                *v /= d[j];
            }
        }
        Factor { d, l }
    }

    pub fn solve(&self, f: &Factor, rhs: &[f64]) -> Vec<f64> {
        let mut x: Vec<f64> = self.perm.iter().map(|&v| rhs[v as usize]).collect();
        for j in 0..x.len() {
            let v = x[j];
            if v != 0.0 {
                for k in self.col[j]..self.col[j + 1] {
                    x[self.row[k] as usize] -= f.l[k] * v;
                }
            }
        }
        for j in (0..x.len()).rev() {
            let mut v = x[j] / f.d[j];
            for k in self.col[j]..self.col[j + 1] {
                v -= f.l[k] * x[self.row[k] as usize];
            }
            x[j] = v;
        }
        let mut out = vec![0.0; self.n];
        for (i, &v) in self.perm.iter().enumerate() {
            out[v as usize] = x[i];
        }
        out
    }
}
