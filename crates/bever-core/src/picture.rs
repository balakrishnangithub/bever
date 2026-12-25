//! Reading pictures: upright, as they are shown, and made small for lists.
use std::io::Cursor;

use image::{DynamicImage, ImageBuffer, ImageDecoder, ImageReader, Rgb, RgbImage};

use crate::{
    error::{BeverError, Result},
    heif_tiles,
};

/// How much of a file's beginning tells what picture it is.
pub const HEAD_BYTES: usize = 512;

/// Whether a file that begins so is a photograph in the HEIF format with an
/// HEVC picture in it, as phones store them to save room ("high efficiency
/// pictures", `.heic`). No web view draws one, so it is decoded here. An
/// AVIF picture is in the same kind of file, and is one the page can draw.
pub fn is_heif(head: &[u8]) -> bool {
    let Some(length) = head
        .first_chunk::<4>()
        .map(|size| u32::from_be_bytes(*size))
    else {
        return false;
    };
    if head.get(4..8) != Some(b"ftyp") {
        return false;
    }
    let end = head.len().min(length as usize);
    let mut brands = head
        .get(8..end)
        .unwrap_or_default()
        .as_chunks::<4>()
        .0
        .iter();
    match brands.next() {
        Some(b"heic" | b"heix" | b"heim" | b"heis" | b"hevc" | b"hevx") => true,
        // Only the kind of file; which pictures are in it is said after the
        // four bytes of its version.
        Some(b"mif1" | b"msf1") => {
            let others = brands.skip(1).collect::<Vec<_>>();
            !others
                .iter()
                .any(|brand| matches!(*brand, b"avif" | b"avis"))
        }
        _ => false,
    }
}

/// A photograph in the HEIF format with more pixels than this is not decoded
/// at its full size, which takes nine bytes of memory for each.
const HEIF_WHOLE_PIXELS: u64 = 24_000_000;
/// The size, at least about, that such a one is decoded at.
const HEIF_LARGE_SIDE: u32 = 4096;

/// The width and height a picture is shown with, found without decoding it.
pub fn dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    if is_heif(bytes) {
        let found = heif_oxide::read_metadata(bytes).ok()?;
        return Some((found.width, found.height));
    }
    ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?
        .into_dimensions()
        .ok()
}

/// A decoded HEIF photograph; it is upright already.
fn from_heif(decoded: heif_oxide::DecodedImage) -> Result<DynamicImage> {
    use heif_oxide::Pixels;
    let (width, height) = (decoded.width, decoded.height);
    match decoded.pixels {
        Pixels::Rgb8(pixels) => {
            ImageBuffer::from_raw(width, height, pixels).map(DynamicImage::ImageRgb8)
        }
        Pixels::Rgba8(pixels) => {
            ImageBuffer::from_raw(width, height, pixels).map(DynamicImage::ImageRgba8)
        }
        Pixels::Rgb16(pixels) => {
            ImageBuffer::from_raw(width, height, pixels).map(DynamicImage::ImageRgb16)
        }
        Pixels::Rgba16(pixels) => {
            ImageBuffer::from_raw(width, height, pixels).map(DynamicImage::ImageRgba16)
        }
    }
    .ok_or_else(|| BeverError::Invalid("decode image: it is not as large as it says".into()))
}

fn heif_error(error: heif_oxide::HeifError) -> BeverError {
    BeverError::Invalid(format!("decode image: {error}"))
}

/// Decodes a photograph in the HEIF format; it is upright then. One with a
/// great many pixels comes smaller than it is, but not smaller than what is
/// ever made of it here.
fn decode_heif(bytes: &[u8]) -> Result<DynamicImage> {
    let pixels = dimensions(bytes)
        .map(|(width, height)| u64::from(width) * u64::from(height))
        .unwrap_or_default();
    if pixels > HEIF_WHOLE_PIXELS {
        if let Some(small) = heif_tiles::decode_small(bytes, HEIF_LARGE_SIDE) {
            return Ok(small);
        }
    }
    match heif_oxide::decode_bytes(bytes) {
        Ok(decoded) => from_heif(decoded),
        // Not made of tiles, or in a way that is not known: the largest
        // small one in it is all there is to show.
        Err(heif_oxide::HeifError::ImageTooLarge { .. }) => {
            let largest = heif_oxide::thumbnails(bytes)
                .map_err(heif_error)?
                .iter()
                .map(|small| small.width.max(small.height))
                .max()
                .unwrap_or(0);
            let small = heif_oxide::decode_thumbnail(bytes, largest)
                .map_err(heif_error)?
                .ok_or_else(|| BeverError::Invalid("the photograph is too large to show".into()))?;
            from_heif(small)
        }
        Err(error) => Err(heif_error(error)),
    }
}

/// Decodes a picture the way it is shown: a photograph that says it was
/// taken with the camera turned is turned upright.
pub fn decode_upright(bytes: &[u8]) -> Result<DynamicImage> {
    if is_heif(bytes) {
        return decode_heif(bytes);
    }
    let invalid = |error: image::ImageError| BeverError::Invalid(format!("decode image: {error}"));
    let mut decoder = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| BeverError::Invalid(format!("decode image: {error}")))?
        .into_decoder()
        .map_err(invalid)?;
    let orientation = decoder.orientation().map_err(invalid)?;
    let mut picture = DynamicImage::from_decoder(decoder).map_err(invalid)?;
    picture.apply_orientation(orientation);
    Ok(picture)
}

/// A small JPEG of a picture, at most `side` pixels wide and high, for the
/// list of notes. What is transparent in the picture is white in it.
pub fn thumbnail(bytes: &[u8], side: u32) -> Result<Vec<u8>> {
    // A photograph of a phone has a small one in it, which is read a good
    // deal sooner than the whole.
    let own = if is_heif(bytes) {
        heif_oxide::decode_thumbnail(bytes, side).ok().flatten()
    } else {
        None
    };
    let picture = match own {
        Some(small) => from_heif(small)?,
        None => decode_upright(bytes)?,
    };
    jpeg_within(picture, side, 82)
}

/// Whether a picture is shown by a smaller one made of it: a photograph with
/// both sides longer than `side`. Drawn from its own file, one of 200
/// million pixels is decoded anew at each size it is shown at, and keeps the
/// page from answering meanwhile. A long capture of a screen, or a wide
/// panorama, is narrow one way, and would not be readable made smaller.
pub fn is_larger(size: Option<(u32, u32)>, side: u32) -> bool {
    size.is_some_and(|(width, height)| width > side && height > side)
}

/// The JPEG a photograph is shown as that no page can draw, or none in good
/// time: the whole of it, unless it is larger than `side` either way. The
/// file itself is left as it is; this is only what the page is given to draw.
pub fn shown(bytes: &[u8], side: u32) -> Result<Vec<u8>> {
    jpeg_within(decode_upright(bytes)?, side, 92)
}

/// A JPEG of a picture, at most `side` pixels wide and high. What is
/// transparent in the picture is white in it.
fn jpeg_within(picture: DynamicImage, side: u32, quality: u8) -> Result<Vec<u8>> {
    // A picture that is small already is not made larger.
    let small = if picture.width() > side || picture.height() > side {
        picture.thumbnail(side, side)
    } else {
        picture
    };
    let flat = if small.color().has_alpha() {
        let small = small.into_rgba8();
        let mut flat = RgbImage::new(small.width(), small.height());
        for (target, source) in flat.pixels_mut().zip(small.pixels()) {
            let alpha = u32::from(source[3]);
            let over =
                |value: u8| ((u32::from(value) * alpha + 255 * (255 - alpha) + 127) / 255) as u8;
            *target = Rgb([over(source[0]), over(source[1]), over(source[2])]);
        }
        flat
    } else {
        small.into_rgb8()
    };
    let mut encoded = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut encoded, quality)
        .encode_image(&flat)
        .map_err(|error| BeverError::Invalid(format!("encode picture: {error}")))?;
    Ok(encoded)
}

#[cfg(test)]
mod tests {
    use image::{ImageFormat, Rgba, RgbaImage};

    use super::*;

    fn png(picture: &RgbaImage) -> Vec<u8> {
        let mut bytes = Vec::new();
        picture
            .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
            .unwrap();
        bytes
    }

    #[test]
    fn a_thumbnail_keeps_the_shape_and_fits_the_side() {
        let picture = RgbaImage::from_pixel(400, 100, Rgba([200, 30, 30, 255]));
        let small = image::load_from_memory(&thumbnail(&png(&picture), 120).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (120, 30));
        let pixel = small.to_rgb8().get_pixel(60, 15).0;
        assert!(
            pixel[0] > 180 && pixel[1] < 60 && pixel[2] < 60,
            "{pixel:?}"
        );
    }

    #[test]
    fn what_is_transparent_becomes_white() {
        let picture = RgbaImage::from_pixel(40, 40, Rgba([0, 0, 0, 0]));
        let small = image::load_from_memory(&thumbnail(&png(&picture), 120).unwrap()).unwrap();
        // A small picture is not made larger.
        assert_eq!((small.width(), small.height()), (40, 40));
        assert!(small
            .to_rgb8()
            .get_pixel(20, 20)
            .0
            .iter()
            .all(|value| *value > 245));
    }

    #[test]
    fn a_single_pixel_has_a_thumbnail() {
        let pixel = RgbaImage::from_pixel(1, 1, Rgba([10, 20, 30, 255]));
        let small = image::load_from_memory(&thumbnail(&png(&pixel), 240).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (1, 1));
    }

    /// 96 by 64, in four parts: red, green, blue, and nearly white. Made for
    /// this test.
    const HEIC: &[u8] = include_bytes!("../tests/fixtures/quadrants.heic");

    #[test]
    fn a_photograph_in_the_heif_format_is_read() {
        assert!(is_heif(HEIC));
        assert_eq!(dimensions(HEIC), Some((96, 64)));
        let near = |picture: &RgbImage, x, y, wanted: [u8; 3]| {
            let pixel = picture.get_pixel(x, y).0;
            assert!(
                pixel.iter().zip(wanted).all(|(a, b)| a.abs_diff(b) < 24),
                "{pixel:?} at {x},{y}, not {wanted:?}"
            );
        };
        for picture in [
            decode_upright(HEIC).unwrap().into_rgb8(),
            image::load_from_memory(&shown(HEIC, 4096).unwrap())
                .unwrap()
                .into_rgb8(),
        ] {
            assert_eq!(picture.dimensions(), (96, 64));
            near(&picture, 20, 14, [200, 30, 30]);
            near(&picture, 74, 14, [30, 160, 40]);
            near(&picture, 20, 48, [30, 50, 200]);
            near(&picture, 74, 48, [240, 240, 240]);
        }
        let small = image::load_from_memory(&thumbnail(HEIC, 48).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (48, 32));
        let drawn = image::load_from_memory(&shown(HEIC, 60).unwrap()).unwrap();
        assert_eq!((drawn.width(), drawn.height()), (60, 40));
        // A file cut short is refused, wherever it ends.
        for end in 0..HEIC.len() {
            let _ = (dimensions(&HEIC[..end]), shown(&HEIC[..end], 60));
        }
        assert!(shown(&HEIC[..200], 60).is_err());
    }

    #[test]
    fn what_the_page_draws_by_itself_is_not_taken_for_heif() {
        let file = |brands: &[&[u8; 4]]| {
            let mut head = (8 + 4 * (brands.len() as u32 + 1)).to_be_bytes().to_vec();
            head.extend(b"ftyp");
            head.extend(brands[0]);
            head.extend([0; 4]);
            brands[1..].iter().for_each(|brand| head.extend(*brand));
            head.extend(b"more of the file");
            head
        };
        assert!(is_heif(&file(&[b"heic"])));
        assert!(is_heif(&file(&[b"heix", b"mif1"])));
        assert!(is_heif(&file(&[b"mif1", b"mif1", b"heic"])));
        assert!(!is_heif(&file(&[b"mif1", b"mif1", b"avif"])));
        assert!(!is_heif(&file(&[b"avif", b"mif1", b"heic"])));
        assert!(!is_heif(&file(&[b"isom", b"mp42"])));
        assert!(!is_heif(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"));
        assert!(!is_heif(b"\0\0\0\x18ftyp"));
        assert!(!is_heif(b""));
    }

    #[test]
    fn what_is_not_a_picture_is_refused() {
        assert!(thumbnail(b"not a picture", 120).is_err());
        assert!(decode_upright(&[]).is_err());
    }
}
