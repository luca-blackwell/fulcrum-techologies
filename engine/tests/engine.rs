use atlas_engine::{evening::*, places::Places, rng::Rng, roads::*, street::Street};
use std::sync::OnceLock;

fn file(name: &str) -> Vec<u8> {
    of("atlanta", name)
}
fn of(city: &str, name: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../public/atlas/data/{city}/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}
fn city() -> &'static City {
    static CITY: OnceLock<City> = OnceLock::new();
    CITY.get_or_init(|| City::parse(&file("roads.bin"), &file("places.bin"), &file("evening.bin")).unwrap())
}
fn plan(at: [f32; 2]) -> Plan {
    city().plan(Choice::new(at, 40_000.0)).unwrap()
}
/// A few places spread over the city.
fn some() -> Vec<[f32; 2]> {
    city().spots().into_iter().step_by(17).collect()
}

#[test]
fn traffic_settles_and_no_trip_is_lost() {
    let net = &city().roads;
    let f = net.settle(&net.everyday, &DRY, None, None, 1e-3, 400);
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

/// How much longer TomTom says a trip takes in each city's evening rush (2025).
#[test]
fn rush_hour_is_as_slow_as_the_real_one() {
    for (name, real) in [("atlanta", 1.958), ("denver", 1.759), ("chicago", 1.848)] {
        let slower = rush(&Roads::parse(&of(name, "roads.bin")).unwrap());
        assert!((slower / real - 1.0).abs() < 0.1, "{name}: {slower} against {real}");
    }
}

fn rush(net: &Roads) -> f64 {
    let x = net.settle(&net.everyday, &DRY, Some(&net.local), None, 1e-3, 400).x;
    let mut tree = Tree::new(net.xy.len());
    let mut spent = |x: &[f64]| net.load(&mut tree, &net.times(x, &DRY), &net.everyday).1;
    spent(&x) / spent(&vec![0.0; x.len()])
}

/// Mercedes-Benz Stadium's owner says 20 to 30% of its fans come by train.
#[test]
fn trains_carry_as_many_fans_as_at_the_real_stadium() {
    let at = city().snap([841.0, -4393.0]).unwrap();
    let p = city().plan(Choice::new(at, 71_000.0)).unwrap();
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

/// The quick look only picks which places get a full evening, so it may miss a little.
#[test]
fn quick_estimate_agrees_with_the_whole_evening() {
    let mut off = Vec::new();
    for at in some() {
        let p = plan(at);
        let hours: Vec<Hour> = (0..HOURS).map(|h| city().usual_hour(&p, h).unwrap()).collect();
        assert!(hours.iter().all(|h| h.gap < 0.01), "not settled");
        let all: f64 = hours.iter().map(|h| h.lost).sum();
        let quick = city().estimate(&p, Night::new(0)).unwrap();
        println!("{at:?}: {quick:.0} against {all:.0}");
        off.push((quick / all - 1.0).abs());
    }
    let mean = off.iter().sum::<f64>() / off.len() as f64;
    println!("off by {mean:.3} on average, {:.3} at most", off.iter().fold(0.0, |a: f64, &b| a.max(b)));
    assert!(mean < 0.05 && off.iter().all(|&o| o < 0.15));
}

fn cost(c: Choice) -> f64 {
    let p = city().plan(c).unwrap();
    (0..HOURS).map(|h| city().usual_hour(&p, h).unwrap().lost).sum()
}

#[test]
fn every_fix_helps() {
    for at in [[2000.0, -850.0], [841.0, -4393.0]] {
        let c = Choice::new(city().snap(at).unwrap(), 40_000.0);
        let usual = cost(c);
        for (name, c) in [
            ("trains", Choice { more_trains: true, ..c }),
            ("linger", Choice { linger: true, ..c }),
            ("signs", Choice { signs: true, ..c }),
            ("full cars", Choice { full_cars: true, ..c }),
            ("later", Choice { later: true, ..c }),
        ] {
            let v = cost(c);
            println!("{at:?} {name}: {usual:.0} to {v:.0}");
            assert!(v < usual * 1.002, "{name}: {usual} to {v}");
        }
    }
}

#[test]
fn bigger_crowds_cost_more() {
    let at = city().snap([2000.0, -850.0]).unwrap();
    let v: Vec<f64> = [20_000.0, 40_000.0, 70_000.0].map(|n| cost(Choice::new(at, n))).to_vec();
    assert!(v[0] < v[1] && v[1] < v[2], "{v:?}");
}

/// Each zone's share must add up to the whole.
#[test]
fn everyone_who_pays_is_counted_once() {
    let p = plan(city().snap([2000.0, -850.0]).unwrap());
    let h = city().usual_hour(&p, 2).unwrap();
    assert!((h.who.iter().sum::<f64>() / h.lost - 1.0).abs() < 1e-6);
    assert!(h.fans[0] > h.fans[1] && h.fans[1] > 0.0);
}

#[test]
fn nobody_drives_on_a_closed_road() {
    let c = Choice::new(city().snap([2000.0, -850.0]).unwrap(), 40_000.0);
    let open = city().usual_hour(&city().plan(c).unwrap(), 2).unwrap();
    // The busiest street that isn't a highway.
    let net = &city().roads;
    let busy = |r: &Road| r.lanes.iter().map(|&l| open.with[l as usize]).sum::<f64>();
    let mut order: Vec<u32> = (0..net.roads.len() as u32).filter(|&r| net.roads[r as usize].class > 1).collect();
    order.sort_by(|&a, &b| busy(&net.roads[b as usize]).total_cmp(&busy(&net.roads[a as usize])));
    let road = order.into_iter().find(|&r| city().can_close(r)).unwrap();
    let shut = city().usual_hour(&city().plan(Choice { closed: Some(road), ..c }).unwrap(), 2).unwrap();
    assert!(net.roads[road as usize].lanes.iter().all(|&l| shut.with[l as usize] < 1.0));
    println!("closing: {:.0} to {:.0}, gap {}", open.lost, shut.lost, shut.gap);
    assert!(shut.lost > open.lost * 0.9 && shut.gap < 0.01);
    assert!(city().plan(Choice { closed: Some(1_000_000), ..c }).is_none());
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

/// Signs save little, so a night that is only roughly settled could invent the saving.
#[test]
fn what_signs_save_is_not_noise() {
    let c = city();
    let at = c.snap([2000.0, -850.0]).unwrap();
    let saved = |gap, rounds| {
        let lost = |signs| {
            let plan = c.plan(Choice { signs, ..Choice::new(at, 40_000.0) }).unwrap();
            [2, 6].iter().map(|&h| c.hour(&plan, h, Night::new(0), gap, rounds).unwrap().lost).sum::<f64>()
        };
        lost(false) - lost(true)
    };
    let (quick, careful) = (saved(1e-3, 40), saved(3e-4, 200));
    println!("signs save {quick:.0}, solved carefully {careful:.0}");
    assert!(careful > 0.0 && (quick - careful).abs() < 25.0);
}

/// Single cars around the stadium, game or not, with fixed lights or not.
#[test]
fn cars_keep_moving_and_never_overlap() {
    let c = city();
    let p = plan(c.snap([2560.0, -900.0]).unwrap());
    let h = c.usual_hour(&p, 6).unwrap();
    let mut speeds = Vec::new();
    for (game, smart) in [(false, false), (true, false), (true, true)] {
        let mut s = Street::new(c, &p, &h, game, smart).unwrap();
        s.warm_up();
        assert!(s.left > 100 && s.count() > 20, "{} {}", s.left, s.count());
        speeds.push(s.speed());
        for _ in 0..20 {
            s.run(1.0);
            let cars = s.show();
            assert!(cars.iter().all(|v| v.is_finite()));
            assert!(cars.chunks(4).all(|c| c[3] <= 33.0));
            assert!(s.nearest_gap() >= -0.01, "{}", s.nearest_gap());
            assert!(s.signals().chunks(3).all(|l| [0.0, 1.0, 2.0].contains(&l[2])));
        }
    }
    println!("{speeds:?}");
    assert!(speeds[1] < speeds[0] && speeds[2] > speeds[1], "{speeds:?}");
}

#[test]
fn rain_and_heavy_traffic_cost_more() {
    let c = Choice::new(city().snap([2000.0, -850.0]).unwrap(), 40_000.0);
    let usual = cost(c);
    assert!(cost(Choice { rain: true, ..c }) > usual * 1.05);
    assert!(cost(Choice { busy: 1.1, ..c }) > usual * 1.05);
    assert!(city().plan(Choice { busy: 3.0, ..c }).is_none() && city().plan(Choice { busy: f64::NAN, ..c }).is_none());
}

#[test]
fn every_city_opens_and_stays_dry() {
    for name in ["atlanta", "denver", "chicago"] {
        let c = City::parse(&of(name, "roads.bin"), &of(name, "places.bin"), &of(name, "evening.bin")).unwrap();
        assert!(c.spots().len() > 60 && !c.places.lights.is_empty());
        let mut wet = 0;
        for w in &c.places.waters {
            let mid = w.iter().fold([0.0, 0.0], |s, p| [s[0] + p[0] / w.len() as f32, s[1] + p[1] / w.len() as f32]);
            if atlas_engine::geo::inside(mid, w) {
                wet += 1;
                assert!(!c.fits(mid), "{name} {mid:?}");
            }
        }
        assert!(wet > 0);
    }
}
