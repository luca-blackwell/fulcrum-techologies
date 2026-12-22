//! The few plain functions the page calls. Results are pointers into
//! WebAssembly memory, valid until the next call.
//!
//! Every argument is checked: a wrong one gives 0 or an empty answer, not a crash.

use crate::evening::{Choice, City, Hour, Night, Plan};
use std::cell::RefCell;

const BIGGEST_FILE: usize = 4 << 20;
const MOST_NIGHTS: u32 = 1000;

#[derive(Default)]
struct Desk {
    input: Vec<u8>,
    city: Option<City>,
    plan: Option<Plan>,
    hour: Option<Hour>,
    out: Vec<f32>,
}

impl Desk {
    /// Put an answer where the page can read it. Returns its length.
    fn give(&mut self, v: Option<Vec<f32>>) -> usize {
        self.out = v.unwrap_or_default();
        self.out.len()
    }
}

thread_local!(static DESK: RefCell<Desk> = RefCell::default());

fn with<T>(f: impl FnOnce(&mut Desk) -> T) -> T {
    DESK.with(|d| f(&mut d.borrow_mut()))
}

/// Room for a file of `len` bytes, or null if it is too big.
#[no_mangle]
pub extern "C" fn input(len: usize) -> *mut u8 {
    with(|d| {
        d.input = Vec::new();
        if len > BIGGEST_FILE {
            return std::ptr::null_mut();
        }
        d.input = vec![0; len];
        d.input.as_mut_ptr()
    })
}

/// The last answer. Every function below that returns a length leaves its answer here.
#[no_mangle]
pub extern "C" fn answer() -> *const f32 {
    with(|d| d.out.as_ptr())
}

/// Read roads.bin, places.bin and evening.bin, one after the other in `input`.
/// Answers x,y of every corner. 0 means a file was refused.
#[no_mangle]
pub extern "C" fn open(roads: usize, places: usize) -> usize {
    with(|d| {
        let bytes = std::mem::take(&mut d.input);
        (d.plan, d.hour) = (None, None);
        d.city = bytes.split_at_checked(roads).and_then(|(a, rest)| {
            let (b, c) = rest.split_at_checked(places)?;
            City::parse(a, b, c)
        });
        let v = d.city.as_ref().map(|c| c.roads.xy.concat());
        d.give(v)
    })
}

/// The nearest place to x,y where a stadium fits.
#[no_mangle]
pub extern "C" fn snap(x: f32, y: f32) -> usize {
    with(|d| {
        let v = d.city.as_ref().and_then(|c| c.snap([x, y])).map(|p| p.to_vec());
        d.give(v)
    })
}

/// x,y of places all over the city, for comparing.
#[no_mangle]
pub extern "C" fn spots() -> usize {
    with(|d| {
        let v = d.city.as_ref().map(|c| c.spots().concat());
        d.give(v)
    })
}

/// x,y of every train station, then x,y of every car park, then x,y of every hospital.
#[no_mangle]
pub extern "C" fn places() -> usize {
    with(|d| {
        let v = d.city.as_ref().map(|c| {
            let p = &c.places;
            p.stations.iter().copied().chain(p.parks.iter().map(|q| q.0)).chain(p.hospitals.iter().copied()).flatten().collect()
        });
        d.give(v)
    })
}

/// Put a stadium at x,y. Answers: station, metres from it on foot, share by train,
/// cars, minutes from car to gate, then (car park, cars) for every one used.
#[no_mangle]
pub extern "C" fn build(x: f32, y: f32, seats: f64, more_trains: u32, linger: u32) -> usize {
    with(|d| {
        d.hour = None;
        let choice = Choice { at: [x, y], seats, more_trains: more_trains != 0, linger: linger != 0 };
        d.plan = d.city.as_ref().and_then(|c| c.plan(choice));
        let v = d.plan.as_ref().map(|p| {
            let head = [p.station as f64, p.station_walk, p.train_share, p.cars, p.park_walk];
            head.into_iter().chain(p.parked.iter().flat_map(|&(i, n)| [i as f64, n])).map(|x| x as f32).collect()
        });
        d.give(v)
    })
}

/// One hour of the usual evening, 0 to 7 from 4 PM. Answers: hours lost by other
/// drivers, how settled the traffic is, then vehicles an hour on each road without
/// the stadium, then with it.
#[no_mangle]
pub extern "C" fn hour(h: usize) -> usize {
    with(|d| {
        d.hour = d.city.as_ref().zip(d.plan.as_ref()).and_then(|(c, p)| c.usual_hour(p, h));
        let v = d.city.as_ref().zip(d.hour.as_ref()).map(|(c, h)| {
            let sum = |x: &[f64]| -> Vec<f32> {
                c.roads.roads.iter().map(|r| r.lanes.iter().map(|&l| x[l as usize]).sum::<f64>() as f32).collect()
            };
            [vec![h.lost as f32, h.gap as f32], sum(&h.without), sum(&h.with)].concat()
        });
        d.give(v)
    })
}

/// Minutes from the nearest hospital to every corner in the last `hour`: without the
/// stadium, then with it.
#[no_mangle]
pub extern "C" fn ambulance() -> usize {
    with(|d| {
        let v = d.city.as_ref().zip(d.hour.as_ref()).map(|(c, h)| [c.ambulance(&h.without), c.ambulance(&h.with)].concat());
        d.give(v)
    })
}

/// Quick estimate of the hours lost over a whole evening. Night 0 is the usual one;
/// the others differ in weather, crowd and traffic. -1 if refused.
#[no_mangle]
pub extern "C" fn estimate(night: u32) -> f64 {
    with(|d| {
        let ask = d.city.as_ref().zip(d.plan.as_ref()).filter(|_| night < MOST_NIGHTS);
        ask.and_then(|(c, p)| c.estimate(p, Night::new(night))).unwrap_or(-1.0)
    })
}
