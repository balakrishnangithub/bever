//! A second form of an attachment, for a storage that does not give the
//! first one back.
//!
//! A storage may know content it already holds, and keep one copy of it
//! for every file that has it. When that copy is damaged, sending the
//! attachment again puts nothing right: the storage takes it, says what it
//! adds up to, rightly, and goes on giving out its damaged copy. pCloud
//! did so with one attachment of 7,799: each of its two servers gave it
//! out damaged, differently, under a checksum that was right, and a file
//! with the very same content sent to another folder came back with the
//! same damage. The same content with one more byte came back whole.
//!
//! So an attachment that was sent again is fetched to see what the storage
//! gives back, and when that is still not the attachment it is kept a
//! second time, in the folder `salted` beside `blobs`, under the same name,
//! with [`SALT`] bytes of chance in front: content the storage has never
//! seen. A device that needs an attachment takes it from there when it is
//! there. The first form stays where it is, for it is what a version of
//! Bever from before this one looks for.
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, BufWriter, Read, Write},
    path::Path,
};

use sha2::{Digest as _, Sha256};
use uuid::Uuid;

use super::{remote::RemoteStore, Layout};
use crate::{db::Library, error::Result};

/// The folder of the second forms, in the folder of a library.
pub(crate) const SALTED: &str = "salted";

/// How many bytes of chance are in front of an attachment in its second form.
pub(crate) const SALT: usize = 16;

/// The attachments a storage has in the second form.
pub(crate) fn listed(remote: &dyn RemoteStore, layout: &Layout) -> Result<HashSet<String>> {
    Ok(remote
        .list(&layout.salted())?
        .map(|listing| listing.files)
        .unwrap_or_default()
        .into_iter()
        .map(|file| file.name)
        .collect())
}

/// Reads past what is in front of an attachment. `false` when the file
/// ends before the attachment begins.
fn past_the_front(reader: &mut dyn Read, front: usize) -> io::Result<bool> {
    let mut salt = [0_u8; SALT];
    match reader.read_exact(&mut salt[..front.min(SALT)]) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => Ok(false),
        Err(error) => Err(error),
    }
}

/// Whether the storage gives back the attachment `sha256` from `path`,
/// where it is kept behind `front` bytes that are not of it. The content
/// is read and not kept.
pub(crate) fn gives_back(
    remote: &dyn RemoteStore,
    path: &str,
    size: u64,
    front: usize,
    sha256: &str,
) -> Result<bool> {
    let mut whole = false;
    remote.download_to(path, size + front as u64, &mut |reader| {
        whole = false;
        if !past_the_front(reader, front)? {
            return Ok(());
        }
        let mut sum = Sha256::new();
        let mut piece = vec![0; 256 * 1024];
        loop {
            let read = reader.read(&mut piece)?;
            if read == 0 {
                break;
            }
            sum.update(&piece[..read]);
        }
        whole = format!("{:x}", sum.finalize()) == sha256;
        Ok(())
    })?;
    Ok(whole)
}

/// Sends the attachment `sha256`, which is the file `source` of `size`
/// bytes, in the second form. The folder is made when `there` says it is
/// not there yet.
pub(crate) fn send(
    library: &Library,
    remote: &dyn RemoteStore,
    layout: &Layout,
    there: &mut bool,
    sha256: &str,
    source: &Path,
    size: u64,
) -> Result<()> {
    if !*there {
        remote.ensure_folder(&layout.salted())?;
        *there = true;
    }
    let scratch = library.scratch_path();
    let written = (|| -> io::Result<()> {
        let mut file = BufWriter::with_capacity(256 * 1024, File::create(&scratch)?);
        file.write_all(Uuid::new_v4().as_bytes())?;
        io::copy(&mut File::open(source)?, &mut file)?;
        file.flush()
    })();
    let sent = match written {
        Ok(()) => remote.upload_file(&layout.salted_blob(sha256), &scratch, size + SALT as u64),
        Err(error) => Err(error.into()),
    };
    let _ = fs::remove_file(&scratch);
    sent
}

/// Fetches the attachment `sha256` from its second form into the library.
/// `false` when what the storage gave was not the attachment; nothing is
/// kept of it then. `size` is the attachment's, or 0 when it is not known.
pub(crate) fn fetch(
    library: &Library,
    remote: &dyn RemoteStore,
    layout: &Layout,
    sha256: &str,
    size: u64,
) -> Result<bool> {
    let expected = if size == 0 { 0 } else { size + SALT as u64 };
    let mut whole = false;
    remote.download_to(&layout.salted_blob(sha256), expected, &mut |mut reader| {
        whole = past_the_front(reader, SALT)? && library.store_blob_that_is(sha256, &mut reader)?;
        Ok(())
    })?;
    Ok(whole)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_that_ends_before_the_attachment_begins_is_not_the_attachment() {
        let mut short: &[u8] = b"too short";
        assert!(!past_the_front(&mut short, SALT).unwrap());
        let mut enough: &[u8] = b"0123456789abcdefthe attachment";
        assert!(past_the_front(&mut enough, SALT).unwrap());
        assert_eq!(enough, b"the attachment");
        let mut plain: &[u8] = b"the attachment";
        assert!(past_the_front(&mut plain, 0).unwrap());
        assert_eq!(plain, b"the attachment");
    }
}
