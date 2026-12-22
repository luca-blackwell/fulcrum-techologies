//! Work out ahead of time how each blocked road changes traffic.
//! cargo run --release --example study -- <roads.bin> <blocks.bin>
use atlas_engine::{blocks::Study, roads::Roads};
use std::{env, fs, thread};

const DAYS: u32 = 600;

fn main() {
    let arg: Vec<String> = env::args().collect();
    let net = Roads::parse(&fs::read(&arg[1]).unwrap()).expect("bad roads file");
    // The part of the city the page shows.
    let mut s = Study::plan(&net, |p| p[0] > -700.0 && p[0] < 4900.0 && p[1] > -6450.0 && p[1] < 1900.0);
    let work = |n: u32, f: &(dyn Fn(u32) -> Vec<f64> + Sync)| -> Vec<Vec<f64>> {
        let mut out: Vec<(u32, Vec<f64>)> = thread::scope(|t| {
            let jobs: Vec<_> = (0..4).map(|w| t.spawn(move || (0..n).filter(|i| i % 4 == w).map(|i| (i, f(i))).collect::<Vec<_>>())).collect();
            jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
        });
        out.sort_by_key(|x| x.0);
        out.into_iter().map(|x| x.1).collect()
    };
    let react = work(s.roads.len() as u32, &|i| s.react_to(&net, s.roads[i as usize]).into_iter().map(f64::from).collect());
    let days = work(DAYS, &|i| s.ordinary(&net, 0x5EED_0000 + i));
    let c = s.counters.len();
    s.react = react.concat().into_iter().map(|x| x as i16).collect();
    s.jitter = (0..c * c).map(|k| (days.iter().map(|d| d[k / c] * d[k % c]).sum::<f64>() / f64::from(DAYS)) as f32).collect();
    let bytes = s.save();
    fs::write(&arg[2], &bytes).unwrap();
    println!("{} roads can be blocked, {c} counters, {} bytes", s.roads.len(), bytes.len());
}
