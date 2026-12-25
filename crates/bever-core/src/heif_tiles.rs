//! Large photographs in the HEIF format, read a tile at a time.
//!
//! A phone stores a photograph of 50 or 200 million pixels as a grid of
//! small pictures. The decoder puts them together at their full size before
//! it hands the photograph over, which takes 1.8 GB of memory for the
//! largest: more than a phone gives an application, and the decoder refuses
//! it on its own account. To be shown, the photograph is wanted far smaller.
//! So each tile is decoded by itself here, made small at once, and put in
//! its place in the small picture.
//!
//! The decoder decodes the picture a file names as its main one. In a copy
//! of the file, that name is changed to each tile's in turn; nothing else of
//! the decoder's work is done here. What is read here of the file is only
//! where that name stands, which tiles there are, how they are laid, and how
//! the whole is turned. Whatever is not as expected gives `None`, and the
//! photograph is read the ordinary way.
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};

use heif_oxide::{DecodedImage, Pixels};
use image::{DynamicImage, RgbImage};

/// What the copies of the file may take, one for each thread that decodes.
const COPIES_BYTES: usize = 256 * 1024 * 1024;
/// Tiles a photograph may have; the largest known have 768.
const MOST_TILES: usize = 4096;

/// How the whole is turned after its tiles were put together.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Turn {
    /// By so many quarters, against the clock.
    Quarters(u8),
    /// Top and bottom exchanged.
    Upended,
    /// Left and right exchanged.
    Mirrored,
}

#[derive(Debug, PartialEq, Eq)]
struct Grid {
    /// Where the file names its main picture, and in how many bytes.
    main_at: usize,
    main_bytes: usize,
    tiles: Vec<u32>,
    columns: usize,
    width: usize,
    height: usize,
    turns: Vec<Turn>,
}

/// Reads numbers from the front of some bytes. A read past the end is `None`.
#[derive(Clone, Copy)]
struct Bytes<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Bytes<'a> {
    fn take(&mut self, count: usize) -> Option<&'a [u8]> {
        let end = self.at.checked_add(count)?;
        let taken = self.bytes.get(self.at..end)?;
        self.at = end;
        Some(taken)
    }

    /// A number of up to eight bytes, the highest first; of none it is 0.
    fn number(&mut self, bytes: usize) -> Option<u64> {
        if bytes > 8 {
            return None;
        }
        let taken = self.take(bytes)?;
        Some(
            taken
                .iter()
                .fold(0, |sum, byte| sum << 8 | u64::from(*byte)),
        )
    }

    fn id(&mut self, wide: bool) -> Option<u32> {
        u32::try_from(self.number(if wide { 4 } else { 2 })?).ok()
    }

    /// The version and the flags that a full box begins with.
    fn version(&mut self) -> Option<(u8, u32)> {
        let version = self.number(1)? as u8;
        Some((version, self.number(3)? as u32))
    }
}

struct Part<'a> {
    kind: [u8; 4],
    body: &'a [u8],
    /// Where the body begins in what was looked through.
    at: usize,
}

/// The boxes that `bytes` is made of.
fn parts(bytes: &[u8]) -> Option<Vec<Part<'_>>> {
    let mut found = Vec::new();
    let mut at = 0;
    while at + 8 <= bytes.len() {
        let mut head = Bytes { bytes, at };
        let mut size = head.number(4)?;
        let kind = *head.take(4)?.first_chunk::<4>()?;
        if size == 1 {
            size = head.number(8)?;
        } else if size == 0 {
            size = (bytes.len() - at) as u64;
        }
        let end = at.checked_add(usize::try_from(size).ok()?)?;
        let body = bytes.get(head.at..end)?;
        found.push(Part {
            kind,
            body,
            at: head.at,
        });
        at = end;
    }
    Some(found)
}

fn part<'a, 'b>(parts: &'b [Part<'a>], kind: &[u8; 4]) -> Option<&'b Part<'a>> {
    parts.iter().find(|part| &part.kind == kind)
}

/// What kind of picture an item is.
fn item_kind(iinf: &[u8], item: u32) -> Option<[u8; 4]> {
    let mut read = Bytes { bytes: iinf, at: 0 };
    let (version, _) = read.version()?;
    read.number(if version == 0 { 2 } else { 4 })?;
    for entry in parts(&iinf[read.at..])? {
        let mut read = Bytes {
            bytes: entry.body,
            at: 0,
        };
        let (version, _) = read.version()?;
        if &entry.kind != b"infe" || version < 2 {
            continue;
        }
        let id = read.id(version > 2)?;
        read.number(2)?;
        if id == item {
            return read.take(4)?.first_chunk::<4>().copied();
        }
    }
    None
}

/// The few bytes that say how a grid is laid, wherever the file has them.
fn item_bytes(file: &[u8], idat: Option<&[u8]>, iloc: &[u8], item: u32) -> Option<Vec<u8>> {
    let mut read = Bytes { bytes: iloc, at: 0 };
    let (version, _) = read.version()?;
    let sizes = read.number(2)? as usize;
    let (offset_size, length_size) = (sizes >> 12 & 15, sizes >> 8 & 15);
    let (base_size, index_size) = (sizes >> 4 & 15, if version > 0 { sizes & 15 } else { 0 });
    let count = read.id(version > 1)?;
    for _ in 0..count {
        let id = read.id(version > 1)?;
        let within = if version > 0 { read.number(2)? & 15 } else { 0 };
        // Another file is not read.
        let elsewhere = read.number(2)? != 0;
        let base = read.number(base_size)?;
        let extents = read.number(2)?;
        let mut found = Vec::new();
        for _ in 0..extents {
            read.number(index_size)?;
            let offset = read.number(offset_size)?;
            let length = read.number(length_size)?;
            if id != item {
                continue;
            }
            let source = match within {
                0 => file,
                1 => idat?,
                _ => return None,
            };
            let from = usize::try_from(base.checked_add(offset)?).ok()?;
            // Twelve bytes at most say how a grid is laid.
            let length = usize::try_from(length)
                .ok()
                .filter(|length| *length <= 64)?;
            found.extend_from_slice(source.get(from..from.checked_add(length)?)?);
        }
        if id == item {
            return (!elsewhere && !found.is_empty()).then_some(found);
        }
    }
    None
}

/// The items an item is made of, in their order; `None` when it has another
/// picture that says what is transparent in it, which is left to the decoder.
fn made_of(iref: &[u8], item: u32) -> Option<Vec<u32>> {
    let mut read = Bytes { bytes: iref, at: 0 };
    let wide = read.version()?.0 > 0;
    let mut tiles = Vec::new();
    for reference in parts(&iref[read.at..])? {
        let mut read = Bytes {
            bytes: reference.body,
            at: 0,
        };
        let from = read.id(wide)?;
        let count = read.number(2)?;
        if &reference.kind == b"dimg" && from == item {
            for _ in 0..count {
                tiles.push(read.id(wide)?);
            }
        }
    }
    Some(tiles)
}

/// How an item is turned, in the order it is to be done.
fn turns(iprp: &[u8], item: u32) -> Option<Vec<Turn>> {
    let boxes = parts(iprp)?;
    let properties = parts(part(&boxes, b"ipco")?.body)?;
    let mut turns = Vec::new();
    for map in boxes.iter().filter(|part| &part.kind == b"ipma") {
        let mut read = Bytes {
            bytes: map.body,
            at: 0,
        };
        let (version, flags) = read.version()?;
        let entries = read.number(4)?;
        for _ in 0..entries {
            let id = read.id(version > 0)?;
            let count = read.number(1)?;
            for _ in 0..count {
                let index = if flags & 1 == 1 {
                    read.number(2)? & 0x7fff
                } else {
                    read.number(1)? & 0x7f
                };
                if id != item || index == 0 {
                    continue;
                }
                let property = properties.get(index as usize - 1)?;
                let value = property.body.first().copied();
                match &property.kind {
                    b"irot" => turns.push(Turn::Quarters(value? & 3)),
                    b"imir" if value? & 1 == 0 => turns.push(Turn::Upended),
                    b"imir" => turns.push(Turn::Mirrored),
                    // One that is cropped is left to the decoder.
                    b"clap" => return None,
                    _ => {}
                }
            }
        }
    }
    Some(turns)
}

/// The grid of tiles the photograph is, if it is one.
fn grid(file: &[u8]) -> Option<Grid> {
    let top = parts(file)?;
    let meta = part(&top, b"meta")?;
    let within = meta.body.get(4..)?;
    let boxes = parts(within)?;
    let pitm = part(&boxes, b"pitm")?;
    let mut read = Bytes {
        bytes: pitm.body,
        at: 0,
    };
    let wide = read.version()?.0 > 0;
    let main = read.id(wide)?;
    if &item_kind(part(&boxes, b"iinf")?.body, main)? != b"grid" {
        return None;
    }
    let tiles = made_of(part(&boxes, b"iref")?.body, main)?;
    let turns = turns(part(&boxes, b"iprp")?.body, main)?;
    let idat = part(&boxes, b"idat").map(|part| part.body);
    let layout = item_bytes(file, idat, part(&boxes, b"iloc")?.body, main)?;
    let mut read = Bytes {
        bytes: &layout,
        at: 0,
    };
    read.number(1)?;
    let long = read.number(1)? & 1 == 1;
    let rows = read.number(1)? as usize + 1;
    let columns = read.number(1)? as usize + 1;
    let width = read.id(long)? as usize;
    let height = read.id(long)? as usize;
    let sound = tiles.len() == rows * columns
        && tiles.len() <= MOST_TILES
        && width > 0
        && height > 0
        && (wide || tiles.iter().all(|tile| *tile <= u32::from(u16::MAX)));
    sound.then_some(Grid {
        main_at: meta.at + 4 + pitm.at + 4,
        main_bytes: if wide { 4 } else { 2 },
        tiles,
        columns,
        width,
        height,
        turns,
    })
}

/// Decodes one tile, by making it the main picture of `file`, a copy.
fn tile(file: &mut [u8], grid: &Grid, tile: usize) -> Option<DecodedImage> {
    let id = grid.tiles[tile].to_be_bytes();
    file.get_mut(grid.main_at..grid.main_at + grid.main_bytes)?
        .copy_from_slice(&id[4 - grid.main_bytes..]);
    heif_oxide::decode_bytes(file).ok()
}

/// What of the colours the file says, to compare.
fn colours(color: &heif_oxide::ColorInfo) -> Option<(u16, u16, u16, bool)> {
    color
        .nclx
        .map(|said| (said.primaries, said.transfer, said.matrix, said.full_range))
}

/// The photograph made small, at least about `side` pixels along its longer
/// side, and upright. `None` when it is not large, not a grid of tiles, or
/// has anything about it that is left to the decoder.
pub(crate) fn decode_small(file: &[u8], side: u32) -> Option<DynamicImage> {
    let grid = grid(file)?;
    let whole = heif_oxide::read_metadata(file).ok()?;
    if whole.has_alpha {
        return None;
    }
    let mut own = file.to_vec();
    let first = tile(&mut own, &grid, 0)?;
    // The tiles say the same of their colours as the whole does.
    if colours(&first.color) != colours(&whole.color) {
        return None;
    }
    let (tile_width, tile_height) = (first.width as usize, first.height as usize);
    let rows = grid.tiles.len() / grid.columns;
    if tile_width * grid.columns < grid.width || tile_height * rows < grid.height {
        return None;
    }
    // Made smaller by a half, a quarter and so on, while the tiles can be
    // divided so. A little less than was asked for is near enough: 4,080
    // for 4,096.
    let longer = grid.width.max(grid.height);
    let mut by = 1;
    while longer / (by * 2) >= side as usize * 9 / 10
        && tile_width.is_multiple_of(by * 2)
        && tile_height.is_multiple_of(by * 2)
    {
        by *= 2;
    }
    if by == 1 {
        return None;
    }
    let (width, height) = (grid.width.div_ceil(by), grid.height.div_ceil(by));
    let mut picture = vec![0u8; width * height * 3];
    let failed = AtomicBool::new(false);
    {
        // Each row of tiles is one part of the picture, and one thread's.
        let bands = Mutex::new(
            picture
                .chunks_mut(width * 3 * (tile_height / by))
                .enumerate(),
        );
        let work = |file: &mut [u8]| {
            while !failed.load(Ordering::Relaxed) {
                let next = bands.lock().map(|mut bands| bands.next());
                let Ok(Some((row, band))) = next else { return };
                for column in 0..grid.columns {
                    let drawn = tile(file, &grid, row * grid.columns + column)
                        .filter(|drawn| {
                            (drawn.width as usize, drawn.height as usize)
                                == (tile_width, tile_height)
                        })
                        .and_then(|drawn| {
                            let place = Place {
                                left: column * tile_width,
                                top: row * tile_height,
                                by,
                            };
                            place.put(&drawn, &grid, band, width)
                        });
                    if drawn.is_none() {
                        failed.store(true, Ordering::Relaxed);
                        return;
                    }
                }
            }
        };
        let threads = std::thread::available_parallelism()
            .map_or(1, usize::from)
            .min(COPIES_BYTES / file.len().max(1))
            .clamp(1, rows);
        std::thread::scope(|scope| {
            for _ in 1..threads {
                scope.spawn(|| work(&mut file.to_vec()));
            }
            work(&mut own);
        });
    }
    if failed.into_inner() {
        return None;
    }
    let picture = RgbImage::from_raw(width as u32, height as u32, picture)?;
    let mut picture = DynamicImage::ImageRgb8(picture);
    for turn in &grid.turns {
        picture = match turn {
            Turn::Quarters(1) => picture.rotate270(),
            Turn::Quarters(2) => picture.rotate180(),
            Turn::Quarters(3) => picture.rotate90(),
            Turn::Quarters(_) => picture,
            Turn::Upended => picture.flipv(),
            Turn::Mirrored => picture.fliph(),
        };
    }
    Some(picture)
}

/// Where a tile is in the whole, and how much smaller it is drawn.
struct Place {
    left: usize,
    top: usize,
    by: usize,
}

impl Place {
    /// Draws a tile into its row of the small picture: each pixel is the
    /// middle of the pixels it stands for. What of the tile is outside the
    /// photograph is left away.
    fn put(
        &self,
        tile: &DecodedImage,
        grid: &Grid,
        band: &mut [u8],
        band_width: usize,
    ) -> Option<()> {
        let sample: &(dyn Fn(usize) -> u32 + Sync) = match &tile.pixels {
            Pixels::Rgb8(pixels) => &|at| u32::from(pixels[at]),
            Pixels::Rgb16(pixels) => &|at| u32::from(pixels[at] >> 8),
            _ => return None,
        };
        let stride = tile.width as usize;
        let across = stride.min(grid.width.saturating_sub(self.left));
        let down = (tile.height as usize).min(grid.height.saturating_sub(self.top));
        for y in (0..down).step_by(self.by) {
            for x in (0..across).step_by(self.by) {
                let (right, bottom) = ((x + self.by).min(across), (y + self.by).min(down));
                let mut sums = [0u32; 3];
                for row in y..bottom {
                    for column in x..right {
                        let at = (row * stride + column) * 3;
                        for (channel, sum) in sums.iter_mut().enumerate() {
                            *sum += sample(at + channel);
                        }
                    }
                }
                let count = ((right - x) * (bottom - y)) as u32;
                let to = (y / self.by * band_width + (self.left + x) / self.by) * 3;
                for (channel, sum) in sums.into_iter().enumerate() {
                    band[to + channel] = ((sum + count / 2) / count) as u8;
                }
            }
        }
        Some(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Tiles in a grid, from the tests of `heif-oxide` (made with libheif).
    const GRID: &[u8] = include_bytes!("../tests/fixtures/grid.heic");

    #[test]
    fn a_grid_of_tiles_is_drawn_as_the_decoder_draws_it() {
        let laid = grid(GRID).unwrap();
        assert!(laid.tiles.len() > 1, "{laid:?}");
        let whole = heif_oxide::decode_bytes(GRID).unwrap();
        let Pixels::Rgb8(pixels) = &whole.pixels else {
            panic!("eight bits were expected")
        };
        let small = decode_small(GRID, whole.width.max(whole.height) / 2)
            .unwrap()
            .into_rgb8();
        assert_eq!(small.width(), whole.width.div_ceil(2));
        assert_eq!(small.height(), whole.height.div_ceil(2));
        for (x, y, pixel) in small.enumerate_pixels() {
            for channel in 0..3 {
                let mut sum = 0u32;
                let mut count = 0;
                for row in y * 2..(y * 2 + 2).min(whole.height) {
                    for column in x * 2..(x * 2 + 2).min(whole.width) {
                        sum += u32::from(
                            pixels[((row * whole.width + column) * 3) as usize + channel],
                        );
                        count += 1;
                    }
                }
                let expected = i64::from((sum + count / 2) / count);
                // At a tile's edge the decoder mixes in the colour of the next.
                assert!(
                    (expected - i64::from(pixel.0[channel])).abs() <= 3,
                    "at {x},{y}: {expected} and {pixel:?}"
                );
            }
        }
    }

    #[test]
    fn what_is_no_grid_or_no_larger_is_left_to_the_decoder() {
        assert!(decode_small(GRID, 100_000).is_none());
        assert!(decode_small(include_bytes!("../tests/fixtures/quadrants.heic"), 10).is_none());
        assert!(decode_small(b"", 10).is_none());
    }

    #[test]
    fn a_damaged_file_is_refused_or_drawn_and_nothing_worse() {
        for end in 0..GRID.len().min(2000) {
            let _ = grid(&GRID[..end]);
        }
        // Each byte of the tables is made another.
        for at in 0..GRID.len().min(1500) {
            for value in [0, 1, 0x7f, 0xff] {
                let mut damaged = GRID.to_vec();
                damaged[at] = value;
                let _ = grid(&damaged);
            }
        }
        // One that is no grid of tiles, but another kind of picture made of others.
        let at = GRID.windows(4).position(|kind| kind == b"grid").unwrap();
        let mut other = GRID.to_vec();
        other[at..at + 4].copy_from_slice(b"iovl");
        assert!(grid(&other).is_none());
    }
}
