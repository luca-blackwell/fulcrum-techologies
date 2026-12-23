//! Change who drives where until the streets carry what the government counted.
//! cargo run --release --example calibrate -- <data folder> <counts.bin> <rush> [streets]
//!
//! `rush` is how many times as long a trip takes in the evening rush as on empty roads.
//!
//! Each round lets traffic settle, then scales every trip by how far off the counted
//! roads on its route are (matrix estimation from counts, as professional tools do).
//! It also learns how fast each street really is: the map knows the speed limit, but not
//! the lights and the turning cars. A street that carries more than Atlas says must be quicker
//! than it looks, and so must the rest of that street nearby.
//! Zones know nothing of short trips inside a neighborhood, so what is still missing on a street
//! afterwards becomes local traffic that keeps to it.
//! One counted road in five is left out, so there is something honest to check against:
//! check.json lists those, with what was counted and what Atlas says. With `streets` it hides
//! one whole street in five instead, a much harder test, and only writes streets.json.
use atlas_engine::{geo::apart, roads::{Roads, Tree, DRY}};
use std::{env, fs, thread};

const ROUNDS: usize = 60;
const PULL: f64 = 0.55;
const LEARN: f64 = 0.15;
/// Metres along a street after which one count says much less about its speed.
const NEAR: f64 = 800.0;
/// How little a single count is trusted: this is the weight of "the map was right".
const DOUBT: f64 = 0.5;
/// A street is at least and at most this many times as fast as the map says.
const SPEEDS: [f64; 2] = [0.625, 1.35];
/// Where nobody counted: metres after which another count on the same street, or on a street
/// like it, says much less, and how sure each of those is next to a real count.
const SAME: f64 = 250.0;
const SAME_SURE: f64 = 0.4;
const LIKE: f64 = 1500.0;
const LIKE_SURE: f64 = 0.15;
/// At most this much of a street's traffic is short trips.
const SHORT: f64 = 0.5;
const NAMELESS: u32 = u32::MAX;

/// Traffic on each road, both ways.
fn both(net: &Roads, x: &[f64]) -> Vec<f64> {
    net.roads.iter().map(|r| r.lanes.iter().map(|&l| x[l as usize]).sum()).collect()
}

/// How well traffic matches: share explained (R2), typical miss in %, total against total, and
/// the share with GEH below 5, the test road engineers use.
fn fit(got: &[f64], want: &[f64], pick: impl Fn(usize) -> bool) -> String {
    let p: Vec<(f64, f64)> = got.iter().zip(want).enumerate().filter(|&(i, (_, &w))| w > 0.0 && pick(i)).map(|(_, (&g, &w))| (g, w)).collect();
    let n = p.len() as f64;
    let mean = p.iter().map(|q| q.1).sum::<f64>() / n;
    let (miss, vary) = p.iter().fold((0.0, 0.0), |s, q| (s.0 + (q.0 - q.1).powi(2), s.1 + (q.1 - mean).powi(2)));
    let geh = p.iter().filter(|q| (2.0 * (q.0 - q.1).powi(2) / (q.0 + q.1)).sqrt() < 5.0).count() as f64 / n;
    format!("{n} roads, R2 {:.3}, RMSE {:.0}%, total {:.0}%, GEH<5 {:.0}%", 1.0 - miss / vary, (miss / n).sqrt() / mean * 100.0,
        p.iter().map(|q| q.0).sum::<f64>() / p.iter().map(|q| q.1).sum::<f64>() * 100.0, geh * 100.0)
}

/// Make streets that should carry more a little quicker, and the others slower. `miss` is how
/// far off a counted road is. Highways keep their speed: nothing on them hides from the map.
fn learn(net: &Roads, street: &[u32], quick: &mut [f64], miss: &dyn Fn(usize) -> Option<f64>) {
    let known: Vec<(usize, f64)> = (0..street.len()).filter_map(|i| Some((i, miss(i)?))).collect();
    let mid = |i: usize| net.roads[i].line[net.roads[i].line.len() / 2];
    for (i, road) in net.roads.iter().enumerate().filter(|(_, r)| r.class > 0 || r.ramp) {
        let (mut sum, mut weight) = (0.0, DOUBT);
        for &(j, off) in &known {
            if i == j || (street[i] == street[j] && street[i] != NAMELESS && road.ramp == net.roads[j].ramp) {
                let near = (-f64::from(apart(mid(i), mid(j))) / NEAR).exp();
                sum += near * off;
                weight += near;
            }
        }
        quick[i] = (quick[i] * 0.985 + LEARN * sum / weight).clamp(SPEEDS[0].ln(), SPEEDS[1].ln());
    }
}

/// What each road should carry, and how sure that is. Where nobody counted, the nearest counts
/// on the same street say it, less surely.
fn goals(net: &Roads, street: &[u32], known: &dyn Fn(usize) -> Option<f64>) -> Vec<(f64, f64)> {
    let mid = |i: usize| net.roads[i].line[net.roads[i].line.len() / 2];
    let alike = |i: usize, j: usize| {
        let (a, b) = (&net.roads[i], &net.roads[j]);
        street[i] == street[j] && street[i] != NAMELESS && a.ramp == b.ramp && a.lanes.len() == b.lanes.len()
    };
    let counts: Vec<(usize, f64)> = (0..street.len()).filter_map(|i| Some((i, known(i)?))).collect();
    (0..street.len()).map(|i| {
        if let Some(n) = known(i) {
            return (n, 1.0);
        }
        let near = counts.iter().filter(|&&(j, _)| alike(i, j)).map(|&(j, n)| ((-f64::from(apart(mid(i), mid(j))) / SAME).exp(), n));
        let (weight, sum) = near.fold((0.0, 0.0), |s, (k, n)| (s.0 + k, s.1 + k * n));
        if weight > 0.02 {
            return (sum / weight, SAME_SURE * weight.min(1.0));
        }
        // Nobody counted this street at all: what streets like it carry around here.
        let road = &net.roads[i];
        if road.class == 0 {
            return (0.0, 0.0);
        }
        let near = counts.iter().filter(|&&(j, _)| { let r = &net.roads[j]; (r.class, r.wide, r.lanes.len()) == (road.class, road.wide, road.lanes.len()) })
            .map(|&(j, n)| ((-f64::from(apart(mid(i), mid(j))) / LIKE).exp(), n));
        let (weight, sum) = near.fold((0.0, 0.0), |s, (k, n)| (s.0 + k, s.1 + k * n));
        if weight > 0.1 { (sum / weight, LIKE_SURE) } else { (0.0, 0.0) }
    }).collect()
}

fn main() {
    let dir = env::args().nth(1).expect("data folder");
    let mut file = fs::read(format!("{dir}/roads.bin")).unwrap();
    let mut net = Roads::parse(&file).expect("roads.bin");
    let counts = fs::read(env::args().nth(2).expect("counts.bin")).unwrap();
    assert_eq!(counts.len(), 8 * net.roads.len());
    let (counts, streets) = counts.split_at(4 * net.roads.len());
    let want: Vec<f64> = counts.chunks_exact(4).map(|b| f64::from(f32::from_le_bytes(b.try_into().unwrap()))).collect();
    let street: Vec<u32> = streets.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect();
    let rush: f64 = env::args().nth(3).and_then(|x| x.parse().ok()).expect("rush");
    let whole = env::args().nth(4).is_some();
    let held = |i: usize| if whole && street[i] != NAMELESS { street[i] % 5 == 2 } else { i % 5 == 2 };
    let goal = goals(&net, &street, &|i| (want[i] > 0.0 && !held(i)).then_some(want[i]));
    let mut short = vec![0.0f64; want.len()];
    // Where each road's speed is in the file, and what the map says it is.
    let mut speeds = Vec::new();
    let mut byte = 12 + 8 * net.xy.len();
    for road in &net.roads {
        speeds.push((byte + 10, f64::from(u16::from_le_bytes([file[byte + 10], file[byte + 11]]))));
        byte += 16 + 4 * road.line.len();
    }
    let before: Vec<f64> = net.lanes.iter().map(|l| l.free).collect();
    let mut quick = vec![0.0; net.roads.len()];
    let speed = |quick: &[f64], r: usize| (speeds[r].1 * quick[r].exp()).round();
    // The last rounds only set how slow the rush is, with every trip settled.
    for round in 0..=ROUNDS + 4 {
        let end = round == ROUNDS + 4;
        let still = round >= ROUNDS;
        let flow = net.settle(&net.everyday, &DRY, Some(&net.local), None, if still { 1e-4 } else { 2e-3 }, if still { 600 } else { 40 });
        let got = both(&net, &flow.x);
        if round % 10 == 0 || end {
            println!("{round}: used {} | held back {} | of those, streets only {}", fit(&got, &want, |i| !held(i)), fit(&got, &want, held), fit(&got, &want, |i| held(i) && net.roads[i].class > 0));
        }
        if still || round % 6 == 5 {
            let mut tree = Tree::new(net.xy.len());
            let empty = net.times(&vec![0.0; net.lanes.len()], &DRY);
            let ratio = net.load(&mut tree, &net.times(&flow.x, &DRY), &net.everyday).1 / net.load(&mut tree, &empty, &net.everyday).1;
            if end {
                println!("{:.0} cars, slow {:.2}, rush takes {ratio:.3} times as long as empty roads", net.everyday.iter().flat_map(|t| &t.to).map(|t| t.1).sum::<f64>(), net.slow);
                let list: Vec<String> = (0..want.len()).filter(|&i| want[i] > 0.0 && held(i))
                    .map(|i| format!("[{i},{:.0},{:.0}]", want[i], got[i])).collect();
                let used = want.iter().enumerate().filter(|&(i, &w)| w > 0.0 && !held(i)).count();
                let name = if whole { "streets" } else { "check" };
                fs::write(format!("{dir}/{name}.json"), format!("{{\"used\":{used},\"held\":[{}]}}\n", list.join(","))).unwrap();
                break;
            }
            if still || round < ROUNDS - 6 {
                net.slow = (net.slow * ((rush - 1.0) / (ratio - 1.0)).clamp(0.6, 1.6)).clamp(0.1, 4.0);
            }
        }
        if still {
            continue;
        }
        if round > 4 {
            learn(&net, &street, &mut quick, &|i| (goal[i].1 == 1.0).then(|| (goal[i].0 / got[i].max(20.0)).ln().clamp(-1.0, 1.0)));
            for (l, free) in net.lanes.iter_mut().zip(&before) {
                let r = l.road as usize;
                l.free = (free - 4.0) * speeds[r].1 / speed(&quick, r) + 4.0;
            }
            // What is still missing on a street are short trips.
            for (i, r) in net.roads.iter().enumerate().filter(|(_, r)| r.class > 0) {
                let most = SHORT * goal[i].0;
                short[i] = (short[i] + 0.25 * (goal[i].0 - got[i])).clamp(0.0, most.min(9e4));
                for &l in &r.lanes {
                    net.local[l as usize] = (short[i] / r.lanes.len() as f64).round();
                }
            }
        }
        // How far off each lane is, and how much that matters.
        let off: Vec<(f64, f64)> = net.lanes.iter().map(|l| {
            let r = l.road as usize;
            let (n, sure) = goal[r];
            if sure > 0.0 { ((n / got[r].max(1.0)).ln().clamp(-1.5, 1.5), sure * n.sqrt()) } else { (0.0, 0.0) }
        }).collect();
        let t = net.times(&flow.x, &DRY);
        let parts = thread::available_parallelism().map_or(2, usize::from);
        let size = net.everyday.len().div_ceil(parts);
        let new: Vec<_> = thread::scope(|s| {
            let jobs: Vec<_> = net.everyday.chunks(size).map(|chunk| {
                let (net, off, t) = (&net, &off, &t);
                s.spawn(move || {
                    let mut tree = Tree::new(net.xy.len());
                    chunk.iter().cloned().map(|mut one| {
                        tree.grow(net, &[one.from], t);
                        for (v, n) in &mut one.to {
                            let (sum, weight) = tree.path(net, *v).fold((0.0, 0.0), |s, l| (s.0 + off[l].0 * off[l].1, s.1 + off[l].1));
                            if weight > 0.0 {
                                *n = (*n * (PULL * sum / weight).exp()).min(9e4);
                            }
                        }
                        one
                    }).collect::<Vec<_>>()
                })
            }).collect();
            jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
        });
        net.everyday = new;
    }
    if whole {
        return;
    }
    for (r, &(at, _)) in speeds.iter().enumerate() {
        file[at..at + 2].copy_from_slice(&(speed(&quick, r) as u16).to_le_bytes());
    }
    let n = net.everyday.len();
    let m = net.roads.len();
    let end = file.len() - 2 * m;
    for (i, r) in net.roads.iter().enumerate() {
        file[end + 2 * i..][..2].copy_from_slice(&(net.local[r.lanes[0] as usize] as u16).to_le_bytes());
    }
    let from = end - 4 * n * n;
    file[from - 4..from].copy_from_slice(&(net.slow as f32).to_le_bytes());
    for (i, t) in net.everyday.iter().enumerate() {
        let mut to = t.to.iter();
        for j in 0..n {
            let v = if i == j { 0.0 } else { to.next().unwrap().1 as f32 };
            file[from + 4 * (i * n + j)..][..4].copy_from_slice(&v.to_le_bytes());
        }
    }
    fs::write(format!("{dir}/roads.bin"), file).unwrap();
}
