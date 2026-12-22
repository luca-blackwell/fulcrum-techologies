//! Atlas engine. Runs in the browser as WebAssembly with no imports: it can't
//! reach the network, the page or the clock. The same break and seed give the
//! same answer every time.

#![deny(unsafe_code)]

pub mod blocks;
pub mod bytes;
pub mod pipes;
pub mod rng;
pub mod roads;
pub mod search;
pub mod sparse;
// Exporting a function by name counts as unsafe; nothing in it dereferences a pointer.
#[allow(unsafe_code)]
pub mod wasm;
pub mod water;
