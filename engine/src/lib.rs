//! Atlas engine. Runs in the browser as WebAssembly with no imports: it can't
//! reach the network, the page or the clock. The same stadium gives the same
//! answer every time.

#![deny(unsafe_code)]

pub mod bytes;
pub mod evening;
pub mod geo;
pub mod places;
pub mod rng;
pub mod roads;
pub mod street;
// Exporting a function by name counts as unsafe; nothing in it dereferences a pointer.
#[allow(unsafe_code)]
pub mod wasm;
