//! Real places around the city: train stations, car parks and hospitals.

use crate::bytes::{Reader, FAR};
use crate::geo::Point;

pub struct Places {
    pub stations: Vec<Point>,
    pub parks: Vec<(Point, f64)>,
    pub hospitals: Vec<Point>,
}

impl Places {
    /// places.bin: u32 stations, u32 car parks, u32 hospitals; f32 x,y per station;
    /// f32 x,y, spaces per car park; f32 x,y per hospital.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        let (s, p, h) = (r.count(100)?, r.count(5000)?, r.count(50)?);
        let point = |r: &mut Reader| Some([r.f32(-FAR, FAR)?, r.f32(-FAR, FAR)?]);
        let stations = (0..s).map(|_| point(&mut r)).collect::<Option<_>>()?;
        let parks = (0..p).map(|_| Some((point(&mut r)?, f64::from(r.f32(1.0, 20_000.0)?)))).collect::<Option<_>>()?;
        let hospitals = (0..h).map(|_| point(&mut r)).collect::<Option<_>>()?;
        r.done()?;
        Some(Places { stations, parks, hospitals })
    }
}
