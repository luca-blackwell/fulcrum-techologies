use atlas_engine::{blocks::{Blocks, Study, TRUST as ROAD}, pipes::{Pipes, TRUST as PIPE}, rng::Rng, roads::Roads, water::Net};

fn file(name: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../public/atlas/data/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}
fn blocks() -> Blocks {
    let net = Roads::parse(&file("roads.bin")).unwrap();
    let study = Study::parse(&file("blocks.bin"), &net).unwrap();
    Blocks::new(net, study, ROAD)
}

#[test]
fn water_is_neither_made_nor_lost() {
    let net = Net::parse(&file("pipes.bin")).unwrap();
    let (s, _) = net.solve(&net.resistance(None), &net.base, None);
    let mut left: Vec<f64> = net.base.iter().map(|d| -d).collect();
    for (k, &(a, b)) in net.ends.iter().enumerate() {
        left[a as usize] -= s.q[k];
        left[b as usize] += s.q[k];
    }
    let worst = (0..left.len()).filter(|&v| !net.fixed[v]).map(|v| left[v].abs()).fold(0.0, f64::max);
    assert!(worst < 1e-8, "{worst}");
}

#[test]
fn traffic_settles_and_no_trip_is_lost() {
    let net = Roads::parse(&file("roads.bin")).unwrap();
    let f = net.settle(&net.trips, None, None, 1e-3, 400);
    assert!(f.gap < 1e-3, "{}", f.gap);
    // At every corner, traffic in minus traffic out must match trips ending minus starting there.
    let mut left = net.balance(&net.trips);
    for (l, x) in net.lanes.iter().zip(&f.x) {
        assert!(x.is_finite() && *x >= 0.0);
        left[l.a as usize] += x;
        left[l.b as usize] -= x;
    }
    let worst = left.iter().fold(0.0, |m: f64, v| m.max(v.abs()));
    assert!(worst < 1e-6, "{worst}");
}

#[test]
fn same_break_same_answer_and_different_seed_differs() {
    let a = Pipes::new(Net::parse(&file("pipes.bin")).unwrap(), PIPE);
    assert_eq!(a.burst(1000, 7).change, a.burst(1000, 7).change);
    assert_ne!(a.burst(1000, 7).change, a.burst(1000, 8).change);
}

#[test]
fn finds_breaks_it_has_never_seen() {
    let near = |s: &atlas_engine::search::Search, e: &atlas_engine::search::Evidence, at: usize| {
        let b = s.think(e, 80);
        s.route(&b, 3).iter().any(|&v| atlas_engine::search::apart(s.places[v as usize], s.places[at]) <= 300.0)
    };
    let a = Pipes::new(Net::parse(&file("pipes.bin")).unwrap(), PIPE);
    let hit = (0..60).filter(|i| near(&a.search, &a.burst(i * 57 + 11, 40_000 + i), (i * 57 + 11) as usize)).count();
    assert!(hit >= 45, "pipes {hit}/60");
    let r = blocks();
    let hit = (0..20).filter(|i| near(&r.search, &r.block(i * 19 + 3, 40_000 + i).evidence, (i * 19 + 3) as usize)).count();
    assert!(hit >= 14, "roads {hit}/20");
}

#[test]
fn damaged_files_are_refused_or_read_safely() {
    let good = [file("pipes.bin"), file("roads.bin"), file("blocks.bin")];
    let net = Roads::parse(&good[1]).unwrap();
    let read = |which: usize, b: &[u8]| match which {
        0 => Net::parse(b).is_some(),
        1 => Roads::parse(b).is_some(),
        _ => Study::parse(b, &net).is_some(),
    };
    let mut rng = Rng::new(1);
    for (w, bytes) in good.iter().enumerate() {
        assert!(read(w, bytes));
        assert!(!read(w, &[]));
        assert!(!read(w, &bytes[..bytes.len() - 1]));
        assert!(!read(w, &[&bytes[..], &[0]].concat()));
        assert!(!read(w, &[0xFF; 64]));
        for _ in 0..40 {
            let mut b = bytes.clone();
            for _ in 0..1 + (rng.unit() * 8.0) as usize {
                let i = (rng.unit() * if rng.unit() < 0.3 { 12.0 } else { b.len() as f64 }) as usize;
                b[i] = (rng.unit() * 256.0) as u8;
            }
            read(w, &b);
        }
    }
}
