//! Hide bursts, let Atlas look for them, and count how often it is right.
//! cargo run --release --example measure -- <pipes.bin> <first seed> <bursts> [model_error widen]
use atlas_engine::{detective::{Trust, READINGS}, rng::Rng, Atlas, Case, TRUST};
use std::{env, fs, thread};

fn main() {
    let arg: Vec<String> = env::args().collect();
    let bytes = fs::read(&arg[1]).unwrap();
    let (first, count): (u32, u32) = (arg[2].parse().unwrap(), arg[3].parse().unwrap());
    let trust = if arg.len() > 5 {
        Trust { model_error: arg[4].parse().unwrap(), widen: arg[5].parse().unwrap() }
    } else {
        TRUST
    };
    let rows: Vec<[f64; 8]> = thread::scope(|s| {
        let jobs: Vec<_> = (0..4)
            .map(|w| {
                let bytes = &bytes;
                s.spawn(move || {
                    let a = Atlas::new(Atlas::parse(bytes), trust);
                    let d = |p: u32, q: u32| {
                        let (p, q) = (a.net.xy[p as usize], a.net.xy[q as usize]);
                        f64::from((p[0] - q[0]).hypot(p[1] - q[1]))
                    };
                    (first..first + count).filter(|i| i % 4 == w).map(|seed| {
                        let mut r = Rng::new(seed ^ 0x9E37_79B9);
                        let leak = loop {
                            let v = (r.unit() * a.net.xy.len() as f64) as u32;
                            if !a.net.fixed[v as usize] { break v }
                        };
                        let mut case = Case::new(&a, leak, 0.03, seed);
                        for _ in 0..READINGS { case.read(&a) }
                        let left = |m| case.think(&a, m).likely.len() as f64;
                        let b = case.think(&a, 80);
                        let stops = atlas_engine::crew(&a.net, &b, leak);
                        [d(b.best, leak), b.likely.contains(&leak) as u8 as f64, b.likely.len() as f64, stops as f64, left(5), left(10), left(20), left(40)]
                    }).collect::<Vec<_>>()
                })
            })
            .collect();
        jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
    });
    let n = rows.len() as f64;
    let med = |i: usize| { let mut v: Vec<f64> = rows.iter().map(|r| r[i]).collect(); v.sort_by(f64::total_cmp); v[v.len() / 2] };
    let share = |f: &dyn Fn(&[f64; 8]) -> bool| 100.0 * rows.iter().filter(|r| f(r)).count() as f64 / n;
    println!("bursts {n}  typical miss {:.0} m  first stop {:.1}%  within 3 stops {:.1}%  '90% sure' right {:.1}%  likely spots {:.0} (after 5, 10, 20, 40 sensors: {:.0} {:.0} {:.0} {:.0})",
        med(0), share(&|r| r[3] == 1.0), share(&|r| r[3] <= 3.0), share(&|r| r[1] > 0.0), med(2), med(4), med(5), med(6), med(7));
}
