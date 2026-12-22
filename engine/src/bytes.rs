//! Checked reading of the map files. A damaged or tampered file gives `None`,
//! never a crash and never a read outside the buffer.

pub struct Reader<'a>(pub &'a [u8]);

impl<'a> Reader<'a> {
    fn take<const N: usize>(&mut self) -> Option<[u8; N]> {
        let (head, rest) = self.0.split_first_chunk::<N>()?;
        self.0 = rest;
        Some(*head)
    }
    pub fn u8(&mut self) -> Option<u8> {
        self.take::<1>().map(|b| b[0])
    }
    pub fn u16(&mut self) -> Option<u16> {
        self.take().map(u16::from_le_bytes)
    }
    pub fn i16(&mut self) -> Option<i16> {
        self.take().map(i16::from_le_bytes)
    }
    pub fn u32(&mut self) -> Option<u32> {
        self.take().map(u32::from_le_bytes)
    }
    /// A finite number inside `lo..=hi`.
    pub fn f32(&mut self, lo: f32, hi: f32) -> Option<f32> {
        self.take().map(f32::from_le_bytes).filter(|v| (lo..=hi).contains(v))
    }
    /// A count, refused when it is zero or beyond `max`.
    pub fn count(&mut self, max: usize) -> Option<usize> {
        self.u32().map(|n| n as usize).filter(|n| (1..=max).contains(n))
    }
    /// A position in a list of `len`.
    pub fn index(&mut self, len: usize) -> Option<u32> {
        self.u16().map(u32::from).filter(|&i| (i as usize) < len)
    }
    pub fn done(&self) -> Option<()> {
        self.0.is_empty().then_some(())
    }
}

/// Largest coordinate the maps may use, metres from the centre.
pub const FAR: f32 = 40_000.0;
