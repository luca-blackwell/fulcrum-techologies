//! The few plain functions the page calls. Results are pointers into
//! WebAssembly memory, valid until the next call.
//!
//! Every argument is checked: a wrong one gives 0 or an empty answer, not a crash.

use crate::blocks::{self, Blocks, Study};
use crate::pipes::{self, Pipes};
use crate::roads::Roads;
use crate::search::{Belief, Evidence, Search};
use crate::water::Net;
use std::cell::RefCell;

const BIGGEST_FILE: usize = 4 << 20;
const STOPS: usize = 3;

#[derive(Default)]
struct Desk {
    input: Vec<u8>,
    pipes: Option<Pipes>,
    blocks: Option<Blocks>,
    /// The break being looked for: which kind, and what the sensors saw.
    open: Option<(u32, Evidence)>,
    belief: Option<Belief>,
    floats: Vec<f32>,
    ints: Vec<u32>,
}

impl Desk {
    /// Kind 0 is burst pipes, kind 1 is blocked roads.
    fn search(&self, kind: u32) -> Option<&Search> {
        match kind {
            0 => self.pipes.as_ref().map(|p| &p.search),
            1 => self.blocks.as_ref().map(|b| &b.search),
            _ => None,
        }
    }
    fn case(&self) -> Option<(&Search, &Evidence)> {
        let (kind, e) = self.open.as_ref()?;
        Some((self.search(*kind)?, e))
    }
    fn give(&mut self, v: Option<Vec<f32>>) -> *const f32 {
        self.floats = v.unwrap_or_default();
        self.floats.as_ptr()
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

/// Read pipes.bin from `input`. Returns how many places can burst, 0 if refused.
#[no_mangle]
pub extern "C" fn open_pipes() -> usize {
    with(|d| {
        let bytes = std::mem::take(&mut d.input);
        let Some(net) = Net::parse(&bytes) else { return 0 };
        let p = Pipes::new(net, pipes::TRUST);
        let n = p.search.places.len();
        (d.pipes, d.open, d.belief) = (Some(p), None, None);
        n
    })
}

/// Read roads.bin followed by blocks.bin, which starts at `split`.
#[no_mangle]
pub extern "C" fn open_roads(split: usize) -> usize {
    with(|d| {
        let bytes = std::mem::take(&mut d.input);
        let Some((a, b)) = bytes.split_at_checked(split) else { return 0 };
        let Some(net) = Roads::parse(a) else { return 0 };
        let Some(study) = Study::parse(b, &net) else { return 0 };
        let r = Blocks::new(net, study, blocks::TRUST);
        let n = r.search.places.len();
        (d.blocks, d.open, d.belief) = (Some(r), None, None);
        n
    })
}

/// x,y of every place that can break.
#[no_mangle]
pub extern "C" fn places(kind: u32) -> *const f32 {
    with(|d| {
        let v = d.search(kind).map(|s| s.places.concat());
        d.give(v)
    })
}

/// 1 if this place can break.
#[no_mangle]
pub extern "C" fn can_break(kind: u32, place: usize) -> u32 {
    with(|d| u32::from(d.search(kind).and_then(|s| s.barred.get(place)) == Some(&false)))
}

/// x,y of every sensor, in the order they report.
#[no_mangle]
pub extern "C" fn sensors(kind: u32) -> *const f32 {
    with(|d| {
        let v = d.search(kind).map(|s| s.sensors.concat());
        d.give(v)
    })
}

#[no_mangle]
pub extern "C" fn sensor_count(kind: u32) -> usize {
    with(|d| d.search(kind).map_or(0, |s| s.sensors.len()))
}

/// Break something and collect what the sensors saw. Returns 0 if refused.
/// For a blocked road, returns 1 + the number of values behind `shift`.
#[no_mangle]
pub extern "C" fn break_it(kind: u32, place: u32, seed: u32) -> usize {
    if can_break(kind, place as usize) == 0 {
        return 0;
    }
    with(|d| {
        d.belief = None;
        d.floats = Vec::new();
        let e = match kind {
            0 => d.pipes.as_ref().map(|p| p.burst(place, seed)),
            _ => {
                let day = d.blocks.as_ref().map(|b| b.block(place, seed));
                day.map(|day| {
                    d.floats = day.shift;
                    day.evidence
                })
            }
        };
        d.open = e.map(|e| (kind, e));
        d.floats.len() + 1
    })
}

/// Change in traffic on every road, straight after `break_it`.
#[no_mangle]
pub extern "C" fn shift() -> *const f32 {
    with(|d| d.floats.as_ptr())
}

/// Think with the first `heard` sensors. Returns how many places are still likely.
#[no_mangle]
pub extern "C" fn think(heard: usize) -> usize {
    with(|d| {
        d.belief = d.case().map(|(s, e)| s.think(e, heard));
        d.belief.as_ref().map_or(0, |b| b.likely.len())
    })
}

/// The likely places from the last `think`, likeliest first.
#[no_mangle]
pub extern "C" fn likely() -> *const u32 {
    with(|d| {
        d.ints = d.belief.as_ref().map(|b| b.likely.clone()).unwrap_or_default();
        d.ints.as_ptr()
    })
}

/// Work out where the crew goes. Returns the number of stops behind `stops`.
#[no_mangle]
pub extern "C" fn plan() -> usize {
    with(|d| {
        d.ints = match (d.case(), &d.belief) {
            (Some((s, _)), Some(b)) => s.route(b, STOPS),
            _ => Vec::new(),
        };
        d.ints.len()
    })
}

#[no_mangle]
pub extern "C" fn stops() -> *const u32 {
    with(|d| d.ints.as_ptr())
}

/// How unusual each sensor's reading is (1 = an ordinary day).
#[no_mangle]
pub extern "C" fn surprise() -> *const f32 {
    with(|d| {
        let v = d.case().map(|(s, e)| s.surprise(e));
        d.give(v)
    })
}
