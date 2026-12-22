//! Hide breaks, let Atlas look for them, and count how often it is right.
//! cargo run --release --example measure -- pipe|road <data folder> <first seed> <count> [model_error widen]
use atlas_engine::{blocks::{self, Blocks, Study}, pipes::{self, Pipes}, rng::Rng, roads::Roads, search::*, water::Net};
use std::{env, fs, thread};

fn main() {
    let arg: Vec<String> = env::args().collect();
    let road = arg[1] == "road";
    let file = |f: &str| fs::read(format!("{}/{f}", arg[2])).unwrap();
    let (first, count): (u32, u32) = (arg[3].parse().unwrap(), arg[4].parse().unwrap());
    let trust = match arg.get(5..7) {
        Some(t) => Trust { model_error: t[0].parse().unwrap(), widen: t[1].parse().unwrap() },
        None if road => blocks::TRUST,
        None => pipes::TRUST,
    };
    let (water, roads, study) = (file("pipes.bin"), file("roads.bin"), if road { file("blocks.bin") } else { vec![] });
    let one = |s: &Search, seed: u32, evidence: &dyn Fn(u32) -> Evidence| {
        let mut r = Rng::new(seed ^ 0x9E37_79B9);
        let at = loop {
            let v = (r.unit() * s.places.len() as f64) as usize;
            if !s.barred[v] { break v }
        };
        let e = evidence(at as u32);
        let b = s.think(&e, 80);
        let route = s.route(&b, 200);
        let off = |v: u32| apart(s.places[v as usize], s.places[at]);
        let stops = route.iter().position(|&v| off(v) <= HEARING).map_or(999, |i| i + 1);
        let left = |m| s.think(&e, m).likely.len() as f64;
        [f64::from(off(route[0])), f64::from(u8::from(b.likely.contains(&(at as u32)))), b.likely.len() as f64, stops as f64, left(5), left(20), left(40)]
    };
    let rows: Vec<[f64; 7]> = thread::scope(|t| {
        let jobs: Vec<_> = (0..4).map(|w| {
            let (water, roads, study, one) = (&water, &roads, &study, &one);
            t.spawn(move || {
                let seeds = (first..first + count).filter(|i| i % 4 == w);
                if road {
                    let net = Roads::parse(roads).unwrap();
                    let s = Study::parse(study, &net).unwrap();
                    let a = Blocks::new(net, s, trust);
                    seeds.map(|seed| one(&a.search, seed, &|v| a.block(v, seed).evidence)).collect::<Vec<_>>()
                } else {
                    let a = Pipes::new(Net::parse(water).unwrap(), trust);
                    seeds.map(|seed| one(&a.search, seed, &|v| a.burst(v, seed))).collect()
                }
            })
        }).collect();
        jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
    });
    let med = |i: usize| { let mut v: Vec<f64> = rows.iter().map(|r| r[i]).collect(); v.sort_by(f64::total_cmp); v[v.len() / 2] };
    let share = |f: &dyn Fn(&[f64; 7]) -> bool| 100.0 * rows.iter().filter(|r| f(r)).count() as f64 / rows.len() as f64;
    println!("{} {}s  typical miss {:.0} m  first guess {:.1}%  within 3 {:.1}%  '90% sure' right {:.1}%  places left {:.0} (after 5, 20, 40 sensors: {:.0} {:.0} {:.0})",
        rows.len(), arg[1], med(0), share(&|r| r[3] == 1.0), share(&|r| r[3] <= 3.0), share(&|r| r[1] > 0.0), med(2), med(4), med(5), med(6));
}
