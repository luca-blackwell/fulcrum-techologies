use atlas_engine::{evening::*, places::Places, rng::Rng, roads::*};
use std::sync::OnceLock;

fn file(name: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../public/atlas/data/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}
fn city() -> &'static City {
    static CITY: OnceLock<City> = OnceLock::new();
    CITY.get_or_init(|| City::parse(&file("roads.bin"), &file("places.bin"), &file("evening.bin")).unwrap())
}
fn plan(at: [f32; 2]) -> Plan {
    city().plan(Choice { at, seats: 40_000.0, more_trains: false, linger: false }).unwrap()
}
/// A few places spread over the city.
fn some() -> Vec<[f32; 2]> {
    city().spots().into_iter().step_by(17).collect()
}

#[test]
fn traffic_settles_and_no_trip_is_lost() {
    let net = &city().roads;
    let f = net.settle(&net.everyday, 1.0, None, 1e-3, 400);
    assert!(f.gap < 1e-3, "{}", f.gap);
    // At every corner, traffic in minus traffic out must match trips ending minus starting there.
    let mut left = net.balance(&net.everyday);
    for (l, x) in net.lanes.iter().zip(&f.x) {
        assert!(x.is_finite() && *x >= 0.0);
        left[l.a as usize] += x;
        left[l.b as usize] -= x;
    }
    let worst = left.iter().fold(0.0, |m: f64, v| m.max(v.abs()));
    assert!(worst < 1e-6, "{worst}");
}

/// TomTom measured Atlanta's evening rush at 95.8% longer than an empty road.
#[test]
fn rush_hour_is_as_slow_as_the_real_one() {
    let net = &city().roads;
    let x = net.settle(&net.everyday, 1.0, None, 1e-3, 400).x;
    let mut tree = Tree::new(net.xy.len());
    let mut spent = |x: &[f64]| net.load(&mut tree, &net.times(x, 1.0), &net.everyday).1;
    let slower = spent(&x) / spent(&vec![0.0; x.len()]);
    assert!((1.85..2.1).contains(&slower), "{slower}");
}

/// Mercedes-Benz Stadium's owner says 20 to 30% of its fans come by train.
#[test]
fn trains_carry_as_many_fans_as_at_the_real_stadium() {
    let at = city().snap([841.0, -4393.0]).unwrap();
    let p = city().plan(Choice { at, seats: 71_000.0, more_trains: false, linger: false }).unwrap();
    assert!((0.2..0.31).contains(&p.train_share), "{}", p.train_share);
}

#[test]
fn every_car_is_parked_and_drives_home() {
    for at in some() {
        let p = plan(at);
        assert!((p.cars * 2.5 + p.train_share * 40_000.0 - 40_000.0).abs() < 1e-6);
        assert!(p.parked.iter().map(|q| q.1).sum::<f64>() <= p.cars);
        assert!(p.park_walk.is_finite() && p.park_walk < 45.0, "{}", p.park_walk);
    }
}

#[test]
fn quick_estimate_agrees_with_the_whole_evening() {
    for at in some() {
        let p = plan(at);
        let hours: Vec<Hour> = (0..HOURS).map(|h| city().usual_hour(&p, h).unwrap()).collect();
        assert!(hours.iter().all(|h| h.gap < 0.01), "not settled");
        let all: f64 = hours.iter().map(|h| h.lost).sum();
        let quick = city().estimate(&p, Night::new(0)).unwrap();
        assert!((quick / all - 1.0).abs() < 0.08, "{at:?}: {quick:.0} against {all:.0}");
    }
}

#[test]
fn trains_and_a_slower_exit_both_help() {
    let at = city().snap([2000.0, -850.0]).unwrap();
    let cost = |more_trains, linger| {
        let p = city().plan(Choice { at, seats: 40_000.0, more_trains, linger }).unwrap();
        (0..HOURS).map(|h| city().usual_hour(&p, h).unwrap().lost).sum::<f64>()
    };
    let usual = cost(false, false);
    assert!(cost(true, false) < usual && cost(false, true) < usual);
}

/// Close to the edge of the map, what lies beyond it is missing from the answer.
#[test]
fn the_search_stays_clear_of_the_edge() {
    let spots = city().spots();
    assert!(spots.len() > 60);
    for [x, y] in spots {
        assert!((-400.0..4550.0).contains(&x) && (-6050.0..1650.0).contains(&y), "{x} {y}");
    }
}

#[test]
fn stadiums_only_go_where_they_fit() {
    let c = city();
    for h in &c.places.hospitals {
        assert!(!c.fits(*h));
    }
    let mut r = Rng::new(3);
    for _ in 0..200 {
        let p = [(r.unit() * 30_000.0 - 15_000.0) as f32, (r.unit() * 30_000.0 - 15_000.0) as f32];
        assert!(c.snap(p).is_none_or(|q| c.fits(q)));
    }
    assert!(c.snap([f32::NAN, 0.0]).is_none());
}

#[test]
fn damaged_files_are_refused_or_read_safely() {
    let good = [file("roads.bin"), file("places.bin"), file("evening.bin")];
    let read = |which: usize, b: &[u8]| match which {
        0 => Roads::parse(b).is_some(),
        1 => Places::parse(b).is_some(),
        _ => City::parse(&good[0], &good[1], b).is_some(),
    };
    let mut rng = Rng::new(1);
    for (w, bytes) in good.iter().enumerate() {
        assert!(read(w, bytes));
        for bad in [&[][..], &bytes[..bytes.len() - 1], &[&bytes[..], &[0]].concat(), &[0xFF; 64]] {
            assert!(!read(w, bad));
        }
        for _ in 0..25 {
            let mut b = bytes.clone();
            for _ in 0..1 + (rng.unit() * 8.0) as usize {
                let i = (rng.unit() * if rng.unit() < 0.3 { 12.0 } else { b.len() as f64 }) as usize;
                b[i] = (rng.unit() * 256.0) as u8;
            }
            read(w, &b);
        }
    }
}
