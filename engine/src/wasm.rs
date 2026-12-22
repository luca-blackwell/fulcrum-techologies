//! The few plain functions the page calls. Results are pointers into
//! WebAssembly memory, valid until the next call.
//!
//! Every argument is checked: a wrong one gives 0 or an empty answer, not a crash.

use crate::evening::{Choice, City, Guess, Hour, Night, Plan};
use crate::roads::Day;
use crate::street::Street;
use std::cell::RefCell;

const BIGGEST_FILE: usize = 4 << 20;
const MOST_NIGHTS: u32 = 1000;

#[derive(Default)]
struct Desk {
    input: Vec<u8>,
    city: Option<City>,
    plan: Option<Plan>,
    hour: Option<Hour>,
    street: Option<Street>,
    out: Vec<f32>,
}

impl Desk {
    /// The roads that night.
    fn day(&self) -> Day {
        Day { dry: self.plan.as_ref().map_or(1.0, |p| p.choice.dry()), closed: Vec::new() }
    }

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
        (d.plan, d.hour, d.street) = (None, None, None);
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

/// How many stations, car parks and hospitals, then x,y of each, in that order.
#[no_mangle]
pub extern "C" fn places() -> usize {
    with(|d| {
        let v = d.city.as_ref().map(|c| {
            let p = &c.places;
            let counts = [p.stations.len(), p.parks.len(), p.hospitals.len()].map(|n| n as f32);
            let all = p.stations.iter().copied().chain(p.parks.iter().map(|q| q.0)).chain(p.hospitals.iter().copied());
            counts.into_iter().chain(all.flatten()).collect()
        });
        d.give(v)
    })
}

/// Put a stadium at x,y. `changes` adds up 1 more trains, 2 food and music after the
/// game, 4 signs, 8 fuller cars, 16 a later kickoff, 32 rain. `closed` is a road, or -1.
/// `busy` is everyday traffic, 1 on an ordinary Friday. The last three are our own guesses, 1 for the usual ones. Answers: station, metres from
/// it on foot, share by train, cars, minutes from car to gate, then (car park, cars)
/// for every one used.
#[no_mangle]
#[allow(clippy::too_many_arguments)] // WebAssembly passes plain numbers
pub extern "C" fn build(x: f32, y: f32, seats: f64, changes: u32, closed: i32, busy: f64, per_car: f64, train: f64, free_spaces: f64) -> usize {
    with(|d| {
        d.hour = None;
        let on = |bit: u32| changes & bit != 0;
        let choice = Choice {
            at: [x, y],
            seats,
            more_trains: on(1),
            linger: on(2),
            signs: on(4),
            full_cars: on(8),
            later: on(16),
            closed: u32::try_from(closed).ok(),
            rain: on(32),
            busy,
            guess: Guess { per_car, train, free_spaces },
        };
        d.plan = d.city.as_ref().filter(|_| changes < 64).and_then(|c| c.plan(choice));
        let v = d.plan.as_ref().map(|p| {
            let head = [p.station as f64, p.station_walk, p.train_share, p.cars, p.park_walk];
            head.into_iter().chain(p.parked.iter().flat_map(|&(i, n)| [i as f64, n])).map(|x| x as f32).collect()
        });
        d.give(v)
    })
}

/// 1 if a road can be closed without cutting anyone off.
#[no_mangle]
pub extern "C" fn can_close(road: u32) -> u32 {
    with(|d| u32::from(d.city.as_ref().is_some_and(|c| c.can_close(road))))
}

/// x,y of every zone, in the order `hour` reports them.
#[no_mangle]
pub extern "C" fn zones() -> usize {
    with(|d| {
        let v = d.city.as_ref().map(|c| c.roads.everyday.iter().flat_map(|t| c.roads.xy[t.from as usize]).collect());
        d.give(v)
    })
}

/// One hour of the usual evening, 0 to 8 from 4 PM. Answers: hours lost by other
/// drivers, how settled the traffic is, hours fans drive, the same on empty roads,
/// kilometres they drive; hours lost in each zone; then for every road, vehicles an
/// hour without the stadium, with it, and metres a second without it and with it, in
/// its slower direction.
#[no_mangle]
pub extern "C" fn hour(h: usize) -> usize {
    with(|d| {
        let day = d.day();
        d.hour = d.city.as_ref().zip(d.plan.as_ref()).and_then(|(c, p)| c.usual_hour(p, h));
        let v = d.city.as_ref().zip(d.hour.as_ref()).map(|(c, h)| {
            let sum = |x: &[f64]| -> Vec<f32> {
                c.roads.roads.iter().map(|r| r.lanes.iter().map(|&l| x[l as usize]).sum::<f64>() as f32).collect()
            };
            let metres = c.roads.metres();
            let speed = |x: &[f64]| -> Vec<f32> {
                let t = c.roads.times(x, &day);
                c.roads.roads.iter().map(|r| r.lanes.iter().map(|&l| metres[l as usize] / t[l as usize]).fold(1e3, f64::min) as f32).collect()
            };
            let head = vec![h.lost as f32, h.gap as f32, h.fans[0] as f32, h.fans[1] as f32, (h.fans[2] / 1000.0) as f32];
            let who = h.who.iter().map(|&v| v as f32).collect();
            [head, who, sum(&h.without), sum(&h.with), speed(&h.without), speed(&h.with)].concat()
        });
        d.give(v)
    })
}

/// Minutes from the nearest hospital to every corner in the last `hour`: without the
/// stadium, then with it.
#[no_mangle]
pub extern "C" fn ambulance() -> usize {
    with(|d| {
        let day = d.day();
        let v = d.city.as_ref().zip(d.hour.as_ref()).map(|(c, h)| [c.ambulance(&h.without, &day), c.ambulance(&h.with, &day)].concat());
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

/// Drive single cars through the streets around the stadium in the last `hour`: with
/// the game (1) or on an ordinary night (0), with lights that react (1) or fixed ones
/// (0). Answers metres a second on average, cars on the streets, and hours lost.
#[no_mangle]
pub extern "C" fn street(game: u32, smart: u32) -> usize {
    with(|d| {
        d.street = d.city.as_ref().zip(d.plan.as_ref()).zip(d.hour.as_ref())
            .and_then(|((c, p), h)| Street::new(c, p, h, game == 1, smart == 1));
        let v = d.street.as_mut().map(|s| {
            s.warm_up();
            vec![s.speed() as f32, s.count() as f32, (s.lost / 3600.0) as f32]
        });
        d.give(v)
    })
}

/// Drive on for some seconds, at most a minute. Answers x, y, heading and speed for
/// every car. A car keeps its place in the list; speed -1 means the place is empty.
#[no_mangle]
pub extern "C" fn drive(seconds: f64) -> usize {
    with(|d| {
        let v = d.street.as_mut().filter(|_| (0.0..=60.0).contains(&seconds)).map(|s| {
            s.run(seconds);
            s.show()
        });
        d.give(v)
    })
}

/// x, y of every place where cars stop for lights, with 0 red, 1 amber or 2 green.
#[no_mangle]
pub extern "C" fn lights() -> usize {
    with(|d| {
        let v = d.street.as_ref().map(Street::signals);
        d.give(v)
    })
}
