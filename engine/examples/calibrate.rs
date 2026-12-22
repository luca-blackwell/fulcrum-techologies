//! Change who drives where until the streets carry what the government counted.
//! cargo run --release --example calibrate -- <data folder> <counts.bin> <rush>
//!
//! `rush` is how many times as long a trip takes in the evening rush as on empty roads.
//!
//! Each round lets traffic settle, then scales every trip by how far off the counted
//! roads on its route are (matrix estimation from counts, as professional tools do).
//! One counted road in five is left out, so there is something honest to check against:
//! check.json lists those, with what was counted and what Atlas says.
use atlas_engine::roads::{Roads, Tree, DRY};
use std::{env, fs, thread};

const ROUNDS: usize = 60;
const PULL: f64 = 0.55;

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

fn main() {
    let dir = env::args().nth(1).expect("data folder");
    let mut file = fs::read(format!("{dir}/roads.bin")).unwrap();
    let mut net = Roads::parse(&file).expect("roads.bin");
    let want: Vec<f64> = fs::read(env::args().nth(2).expect("counts.bin")).unwrap()
        .chunks_exact(4).map(|b| f64::from(f32::from_le_bytes(b.try_into().unwrap()))).collect();
    assert_eq!(want.len(), net.roads.len());
    let rush: f64 = env::args().nth(3).and_then(|x| x.parse().ok()).expect("rush");
    let held = |i: usize| i % 5 == 2;
    for round in 0..=ROUNDS {
        let end = round == ROUNDS;
        let flow = net.settle(&net.everyday, &DRY, None, None, if end { 1e-4 } else { 2e-3 }, if end { 600 } else { 40 });
        let got = both(&net, &flow.x);
        if round % 10 == 0 {
            println!("{round}: used {} | held back {} | of those, streets only {}", fit(&got, &want, |i| !held(i)), fit(&got, &want, held), fit(&got, &want, |i| held(i) && net.roads[i].class > 0));
        }
        if end || round % 6 == 5 {
            let mut tree = Tree::new(net.xy.len());
            let empty = net.times(&vec![0.0; net.lanes.len()], &DRY);
            let ratio = net.load(&mut tree, &net.times(&flow.x, &DRY), &net.everyday).1 / net.load(&mut tree, &empty, &net.everyday).1;
            if end {
                println!("{:.0} cars, slow {:.2}, rush takes {ratio:.3} times as long as empty roads", net.everyday.iter().flat_map(|t| &t.to).map(|t| t.1).sum::<f64>(), net.slow);
                let list: Vec<String> = (0..want.len()).filter(|&i| want[i] > 0.0 && held(i))
                    .map(|i| format!("[{i},{:.0},{:.0}]", want[i], got[i])).collect();
                let used = want.iter().enumerate().filter(|&(i, &w)| w > 0.0 && !held(i)).count();
                fs::write(format!("{dir}/check.json"), format!("{{\"used\":{used},\"held\":[{}]}}\n", list.join(","))).unwrap();
                break;
            }
            if round < ROUNDS - 6 {
                net.slow = (net.slow * ((rush - 1.0) / (ratio - 1.0)).clamp(0.6, 1.6)).clamp(0.1, 4.0);
            }
        }
        // How far off each lane is, and how much that matters.
        let off: Vec<(f64, f64)> = net.lanes.iter().map(|l| {
            let r = l.road as usize;
            if want[r] > 0.0 && !held(r) { ((want[r] / got[r].max(1.0)).ln().clamp(-1.5, 1.5), want[r].sqrt()) } else { (0.0, 0.0) }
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
    let n = net.everyday.len();
    let from = file.len() - 4 * n * n;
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
