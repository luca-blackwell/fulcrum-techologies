//! Work out ordinary Friday traffic, hour by hour, and save it as evening.bin. Then fit how
//! much the two worst hours say about a whole evening, and print the best place.
//! cargo run --release --example study -- <data folder>
use atlas_engine::{evening::{Choice, City, Night, HOURS}, roads::Roads};
use std::{env, fs, sync::atomic::{AtomicUsize, Ordering}, thread};

/// Hours lost in the two worst hours, and in the whole evening.
type Seen = ([f64; 2], f64);

/// Do `n` jobs on every core.
fn all<T: Send>(n: usize, job: impl Fn(usize) -> T + Sync) -> Vec<T> {
    let next = AtomicUsize::new(0);
    let mut out: Vec<(usize, T)> = thread::scope(|s| {
        let hands: Vec<_> = (0..thread::available_parallelism().map_or(2, usize::from)).map(|_| s.spawn(|| {
            let mut mine = Vec::new();
            loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                if i >= n {
                    return mine;
                }
                mine.push((i, job(i)));
            }
        })).collect();
        hands.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    out.sort_by_key(|o| o.0);
    out.into_iter().map(|o| o.1).collect()
}

fn main() {
    let dir = env::args().nth(1).expect("data folder");
    let file = |n: &str| fs::read(format!("{dir}/{n}")).unwrap();
    let roads = Roads::parse(&file("roads.bin")).unwrap();
    let hours = all(HOURS, |h| City::study(&roads, h));
    let save = |worth: [f64; 2]| {
        let mut out = vec![];
        out.extend((hours.len() as u32).to_le_bytes());
        out.extend((roads.lanes.len() as u32).to_le_bytes());
        out.extend(worth.iter().chain(hours.iter().flatten()).flat_map(|&x| (x as f32).to_le_bytes()));
        fs::write(format!("{dir}/evening.bin"), &out).unwrap();
        City::parse(&file("roads.bin"), &file("places.bin"), &out).unwrap()
    };
    let city = save([1.0, 1.0]);
    let spots = city.spots();
    let some: Vec<_> = spots.iter().step_by(spots.len().div_ceil(28)).collect();
    let evening = |at| {
        let plan = city.plan(Choice::new(at, 40_000.0)).unwrap();
        (0..HOURS).map(|h| city.usual_hour(&plan, h).unwrap().lost).sum::<f64>()
    };
    let seen = all(some.len(), |i| {
        let plan = city.plan(Choice::new(*some[i], 40_000.0)).unwrap();
        (city.worst(&plan, Night::new(0)).unwrap(), evening(*some[i]))
    });
    // Least squares on the relative miss.
    let sum = |f: &dyn Fn(&Seen) -> f64| seen.iter().map(f).sum::<f64>();
    let (aa, ab, bb) = (sum(&|s| (s.0[0] / s.1).powi(2)), sum(&|s| s.0[0] * s.0[1] / s.1 / s.1), sum(&|s| (s.0[1] / s.1).powi(2)));
    let (a, b) = (sum(&|s| s.0[0] / s.1), sum(&|s| s.0[1] / s.1));
    let d = aa * bb - ab * ab;
    let worth = [(a * bb - b * ab) / d, (b * aa - a * ab) / d];
    let miss: Vec<f64> = seen.iter().map(|s| ((s.0[0] * worth[0] + s.0[1] * worth[1]) / s.1 - 1.0).abs()).collect();
    println!("worth {worth:.3?}, misses by {:.1}% on average, {:.1}% at most", miss.iter().sum::<f64>() / miss.len() as f64 * 100.0, miss.iter().fold(0.0, |a: f64, &b| a.max(b)) * 100.0);
    let city = save(worth);
    let mut quick: Vec<(f64, _)> = all(spots.len(), |i| (city.estimate(&city.plan(Choice::new(spots[i], 40_000.0)).unwrap(), Night::new(0)).unwrap(), spots[i]));
    quick.sort_by(|a, b| a.0.total_cmp(&b.0));
    println!("{} places, from {:.0} to {:.0}, middle {:.0}; best {:?}", quick.len(), quick[0].0, quick[quick.len() - 1].0, quick[quick.len() / 2].0,
        quick[..5].iter().map(|q| (q.0.round(), q.1)).collect::<Vec<_>>());
}
