//! The few plain functions the page calls. Arrays are handed over as pointers
//! into WebAssembly memory. Single-threaded by construction (one Web Worker).

use crate::detective::{Belief, READINGS};
use crate::{route, Atlas, Case};
use std::cell::RefCell;

const BURST: f64 = 0.03; // m³/s, about 475 gallons a minute
const STOPS: usize = 3;

#[derive(Default)]
struct Desk {
    input: Vec<u8>,
    atlas: Option<Atlas>,
    case: Option<Case>,
    belief: Option<Belief>,
    out_f: Vec<f32>,
    out_u: Vec<u32>,
}

thread_local!(static DESK: RefCell<Desk> = RefCell::default());

fn with<T>(f: impl FnOnce(&mut Desk) -> T) -> T {
    DESK.with(|d| f(&mut d.borrow_mut()))
}

#[no_mangle]
pub extern "C" fn input(len: usize) -> *mut u8 {
    with(|d| {
        d.input = vec![0; len];
        d.input.as_mut_ptr()
    })
}

/// Build the city from the bytes in `input`. Returns the number of junctions.
#[no_mangle]
pub extern "C" fn start() -> u32 {
    with(|d| {
        let atlas = Atlas::new(Atlas::parse(&d.input), crate::TRUST);
        d.input = Vec::new();
        let n = atlas.net.xy.len() as u32;
        d.atlas = Some(atlas);
        n
    })
}

/// x,y of every sensor, in the order they report.
#[no_mangle]
pub extern "C" fn sensors() -> *const f32 {
    with(|d| {
        let a = d.atlas.as_ref().unwrap();
        let mut out = Vec::new();
        for &v in &a.sensors.nodes {
            out.extend(a.net.xy[v as usize]);
        }
        for &k in &a.sensors.pipes {
            let (p, q) = a.net.ends[k as usize];
            let (p, q) = (a.net.xy[p as usize], a.net.xy[q as usize]);
            out.extend([(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0]);
        }
        d.out_f = out;
        d.out_f.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn sensor_count() -> usize {
    with(|d| d.atlas.as_ref().unwrap().sensors.nodes.len() + d.atlas.as_ref().unwrap().sensors.pipes.len())
}

/// 1 if water enters the city here, so a burst can't be placed on it.
#[no_mangle]
pub extern "C" fn is_inlet(node: u32) -> u32 {
    with(|d| u32::from(d.atlas.as_ref().unwrap().net.fixed[node as usize]))
}

/// Burst a pipe and take every reading.
#[no_mangle]
pub extern "C" fn burst(node: u32, seed: u32) {
    with(|d| {
        let a = d.atlas.as_ref().unwrap();
        let mut case = Case::new(a, node, BURST, seed);
        for _ in 0..READINGS {
            case.read(a);
        }
        d.case = Some(case);
    });
}

/// Think with the first `heard` sensors. Returns how many places are still likely.
#[no_mangle]
pub extern "C" fn think(heard: usize) -> usize {
    with(|d| {
        let b = d.case.as_ref().unwrap().think(d.atlas.as_ref().unwrap(), heard);
        let n = b.likely.len();
        d.belief = Some(b);
        n
    })
}

/// The likely places from the last `think`, likeliest first.
#[no_mangle]
pub extern "C" fn likely() -> *const u32 {
    with(|d| d.belief.as_ref().unwrap().likely.as_ptr())
}

/// The crew's three stops, from the last `think`.
#[no_mangle]
pub extern "C" fn stops() -> *const u32 {
    with(|d| {
        d.out_u = route(&d.atlas.as_ref().unwrap().net, d.belief.as_ref().unwrap(), STOPS);
        d.out_u.as_ptr()
    })
}

/// How unusual each sensor's reading is (1 = an ordinary day).
#[no_mangle]
pub extern "C" fn surprise() -> *const f32 {
    with(|d| {
        let c = d.case.as_ref().unwrap();
        d.out_f = d.atlas.as_ref().unwrap().detective.surprise(&c.change(), c.count());
        d.out_f.as_ptr()
    })
}
