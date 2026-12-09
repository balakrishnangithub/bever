//! What a file that is sent to a storage consists of, for comparing with
//! what the storage says it then holds.
//!
//! A request that ends well says that the storage took a file, not that it
//! took the file that was sent. That is not the same: of 7,799 attachments
//! sent to pCloud in one run, each in a request that ended well, one was
//! held there with a hundred thousand bytes of something else in it, and
//! could not be received by any other device. pCloud and Google Drive say
//! with every file they take what its content adds up to; that is compared
//! with what was sent, and a file that is not held as it was sent is taken
//! away again and sent anew.
use std::{fs::File, io::Read, path::Path};

use sha2::{Digest as _, Sha256};

use crate::error::Result;

/// A file as it was sent: its name, and what its content adds up to in the
/// two ways the storages speak of.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Sent {
    pub name: String,
    pub md5: String,
    pub sha256: String,
}

impl Sent {
    pub(crate) fn of(name: &str, bytes: &[u8]) -> Self {
        Self {
            name: name.to_owned(),
            md5: format!("{:x}", md5::compute(bytes)),
            sha256: format!("{:x}", Sha256::digest(bytes)),
        }
    }

    /// Of a file on this device, read once from beginning to end. An error
    /// is this device's ([`crate::BeverError::Io`]), not the storage's.
    pub(crate) fn of_file(name: &str, source: &Path) -> Result<Self> {
        let mut file = File::open(source)?;
        let (mut md5, mut sha256) = (md5::Context::new(), Sha256::new());
        let mut piece = vec![0; 256 * 1024];
        loop {
            let read = file.read(&mut piece)?;
            if read == 0 {
                break;
            }
            md5.consume(&piece[..read]);
            sha256.update(&piece[..read]);
        }
        Ok(Self {
            name: name.to_owned(),
            md5: format!("{:x}", md5.compute()),
            sha256: format!("{:x}", sha256.finalize()),
        })
    }

    /// Whether what a storage says of the file it holds is this: by the
    /// SHA-256 when it gives one, by the MD5 otherwise. `None` when it gives
    /// neither, and nothing can be said.
    pub(crate) fn is(&self, sha256: Option<&str>, md5: Option<&str>) -> Option<bool> {
        match (sha256, md5) {
            (Some(theirs), _) if !theirs.is_empty() => {
                Some(theirs.eq_ignore_ascii_case(&self.sha256))
            }
            (_, Some(theirs)) if !theirs.is_empty() => Some(theirs.eq_ignore_ascii_case(&self.md5)),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_adds_up_to_the_same_from_memory_and_from_disk() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("a");
        let bytes: Vec<u8> = (0..700_000_u32).map(|n| (n % 251) as u8).collect();
        std::fs::write(&path, &bytes).unwrap();
        let sent = Sent::of("a", &bytes);
        assert_eq!(Sent::of_file("a", &path).unwrap(), sent);
        assert_eq!(
            Sent::of("a", b"hello").md5,
            "5d41402abc4b2a76b9719d911017c592"
        );
        assert_eq!(
            Sent::of("a", b"hello").sha256,
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
    }

    #[test]
    fn a_storage_is_taken_at_the_strongest_word_it_gives() {
        let sent = Sent::of("a", b"hello");
        let (md5, sha256) = (sent.md5.clone(), sent.sha256.to_uppercase());
        assert_eq!(sent.is(Some(&sha256), None), Some(true));
        assert_eq!(sent.is(None, Some(&md5)), Some(true));
        // The SHA-256 decides where both are given.
        assert_eq!(sent.is(Some("00"), Some(&md5)), Some(false));
        assert_eq!(sent.is(None, Some("00")), Some(false));
        assert_eq!(sent.is(None, None), None);
        assert_eq!(sent.is(Some(""), Some("")), None);
    }
}
