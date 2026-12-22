//! Work out ordinary Friday traffic, hour by hour, and save it as evening.bin.
//! cargo run --release --example study -- <data folder>
use atlas_engine::{evening::{City, HOURS}, roads::Roads};
use std::{env, fs, thread};

fn main() {
    let dir = env::args().nth(1).expect("data folder");
    let roads = Roads::parse(&fs::read(format!("{dir}/roads.bin")).unwrap()).unwrap();
    let hours: Vec<Vec<f64>> = thread::scope(|s| {
        let all: Vec<_> = (0..HOURS).map(|h| { let roads = &roads; s.spawn(move || City::study(roads, h)) }).collect();
        all.into_iter().map(|t| t.join().unwrap()).collect()
    });
    let mut out = vec![];
    out.extend((hours.len() as u32).to_le_bytes());
    out.extend((roads.lanes.len() as u32).to_le_bytes());
    out.extend(hours.iter().flatten().flat_map(|&x| (x as f32).to_le_bytes()));
    fs::write(format!("{dir}/evening.bin"), out).unwrap();
}
