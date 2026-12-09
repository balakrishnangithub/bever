//! Attachments that are asked for again.
//!
//! An attachment is kept in a storage under the name of what its content
//! adds up to, so a device that receives one can tell whether it is the
//! attachment. When it is not (a storage held one with other bytes in it),
//! the device cannot put that right: it does not have the attachment. A
//! device that has it can, and does not know that it should: it sent the
//! attachment once and has no reason to look at it again.
//!
//! So the device that found it says so, in a small file beside the notes:
//! `wanted.json`, the names of the attachments it could not receive whole.
//! Every device reads that file in a run when it is there, and sends again
//! what it has of the attachments named, over what the storage holds. It
//! then fetches what it sent, for a storage may take an attachment and go
//! on giving out the damaged one; one that does is given the attachment in
//! a second form ([`super::salted`]). What the storage gives back whole,
//! in either form, is struck from the file. Until then the device that
//! asked leaves the notes that have the attachment for later, says which,
//! and does not fetch the damaged file again and again.
//!
//! The file costs nothing while nothing is wanted: it is not there, or it
//! is empty and known by its version from the listing a run makes anyway.
//! A version of Bever from before it takes it for a file that is not its
//! concern, and neither sends nor asks.
use std::{collections::BTreeSet, fs::File, io::Read};

use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};

use super::{remote::RemoteStore, salted, Layout, Progress, RemoteFile};
use crate::{
    db::Library,
    error::{BeverError, Result},
    models::SyncReport,
};

/// The file's name in the folder of a library.
pub(crate) const WANTED: &str = "wanted.json";

#[derive(Debug, Default, Serialize, Deserialize)]
struct Asked {
    #[serde(default)]
    blobs: BTreeSet<String>,
}

/// What is asked for in a storage, as a run found it and as the run leaves it.
pub(crate) struct Wanted {
    /// As the storage has it.
    found: BTreeSet<String>,
    /// As it is to be: what was sent again is gone, what this run could not
    /// receive is added.
    asked: BTreeSet<String>,
    /// The version of the file in the storage, when it is there and the
    /// storage gives its files versions.
    version: Option<String>,
}

/// The setting under which a library keeps the version of the file it last
/// saw with nothing in it, by storage.
fn seen_empty(destination: &str) -> String {
    format!("sync.wanted.empty.{destination}")
}

fn is_name(sha: &str) -> bool {
    sha.len() == 64 && sha.bytes().all(|byte| byte.is_ascii_hexdigit())
}

impl Wanted {
    /// Reads what is asked for. `listed` is the file as the listing of the
    /// library's folder has it.
    pub(crate) fn read(
        library: &Library,
        remote: &dyn RemoteStore,
        layout: &Layout,
        listed: Option<&RemoteFile>,
    ) -> Result<Self> {
        let Some(file) = listed else {
            return Ok(Self {
                found: BTreeSet::new(),
                asked: BTreeSet::new(),
                version: None,
            });
        };
        let version = Some(file.version.clone()).filter(|version| !version.is_empty());
        let empty =
            version.is_some() && library.setting(&seen_empty(&layout.destination))? == version;
        let found = if empty {
            BTreeSet::new()
        } else {
            // A file that cannot be read as what it should be asks for nothing.
            let bytes = remote.download(&format!("{}/{WANTED}", layout.root))?;
            serde_json::from_slice::<Asked>(&bytes)
                .map(|asked| asked.blobs)
                .unwrap_or_default()
                .into_iter()
                .filter(|sha| is_name(sha))
                .collect()
        };
        Ok(Self {
            asked: found.clone(),
            found,
            version,
        })
    }

    /// The attachments that are asked for and not sent again yet.
    pub(crate) fn asked(&self) -> impl Iterator<Item = &String> {
        self.asked.iter()
    }

    /// Sends again what this library has of the attachments asked for, and
    /// strikes what the storage then gives back whole. `second` is whether
    /// the folder of the second forms is there; it is made when needed.
    pub(crate) fn serve(
        &mut self,
        library: &Library,
        remote: &dyn RemoteStore,
        layout: &Layout,
        second: &mut bool,
        report: &mut SyncReport,
        progress: &mut Progress<'_>,
    ) -> Result<()> {
        let total = self.asked.len() as u64;
        for (index, sha) in self.asked.clone().into_iter().enumerate() {
            progress.check()?;
            let path = library.blob_path(&sha)?;
            // Only what is the attachment itself is sent: a copy that is
            // damaged here too would put nothing right.
            let Some(size) = whole(&path, &sha) else {
                continue;
            };
            progress.emit(
                "attachments",
                format!(
                    "Sending an attachment again that was asked for ({} of {total})",
                    index + 1
                ),
                index as u64 + 1,
                total,
            );
            let given_back = (|| {
                remote.upload_file(&layout.blob(&sha), &path, size)?;
                if salted::gives_back(remote, &layout.blob(&sha), size, 0, &sha)? {
                    return Ok(true);
                }
                salted::send(library, remote, layout, second, &sha, &path, size)?;
                salted::gives_back(remote, &layout.salted_blob(&sha), size, salted::SALT, &sha)
            })();
            match given_back {
                Ok(true) => {
                    report.blobs_uploaded += 1;
                    self.asked.remove(&sha);
                }
                Ok(false) => report.warnings.push(
                    "An attachment that another device asked for was sent again, and the storage still does not give it back as it was sent. It stays asked for; the note it belongs to cannot reach that device through this storage until it does.".into(),
                ),
                // The file could not be read after all: another device may have it.
                Err(BeverError::Io(_)) => {}
                Err(error) => return Err(error),
            }
        }
        Ok(())
    }

    /// Asks for attachments this run could not receive whole.
    pub(crate) fn ask(&mut self, damaged: impl IntoIterator<Item = String>) {
        self.asked
            .extend(damaged.into_iter().filter(|sha| is_name(sha)));
    }

    /// Leaves in the storage what is asked for now, when that is not what
    /// was found there.
    pub(crate) fn settle(
        self,
        library: &Library,
        remote: &dyn RemoteStore,
        layout: &Layout,
    ) -> Result<()> {
        let setting = seen_empty(&layout.destination);
        let version = if self.asked == self.found {
            self.version
        } else {
            let bytes = serde_json::to_vec(&Asked {
                blobs: self.asked.clone(),
            })?;
            let stored = remote.upload(&format!("{}/{WANTED}", layout.root), bytes)?;
            Some(stored.version).filter(|version| !version.is_empty())
        };
        // An empty file is known by its version, and not fetched again.
        match version {
            Some(version) if self.asked.is_empty() => library.set_setting(&setting, &version),
            _ if library.setting(&setting)?.is_some() => library.set_setting(&setting, ""),
            _ => Ok(()),
        }
    }
}

/// The size of the file at `path` when its content adds up to `sha`.
fn whole(path: &std::path::Path, sha: &str) -> Option<u64> {
    let mut file = File::open(path).ok()?;
    let mut sum = Sha256::new();
    let mut piece = vec![0; 256 * 1024];
    let mut size = 0_u64;
    loop {
        let read = file.read(&mut piece).ok()?;
        if read == 0 {
            break;
        }
        sum.update(&piece[..read]);
        size += read as u64;
    }
    (format!("{:x}", sum.finalize()) == sha).then_some(size)
}
