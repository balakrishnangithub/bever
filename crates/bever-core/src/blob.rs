use std::{
    fs::{self, File},
    io::{BufReader, BufWriter, Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

use md5::Context as Md5;
use sha2::{Digest as _, Sha256};
use uuid::Uuid;

use crate::{db::Library, error::Result, BeverError};

/// Width and height a picture is brought within for the list of notes.
const THUMBNAIL_SIDE: u32 = 240;
/// Largest picture a thumbnail is made of; decoding it takes memory.
const THUMBNAIL_MAX_BYTES: u64 = 64 * 1024 * 1024;
/// Width and height a photograph that has to be decoded to be shown is
/// brought within: more than any screen has, and what a camera of twelve
/// million pixels takes.
const SHOWN_SIDE: u32 = 4096;
/// Room given to the pictures made of such photographs. They are made again
/// when they are wanted, so the ones made first make way for new ones.
const SHOWN_ROOM: u64 = 300 * 1024 * 1024;

/// Held while such a picture is made: each takes hundreds of megabytes of
/// memory for a moment, and a note may have many.
static MAKING: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredBlob {
    pub sha256: String,
    pub md5: String,
    pub size: u64,
}

struct BlobWriter {
    file: BufWriter<File>,
    sha256: Sha256,
    md5: Md5,
    size: u64,
}

impl Write for BlobWriter {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let written = self.file.write(buf)?;
        self.sha256.update(&buf[..written]);
        self.md5.consume(&buf[..written]);
        self.size += written as u64;
        Ok(written)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        self.file.flush()
    }
}

impl Library {
    /// Stores bytes that are at hand, for the tests.
    #[cfg(test)]
    pub(crate) fn store_blob(&self, bytes: &[u8]) -> Result<StoredBlob> {
        self.store_blob_reader(&mut std::io::BufReader::new(bytes))
    }

    /// Streams bytes into the store and returns their hashes. Nothing is kept
    /// when reading fails part-way.
    pub fn store_blob_reader(&self, reader: &mut impl Read) -> Result<StoredBlob> {
        let staging = self.scratch_path();
        let stored = self.write_staging(reader, &staging);
        if stored.is_err() {
            let _ = fs::remove_file(&staging);
        }
        self.publish_staging(&staging, stored?)
    }

    /// Streams bytes into the store when they are the attachment `sha256`,
    /// and says whether they were. Bytes that are something else are not
    /// kept: they belong to no note.
    pub(crate) fn store_blob_that_is(&self, sha256: &str, reader: &mut impl Read) -> Result<bool> {
        let staging = self.scratch_path();
        match self.write_staging(reader, &staging) {
            Ok(stored) if stored.sha256 == sha256 => {
                self.publish_staging(&staging, stored).map(|_| true)
            }
            Ok(_) => {
                let _ = fs::remove_file(&staging);
                Ok(false)
            }
            Err(error) => {
                let _ = fs::remove_file(&staging);
                Err(error)
            }
        }
    }

    /// Where a file may be written that is gone again when the work on it
    /// is done; [`Library::remove_stale_staging`] removes what a killed
    /// process left.
    pub(crate) fn scratch_path(&self) -> PathBuf {
        self.blob_dir.join(format!(".{}", Uuid::new_v4()))
    }

    fn write_staging(&self, reader: &mut impl Read, staging: &Path) -> Result<StoredBlob> {
        let file = File::create(staging)?;
        let mut writer = BlobWriter {
            file: BufWriter::with_capacity(256 * 1024, file),
            sha256: Sha256::new(),
            md5: Md5::new(),
            size: 0,
        };
        std::io::copy(reader, &mut writer)?;
        writer.flush()?;
        Ok(StoredBlob {
            sha256: format!("{:x}", writer.sha256.finalize()),
            md5: format!("{:x}", writer.md5.compute()),
            size: writer.size,
        })
    }

    fn publish_staging(&self, staging: &Path, stored: StoredBlob) -> Result<StoredBlob> {
        let destination = self.blob_path(&stored.sha256)?;
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent)?;
        }
        if destination.exists() {
            fs::remove_file(staging)?;
        } else if let Err(error) = fs::rename(staging, &destination) {
            if destination.exists() {
                fs::remove_file(staging)?;
            } else {
                let _ = fs::remove_file(staging);
                return Err(error.into());
            }
        }
        Ok(stored)
    }

    /// Removes staging files left behind by a process that was killed while
    /// storing a blob, and the pictures an earlier version made to show
    /// photographs by. Call once at startup, before anything is imported.
    pub fn remove_stale_staging(&self) -> Result<()> {
        for entry in fs::read_dir(&self.blob_dir)? {
            let entry = entry?;
            let is_staging = entry.file_name().to_string_lossy().starts_with('.');
            if is_staging && entry.file_type()?.is_file() {
                let _ = fs::remove_file(entry.path());
            }
        }
        for entry in fs::read_dir(self.blob_dir.join("thumbnails"))
            .into_iter()
            .flatten()
            .flatten()
        {
            if entry.file_name().to_string_lossy().ends_with(SHOWN_BEFORE) {
                let _ = fs::remove_file(entry.path());
            }
        }
        Ok(())
    }

    pub fn blob_path(&self, sha256: &str) -> Result<PathBuf> {
        if sha256.len() != 64 || !sha256.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Err(BeverError::Invalid("invalid blob SHA-256".into()));
        }
        Ok(self
            .blob_dir
            .join(&sha256[0..2])
            .join(&sha256[2..4])
            .join(sha256))
    }

    pub fn read_blob(&self, sha256: &str) -> Result<Vec<u8>> {
        Ok(fs::read(self.blob_path(sha256)?)?)
    }

    pub fn open_blob(&self, sha256: &str) -> Result<File> {
        Ok(File::open(self.blob_path(sha256)?)?)
    }

    fn thumbnail_path(&self, sha256: &str) -> Result<PathBuf> {
        // Checks the name, which becomes part of a path.
        self.blob_path(sha256)?;
        Ok(self
            .blob_dir
            .join("thumbnails")
            .join(format!("{sha256}.jpg")))
    }

    /// A small JPEG of the picture with these bytes, for the list of notes.
    /// It is made once and kept next to the attachments.
    pub fn thumbnail(&self, sha256: &str) -> Result<Vec<u8>> {
        let path = self.thumbnail_path(sha256)?;
        if let Ok(known) = fs::read(&path) {
            return Ok(known);
        }
        let source = self.blob_path(sha256)?;
        if fs::metadata(&source)?.len() > THUMBNAIL_MAX_BYTES {
            return Err(BeverError::Invalid(
                "the picture is too large for a thumbnail".into(),
            ));
        }
        // Of a photograph that is shown by a smaller one, that one is taken:
        // the whole is then decoded once for both.
        let small = if self.is_shown_smaller(sha256) {
            crate::picture::thumbnail(&self.shown_picture(sha256)?, THUMBNAIL_SIDE)?
        } else {
            crate::picture::thumbnail(&fs::read(source)?, THUMBNAIL_SIDE)?
        };
        keep_made(&path, &small);
        Ok(small)
    }

    fn shown_path(&self, sha256: &str) -> Result<PathBuf> {
        Ok(self.thumbnail_path(sha256)?.with_extension(SHOWN_ENDING))
    }

    /// Whether the picture with these bytes is a photograph too large to be
    /// drawn from its own file. Only the beginning of the file is read.
    pub fn is_shown_smaller(&self, sha256: &str) -> bool {
        let size = self.open_blob(sha256).ok().and_then(|file| {
            image::ImageReader::with_format(BufReader::new(file), image::ImageFormat::Jpeg)
                .into_dimensions()
                .ok()
        });
        crate::picture::is_larger(size, SHOWN_SIDE)
    }

    /// The JPEG that the photograph with these bytes is shown as, when it is
    /// not shown from its own file. The photograph itself stays as it is: it
    /// is what is synchronized, exported, opened, shared and saved.
    pub fn shown_picture(&self, sha256: &str) -> Result<Vec<u8>> {
        let path = self.shown_path(sha256)?;
        if let Ok(known) = fs::read(&path) {
            return Ok(known);
        }
        let _one = MAKING.lock().unwrap_or_else(PoisonError::into_inner);
        // Asked for twice, it was made meanwhile.
        if let Ok(known) = fs::read(&path) {
            return Ok(known);
        }
        let shown = crate::picture::shown(&self.read_blob(sha256)?, SHOWN_SIDE)?;
        keep_made(&path, &shown);
        if let Some(parent) = path.parent() {
            make_room(parent, SHOWN_ROOM);
        }
        Ok(shown)
    }

    /// Removes an attachment's file, and the pictures made of it.
    pub(crate) fn remove_blob(&self, sha256: &str) -> Result<()> {
        let _ = fs::remove_file(self.thumbnail_path(sha256)?);
        let _ = fs::remove_file(self.shown_path(sha256)?);
        match fs::remove_file(self.blob_path(sha256)?) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        }
    }
}

/// What the name of a picture made of a photograph ends in, beside the
/// small ones. Up to 1.12.1 it was `shown.jpg`; one of a photograph of more
/// than 100 million pixels was no larger than a stamp.
const SHOWN_ENDING: &str = "shown2.jpg";
const SHOWN_BEFORE: &str = ".shown.jpg";

/// Keeps a picture that was made for the next time it is wanted. It is
/// shown either way, so not being able to is no failure.
fn keep_made(path: &Path, picture: &[u8]) {
    let Some(parent) = path.parent() else {
        return;
    };
    if fs::create_dir_all(parent).is_ok() {
        let staging = parent.join(format!(".{}", Uuid::new_v4()));
        if fs::write(&staging, picture).is_err() || fs::rename(&staging, path).is_err() {
            let _ = fs::remove_file(&staging);
        }
    }
}

/// Removes the pictures made of photographs that were made first, until the
/// rest take no more than `room`. The one made last always stays.
fn make_room(folder: &Path, room: u64) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    let mut made = entries
        .flatten()
        .filter(|entry| entry.file_name().to_string_lossy().ends_with(SHOWN_ENDING))
        .filter_map(|entry| {
            let about = entry.metadata().ok()?;
            Some((about.modified().ok()?, about.len(), entry.path()))
        })
        .collect::<Vec<_>>();
    made.sort_by_key(|entry| std::cmp::Reverse(entry.0));
    let mut taken = 0;
    for (at, (_, size, path)) in made.into_iter().enumerate() {
        taken += size;
        if at > 0 && taken > room {
            let _ = fs::remove_file(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn a_photograph_too_large_to_draw_is_shown_by_a_smaller_one() {
        let directory = tempdir().unwrap();
        let library = Library::open_at(
            directory.path().join("db.sqlite"),
            directory.path().join("blobs"),
        )
        .unwrap();
        let jpeg = |width, height| {
            let mut bytes = Vec::new();
            image::GrayImage::from_pixel(width, height, image::Luma([90]))
                .write_to(
                    &mut std::io::Cursor::new(&mut bytes),
                    image::ImageFormat::Jpeg,
                )
                .unwrap();
            library.store_blob(&bytes).unwrap().sha256
        };
        let large = jpeg(4800, 4100);
        assert!(library.is_shown_smaller(&large));
        let size = |bytes: &[u8]| crate::picture::dimensions(bytes).unwrap();
        assert_eq!(size(&library.shown_picture(&large).unwrap()), (4096, 3499));
        assert_eq!(size(&library.thumbnail(&large).unwrap()), (240, 205));
        // A page of a long capture stays readable only at its own size.
        assert!(!library.is_shown_smaller(&jpeg(600, 9000)));
        let heic = library
            .store_blob(include_bytes!("../tests/fixtures/grid.heic"))
            .unwrap()
            .sha256;
        assert!(!library.is_shown_smaller(&heic));
        // What an earlier version made is cleared away; what this one made stays.
        let made = directory.path().join("blobs/thumbnails");
        fs::write(made.join("before.shown.jpg"), b"small").unwrap();
        library.remove_stale_staging().unwrap();
        assert!(!made.join("before.shown.jpg").exists());
        assert!(library.shown_path(&large).unwrap().exists());
    }

    #[test]
    fn a_photograph_is_shown_by_a_picture_made_of_it_and_stays_itself() {
        let directory = tempdir().unwrap();
        let library = Library::open_at(
            directory.path().join("db.sqlite"),
            directory.path().join("blobs"),
        )
        .unwrap();
        let photograph = include_bytes!("../tests/fixtures/quadrants.heic");
        let note = library.create_note(None).unwrap();
        let stored = library
            .add_resource(&note.id, &mut &photograph[..], "20261224_101500.heic", None)
            .unwrap();
        assert_eq!(stored.mime, "image/heic");
        assert_eq!((stored.width, stored.height), (Some(96), Some(64)));
        // Its text can be searched for like any other picture's.
        assert_eq!(library.ocr_pending().unwrap(), 1);

        let shown = library.shown_picture(&stored.sha256).unwrap();
        assert!(shown.starts_with(b"\xff\xd8\xff"));
        assert_eq!(library.read_blob(&stored.sha256).unwrap(), photograph);
        let kept = library.shown_path(&stored.sha256).unwrap();
        assert_eq!(fs::read(&kept).unwrap(), shown);
        assert_ne!(kept, library.thumbnail_path(&stored.sha256).unwrap());
        assert!(library.shown_picture("../outside").is_err());
        library
            .delete_notes_permanently(std::slice::from_ref(&note.id))
            .unwrap();
        assert!(!kept.exists());
    }

    #[test]
    fn pictures_made_of_photographs_take_no_more_than_their_room() {
        let directory = tempdir().unwrap();
        let folder = directory.path();
        let now = std::time::SystemTime::now();
        for (name, age) in [
            ("a.shown2.jpg", 30),
            ("b.shown2.jpg", 20),
            ("c.shown2.jpg", 10),
            ("a.jpg", 40),
        ] {
            fs::write(folder.join(name), [0; 100]).unwrap();
            File::options()
                .write(true)
                .open(folder.join(name))
                .unwrap()
                .set_modified(now - std::time::Duration::from_secs(age))
                .unwrap();
        }
        let left = || {
            let mut names = fs::read_dir(folder)
                .unwrap()
                .map(|entry| entry.unwrap().file_name().into_string().unwrap())
                .collect::<Vec<_>>();
            names.sort();
            names
        };
        make_room(folder, 1000);
        assert_eq!(left().len(), 4);
        // The one made first goes; the small pictures of the list stay.
        make_room(folder, 250);
        assert_eq!(left(), ["a.jpg", "b.shown2.jpg", "c.shown2.jpg"]);
        make_room(folder, 10);
        assert_eq!(left(), ["a.jpg", "c.shown2.jpg"]);
    }

    #[test]
    fn blobs_are_verifiable_and_deduplicated() {
        let directory = tempdir().unwrap();
        let library = Library::open_at(
            directory.path().join("db.sqlite"),
            directory.path().join("blobs"),
        )
        .unwrap();
        let first = library.store_blob(b"bever").unwrap();
        let second = library.store_blob(b"bever").unwrap();
        assert_eq!(first, second);
        assert_eq!(library.read_blob(&first.sha256).unwrap(), b"bever");
        assert_eq!(first.md5, "09aee0fa7484b262a39863a9fdaa5c20");
    }
}
