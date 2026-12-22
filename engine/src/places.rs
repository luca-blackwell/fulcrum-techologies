//! Real places around the city: train stations, car parks, hospitals and traffic lights.

use crate::bytes::{Reader, FAR};
use crate::geo::Point;

pub struct Places {
    pub stations: Vec<Point>,
    pub parks: Vec<(Point, f64)>,
    pub hospitals: Vec<Point>,
    pub lights: Vec<Point>,
    /// Outlines of lakes and rivers.
    pub waters: Vec<Vec<Point>>,
}

impl Places {
    /// places.bin: u32 stations, u32 car parks, u32 hospitals, u32 traffic lights, u32 waters;
    /// f32 x,y per station; f32 x,y, spaces per car park; f32 x,y per hospital and light;
    /// per water u16 points, then i16 x,y in metres.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        let (s, p, h, l, w) = (r.count(200)?, r.count(9000)?, r.count(50)?, r.count(9000)?, r.count(2000)?);
        let point = |r: &mut Reader| Some([r.f32(-FAR, FAR)?, r.f32(-FAR, FAR)?]);
        let stations = (0..s).map(|_| point(&mut r)).collect::<Option<_>>()?;
        let parks = (0..p).map(|_| Some((point(&mut r)?, f64::from(r.f32(1.0, 20_000.0)?)))).collect::<Option<_>>()?;
        let hospitals = (0..h).map(|_| point(&mut r)).collect::<Option<_>>()?;
        let lights = (0..l).map(|_| point(&mut r)).collect::<Option<_>>()?;
        let waters = (0..w).map(|_| {
            let n = r.u16().filter(|n| (3..3000).contains(n))?;
            (0..n).map(|_| Some([f32::from(r.i16()?), f32::from(r.i16()?)])).collect()
        }).collect::<Option<_>>()?;
        r.done()?;
        Some(Places { stations, parks, hospitals, lights, waters })
    }
}
