//! Synchronization of notes and their attachments.
//!
//! Each note is one remote envelope with a revision that only grows. The
//! listing of the folder they are in gives each envelope's version, which
//! stands for its content; the library keeps the version it last saw of each,
//! so a run can tell which envelopes changed without downloading any.
//!
//! An envelope also describes the notebook its note is in. A run uploads the
//! notebook list last, so a second device that synchronizes meanwhile, or
//! after an interrupted run, meets notes whose notebook is in no list yet;
//! the description lets it file them correctly all the same.
use std::{
    collections::{HashMap, HashSet},
    io,
};

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};
use uuid::Uuid;

use super::{
    destination::{self, DELETED},
    metadata, note_file,
    remote::{RemoteFile, RemoteStore},
    salted,
    transfer::{for_each_parallel, WORKERS},
    Layout, Progress,
};
use crate::{
    db::Library,
    error::{BeverError, FileTrouble, Result},
    models::{Note, Notebook, Stack, SyncReport},
    repository::{
        default_notebook, insert_note, note_with, reindex_note, sorted_json, unindex_note,
    },
    resources::mark_ocr_pending,
};

/// Notes handled per round. Bounds memory: only this many note bodies are
/// held at once, however large the library is.
const BATCH: usize = 32;

/// Most bytes of notes sent in one request. Notes are small, and a batch of
/// them nearly always travels in one; this keeps a few very long ones from
/// making a request that takes minutes and is repeated whole when it fails.
const REQUEST_BYTES: usize = 8 * 1024 * 1024;

/// `sync_state.remote_version` of an envelope whose version is not known:
/// it is downloaded when next listed.
const UNKNOWN: &str = "-";

/// `sync_state.synced_hash` of a note that must be uploaded although the
/// user did not edit it (for example after text recognition finished).
const NEEDS_PUSH: &str = "";
/// `sync_state.local_revision` of a note the storage is not known to have
/// as it is here.
const NOT_AS_HERE: i64 = -1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Envelope {
    id: String,
    revision: i64,
    updated_at: i64,
    device_id: String,
    deleted: bool,
    payload: Option<Note>,
    /// The notebook the note is in, and the stack that notebook is in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    notebook: Option<Notebook>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    stack: Option<Stack>,
}

/// Where a remote note belongs, as its envelope describes it.
struct Placement {
    notebook: Option<Notebook>,
    stack: Option<Stack>,
}

#[derive(Debug, Clone, Default)]
struct SyncState {
    remote_revision: i64,
    synced_hash: String,
    /// The version of the envelope this library last saw; see
    /// [`RemoteFile::version`].
    remote_version: String,
}

/// One note's [`SyncState`] at a storage, and the revision the note has
/// here when the storage has it as it is here.
struct Record<'a> {
    id: &'a str,
    revision: i64,
    mark: &'a str,
    version: &'a str,
    local_revision: i64,
}

/// Which of the folders a run works in were already there when it began. One
/// that was made by this run is empty, and is not listed.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Folders {
    pub(crate) items: bool,
    pub(crate) blobs: bool,
    /// The folder of attachments in their second form; see [`salted`].
    /// It is there only where a storage did not give an attachment back.
    pub(crate) salted: bool,
}

/// Notes that travel in one request, and the files they travel as.
struct Upload<T> {
    notes: Vec<T>,
    files: Vec<(String, Vec<u8>)>,
}

/// Divides files into requests of at most [`REQUEST_BYTES`] each, and of
/// no more files than the store takes with one (`at_most`); a file larger
/// than that travels alone.
fn requests<T>(files: Vec<(T, String, Vec<u8>)>, at_most: usize) -> Vec<Upload<T>> {
    let mut uploads: Vec<Upload<T>> = Vec::new();
    let mut bytes_in_last = 0;
    for (note, name, bytes) in files {
        let fits = uploads
            .last()
            .is_some_and(|last| last.files.len() < BATCH.min(at_most))
            && bytes_in_last + bytes.len() <= REQUEST_BYTES;
        if !fits {
            uploads.push(Upload {
                notes: Vec::new(),
                files: Vec::new(),
            });
            bytes_in_last = 0;
        }
        bytes_in_last += bytes.len();
        let last = uploads.last_mut().expect("one was just added");
        last.notes.push(note);
        last.files.push((name, bytes));
    }
    uploads
}

/// One synchronization run's view of the remote notes.
pub(crate) struct Session<'a> {
    library: &'a Library,
    remote: &'a dyn RemoteStore,
    layout: &'a Layout,
    files: Vec<RemoteFile>,
    folders: Folders,
    states: HashMap<String, SyncState>,
    /// Whether the library is kept in other storages too. What this run
    /// receives is then theirs to be given.
    others: bool,
    /// Attachment files that could not be read in this run, each with the
    /// reason: they are not tried again for every note that has them.
    unreadable: HashMap<String, String>,
    /// Attachments the storage is known not to hold whole: they are asked
    /// for already, and not fetched until they were sent again.
    asked: HashSet<String>,
    /// Attachments this run found damaged in the storage.
    damaged: HashSet<String>,
}

/// A note about to be uploaded, and the attachments that must reach the
/// remote before it.
struct Candidate {
    note: Note,
    /// Digest and file name of each.
    needs: Vec<(String, String)>,
}

/// Why an attachment's file could not be read, as the end of the sentence
/// "… was not uploaded: ".
fn why_unreadable(name: &str, error: &io::Error) -> String {
    match FileTrouble::of(error) {
        Some(FileTrouble::Blocked) => format!(
            "the security software on this device (Windows Security or another antivirus) blocked its attachment “{name}” because it takes it for harmful. If you trust the file, allow or restore it there and synchronize again."
        ),
        Some(FileTrouble::Missing) => {
            format!("the file of its attachment “{name}” is missing on this device. If security software removed it, importing the note again brings it back.")
        }
        Some(FileTrouble::Denied | FileTrouble::InUse) => format!(
            "its attachment “{name}” is held by another program, or access to it was refused ({error})."
        ),
        _ => format!("its attachment “{name}” could not be read ({error})."),
    }
}

impl<'a> Session<'a> {
    pub(crate) fn open(
        library: &'a Library,
        remote: &'a dyn RemoteStore,
        layout: &'a Layout,
        folders: Folders,
        progress: &mut Progress<'_>,
    ) -> Result<Self> {
        let files = if folders.items {
            progress.emit("discovering", "Listing remote notes", 0, 0);
            remote
                .list(&layout.items())?
                .map(|listing| listing.files)
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        let others = destination::has_others(&library.connection.lock(), &layout.destination)?;
        Ok(Self {
            library,
            remote,
            layout,
            files,
            folders,
            states: sync_states(library, &layout.destination)?,
            others,
            unreadable: HashMap::new(),
            asked: HashSet::new(),
            damaged: HashSet::new(),
        })
    }

    /// Names attachments that are asked for again in this storage: the
    /// notes that have them are left for later without fetching them.
    pub(crate) fn leave_for_later(&mut self, asked: impl IntoIterator<Item = String>) {
        self.asked.extend(asked);
    }

    /// The attachments this run could not receive whole.
    pub(crate) fn damaged(&mut self) -> HashSet<String> {
        std::mem::take(&mut self.damaged)
    }

    /// Downloads and applies every remote note that changed since this
    /// library last saw it.
    pub(crate) fn pull(
        &mut self,
        report: &mut SyncReport,
        progress: &mut Progress<'_>,
    ) -> Result<()> {
        let changed: Vec<RemoteFile> = self
            .files
            .iter()
            .filter(|file| {
                note_id_from_filename(&file.name).is_some_and(|id| !self.is_unchanged(id, file))
            })
            .cloned()
            .collect();
        let total = changed.len() as u64;
        if total == 0 {
            return Ok(());
        }
        // Deleted here, and this storage does not know of it yet.
        let deleted_here = local_note_tombstones(self.library)?
            .into_iter()
            .map(|(id, _)| id)
            .filter(|id| !self.knows_deletion(id))
            .collect::<HashSet<_>>();
        let (remote, items) = (self.remote, self.layout.items());
        let destination = self.layout.destination.as_str();
        let cancel = progress.cancel();
        let mut downloaded = 0;
        for batch in changed.chunks(BATCH) {
            progress.check()?;
            let mut envelopes = Vec::with_capacity(batch.len());
            for_each_parallel(
                batch.to_vec(),
                WORKERS,
                &cancel,
                |file| remote.download(&format!("{items}/{}", file.name)),
                |file, bytes| {
                    let envelope: Envelope = serde_json::from_slice(&bytes).map_err(|error| {
                        BeverError::Remote(format!(
                            "the remote note {} is unreadable: {error}",
                            file.name
                        ))
                    })?;
                    if note_id_from_filename(&file.name) != Some(envelope.id.as_str()) {
                        return Err(BeverError::Remote(format!(
                            "the remote note {} names a different note",
                            file.name
                        )));
                    }
                    downloaded += 1;
                    progress.emit(
                        "pulling",
                        format!("Downloading notes ({downloaded} of {total})"),
                        downloaded,
                        total,
                    );
                    envelopes.push((envelope, file.version));
                    Ok(())
                },
            )?;
            // Completion order varies; apply in a stable order.
            envelopes.sort_by(|(left, _), (right, _)| left.id.cmp(&right.id));

            let mut to_apply = Vec::new();
            let mut placements = Vec::new();
            for (envelope, version) in envelopes {
                let seen = self
                    .states
                    .get(&envelope.id)
                    .map_or(0, |state| state.remote_revision);
                if envelope.revision <= seen {
                    // Nothing new, but it is now known by its version and is
                    // not downloaded again.
                    self.remember_version(&envelope.id, &version)?;
                    continue;
                }
                if envelope.deleted {
                    let outcome = apply_remote_deletion(
                        self.library,
                        destination,
                        &envelope.id,
                        self.others,
                    )?;
                    if outcome == Deletion::Removed {
                        report.pulled += 1;
                    }
                    // A note edited here since the last run outlives a remote
                    // deletion and is uploaded again.
                    let mark = if outcome == Deletion::Outlived {
                        NEEDS_PUSH
                    } else {
                        DELETED
                    };
                    self.record(Record {
                        id: &envelope.id,
                        revision: envelope.revision,
                        mark,
                        version: &version,
                        local_revision: NOT_AS_HERE,
                    })?;
                    continue;
                }
                let Some(mut note) = envelope.payload else {
                    return Err(BeverError::Remote(format!(
                        "the remote note {} has no content",
                        envelope.id
                    )));
                };
                note.revision = envelope.revision;
                if deleted_here.contains(&note.id) {
                    // Deleted here since the last run; the deletion is
                    // uploaded by `push` with a revision above this one.
                    self.record(Record {
                        id: &note.id,
                        revision: envelope.revision,
                        mark: NEEDS_PUSH,
                        version: &version,
                        local_revision: NOT_AS_HERE,
                    })?;
                    continue;
                }
                placements.push(Placement {
                    notebook: envelope.notebook,
                    stack: envelope.stack,
                });
                to_apply.push((note, version));
            }
            // Attachments are stored now and referenced when the notes are
            // applied just below; cleanup must wait until both have happened.
            // (Taken only here: deleting a note above needs the gate itself.)
            let _blobs = self.library.blob_guard();
            let (withheld, damaged) = self.download_blobs(&to_apply, report, progress)?;
            self.damaged.extend(damaged);
            for ((note, version), placement) in to_apply.into_iter().zip(placements) {
                let incomplete = note.resources.iter().any(|resource| {
                    withheld.contains(&resource.sha256)
                        || resource
                            .alternate_sha256
                            .as_ref()
                            .is_some_and(|sha| withheld.contains(sha))
                });
                if incomplete {
                    // A note is not taken without what belongs to it. It is
                    // not recorded either, so the next run finds it still
                    // to be received.
                    let title = if note.title.is_empty() {
                        "Untitled"
                    } else {
                        &note.title
                    };
                    report.warnings.push(format!(
                        "“{title}” was left for later: the storage holds an attachment of it damaged. It is asked for again, and the note arrives once a device that has it has synchronized."
                    ));
                    continue;
                }
                let outcome = apply_remote_note(self.library, destination, &note, &placement)?;
                if outcome.conflict {
                    report.conflicts += 1;
                }
                // A note this library has already, from another storage,
                // was only compared: nothing arrived.
                if !outcome.as_here {
                    report.pulled += 1;
                }
                let (mark, local_revision) = if outcome.needs_push {
                    (NEEDS_PUSH.to_owned(), NOT_AS_HERE)
                } else {
                    (content_hash(&note)?, note.revision)
                };
                self.record(Record {
                    id: &note.id,
                    revision: note.revision,
                    mark: &mark,
                    version: &version,
                    local_revision,
                })?;
            }
            progress.seen(report);
        }
        Ok(())
    }

    /// Fetches the attachments of `notes` that this library does not have.
    /// Returns those it is left without, because the storage does not hold
    /// them whole, and of these the ones this run found so (the others
    /// were known, and not fetched).
    fn download_blobs(
        &self,
        notes: &[(Note, String)],
        report: &mut SyncReport,
        progress: &mut Progress<'_>,
    ) -> Result<(HashSet<String>, Vec<String>)> {
        let mut wanted = Vec::new();
        let mut withheld = HashSet::new();
        let mut seen = HashSet::new();
        for (note, _) in notes {
            for resource in &note.resources {
                let name = resource.file_name.as_deref().unwrap_or("attachment");
                let blobs = [
                    Some((&resource.sha256, resource.size)),
                    resource.alternate_sha256.as_ref().map(|sha| (sha, 0)),
                ];
                for (sha, size) in blobs.into_iter().flatten() {
                    if seen.insert(sha.clone()) && !self.library.blob_path(sha)?.exists() {
                        if self.asked.contains(sha) {
                            withheld.insert(sha.clone());
                        } else {
                            wanted.push((sha.clone(), size, name.to_owned()));
                        }
                    }
                }
            }
        }
        let total = wanted.len() as u64;
        let (library, remote, layout) = (self.library, self.remote, self.layout);
        // Attachments the storage did not give back in their first form
        // are taken from the second.
        let second = if self.folders.salted && !wanted.is_empty() {
            salted::listed(remote, layout)?
        } else {
            HashSet::new()
        };
        let mut finished = 0;
        let mut damaged = Vec::new();
        for_each_parallel(
            wanted,
            WORKERS,
            &progress.cancel(),
            |(sha, size, _)| {
                if second.contains(sha) && salted::fetch(library, remote, layout, sha, *size)? {
                    return Ok(true);
                }
                // An attachment is what its name adds up to, or it is not
                // the attachment. It is fetched a second time before that
                // is believed of what the storage holds.
                for _ in 0..2 {
                    let mut whole = false;
                    remote.download_to(&layout.blob(sha), *size, &mut |mut reader| {
                        whole = library.store_blob_that_is(sha, &mut reader)?;
                        Ok(())
                    })?;
                    if whole {
                        return Ok(true);
                    }
                }
                Ok(false)
            },
            |(sha, _, name), whole| {
                finished += 1;
                if whole {
                    report.blobs_downloaded += 1;
                } else {
                    damaged.push(sha);
                }
                progress.seen(report);
                progress.emit(
                    "attachments",
                    format!("Downloading attachments ({finished} of {total}): {name}"),
                    finished,
                    total,
                );
                Ok(())
            },
        )?;
        withheld.extend(damaged.iter().cloned());
        Ok((withheld, damaged))
    }

    /// Uploads notes that changed here, then deletions.
    pub(crate) fn push(
        &mut self,
        report: &mut SyncReport,
        progress: &mut Progress<'_>,
    ) -> Result<()> {
        let pending = pending_note_ids(self.library, &self.layout.destination)?;
        let total = pending.len() as u64;
        let (library, remote, layout) = (self.library, self.remote, self.layout);
        let cancel = progress.cancel();
        let device_id = library.device_id().to_owned();
        // What the remote holds of attachments is asked once, and only when
        // a note with an attachment is uploaded: a run that uploads text
        // alone never asks. A folder this run made holds nothing.
        let mut remote_blobs: Option<HashSet<String>> = (!self.folders.blobs).then(HashSet::new);
        let mut no_blobs = HashSet::new();
        let mut uploaded_notes = 0;
        let mut uploaded_blobs = 0;
        for batch in pending.chunks(BATCH) {
            progress.check()?;
            // Keeps the attachment files in place while they are uploaded.
            let _blobs = library.blob_guard();
            let mut notes = Vec::with_capacity(batch.len());
            for id in batch {
                match library.get_note(id) {
                    // Changed and put back as it was, which a discarded
                    // edit is; or sent to another storage, or received
                    // from one, since this one had it. The remote has this
                    // very note, and sending it again would tell every
                    // device of a change that is none.
                    Ok(note) if self.is_as_synced(&note)? => self.settle(&note)?,
                    Ok(note) => notes.push(note),
                    // Deleted since the list was made.
                    Err(BeverError::NotFound(_)) => {}
                    Err(error) => return Err(error),
                }
            }
            if remote_blobs.is_none() && notes.iter().any(|note| !note.resources.is_empty()) {
                progress.emit("discovering", "Listing remote attachments", 0, 0);
                let listed = remote
                    .list(&layout.blobs())?
                    .map(|listing| listing.files)
                    .unwrap_or_default();
                remote_blobs = Some(listed.into_iter().map(|file| file.name).collect());
            }
            // Without a listing no note here has an attachment, and the set
            // is not looked at.
            let known = remote_blobs.as_mut().unwrap_or(&mut no_blobs);

            // A note goes up whole: its attachments first, then the note. One
            // whose attachment cannot be read here (the file is missing, or
            // something on this device withholds it) is held back, said so
            // with the reason, and left for a later run. The other notes go.
            let mut missing = Vec::new();
            let mut queued = HashSet::new();
            let mut candidates = Vec::with_capacity(notes.len());
            let held_back = |report: &mut SyncReport, note: &Note, reason: &str| {
                let title = if note.title.is_empty() {
                    "Untitled"
                } else {
                    &note.title
                };
                report
                    .warnings
                    .push(format!("“{title}” was not uploaded: {reason}"));
            };
            for note in notes {
                let mut needed = Vec::new();
                let mut needs = Vec::new();
                let mut unreadable = None;
                for resource in &note.resources {
                    let name = resource.file_name.as_deref().unwrap_or("attachment");
                    for sha in [Some(&resource.sha256), resource.alternate_sha256.as_ref()]
                        .into_iter()
                        .flatten()
                    {
                        if known.contains(sha) {
                            continue;
                        }
                        if let Some(reason) = self.unreadable.get(sha) {
                            unreadable.get_or_insert_with(|| reason.clone());
                            continue;
                        }
                        needs.push((sha.clone(), name.to_owned()));
                        if queued.contains(sha) {
                            continue;
                        }
                        match std::fs::metadata(library.blob_path(sha)?) {
                            Ok(file) => needed.push((sha.clone(), file.len(), name.to_owned())),
                            Err(error) => {
                                unreadable.get_or_insert_with(|| why_unreadable(name, &error));
                            }
                        }
                    }
                }
                match unreadable {
                    None => {
                        for blob in needed {
                            queued.insert(blob.0.clone());
                            missing.push(blob);
                        }
                        candidates.push(Candidate { note, needs });
                    }
                    Some(reason) => held_back(report, &note, &reason),
                }
            }

            for_each_parallel(
                missing,
                WORKERS,
                &cancel,
                |(sha, size, _)| {
                    match remote.upload_file(&layout.blob(sha), &library.blob_path(sha)?, *size) {
                        Ok(()) => Ok(None),
                        // The file could not be read. Nothing is wrong with
                        // the remote or the way to it, and the rest can go.
                        Err(BeverError::Io(error)) => Ok(Some(error)),
                        Err(error) => Err(error),
                    }
                },
                |(sha, _, name), unreadable| {
                    if let Some(error) = unreadable {
                        self.unreadable.insert(sha, why_unreadable(&name, &error));
                        return Ok(());
                    }
                    known.insert(sha);
                    uploaded_blobs += 1;
                    report.blobs_uploaded += 1;
                    progress.seen(report);
                    progress.emit(
                        "attachments",
                        format!("Uploading attachments ({uploaded_blobs}): {name}"),
                        0,
                        0,
                    );
                    Ok(())
                },
            )?;
            let mut uploadable = Vec::with_capacity(candidates.len());
            for candidate in candidates {
                let unreadable = candidate
                    .needs
                    .iter()
                    .find_map(|(sha, _)| self.unreadable.get(sha));
                match unreadable {
                    None => uploadable.push(candidate.note),
                    Some(reason) => held_back(report, &candidate.note, reason),
                }
            }

            let prepared = uploadable
                .into_iter()
                .map(|mut note| {
                    let loaded_revision = note.revision;
                    let seen = self
                        .states
                        .get(&note.id)
                        .map_or(0, |state| state.remote_revision);
                    // Above what the remote has. A note that was changed
                    // here is that already, and keeps its revision: sent to
                    // another storage too, it is there what it is here.
                    note.revision = loaded_revision.max(seen + 1);
                    (note, loaded_revision)
                })
                .collect::<Vec<_>>();
            // Read per batch, so a notebook made during a long run is known.
            let snapshot = library.snapshot()?;
            let mut files = Vec::with_capacity(prepared.len());
            for (note, loaded_revision) in prepared {
                let notebook = snapshot
                    .notebooks
                    .iter()
                    .find(|notebook| notebook.id == note.notebook_id);
                let stack = notebook
                    .and_then(|notebook| notebook.stack_id.as_ref())
                    .and_then(|id| snapshot.stacks.iter().find(|stack| stack.id == *id));
                let envelope = Envelope {
                    id: note.id.clone(),
                    revision: note.revision,
                    updated_at: note.updated_at,
                    device_id: device_id.clone(),
                    deleted: false,
                    payload: Some(note),
                    notebook: notebook.cloned(),
                    stack: stack.cloned(),
                };
                let bytes = serde_json::to_vec(&envelope)?;
                let note = envelope.payload.expect("set just above");
                let name = note_file(&note.id);
                files.push(((note, loaded_revision), name, bytes));
            }
            // The notes of a batch travel together, in one request unless
            // they are very long.
            let items = layout.items();
            for_each_parallel(
                requests(files, remote.files_per_upload()),
                WORKERS,
                &cancel,
                |upload| remote.upload_all(&items, &upload.files),
                |upload, stored| {
                    for ((note, loaded_revision), file) in upload.notes.into_iter().zip(stored) {
                        // A note edited while it was being uploaded stays pending.
                        let current =
                            mark_note_synced(library, &note.id, loaded_revision, note.revision)?;
                        let (mark, local_revision) = if current {
                            (content_hash(&note)?, note.revision)
                        } else {
                            (NEEDS_PUSH.to_owned(), NOT_AS_HERE)
                        };
                        self.record(Record {
                            id: &note.id,
                            revision: note.revision,
                            mark: &mark,
                            version: &file.version,
                            local_revision,
                        })?;
                        report.pushed += 1;
                        progress.seen(report);
                        uploaded_notes += 1;
                        progress.emit(
                            "pushing",
                            format!(
                                "Uploading notes ({uploaded_notes} of {total}): {}",
                                note.title
                            ),
                            uploaded_notes,
                            total,
                        );
                    }
                    Ok(())
                },
            )?;
            progress.seen(report);
        }
        progress.check()?;
        self.push_deletions(report, progress)
    }

    fn push_deletions(
        &mut self,
        report: &mut SyncReport,
        progress: &mut Progress<'_>,
    ) -> Result<()> {
        let (library, remote, layout) = (self.library, self.remote, self.layout);
        let device_id = library.device_id().to_owned();
        let tombstones = local_note_tombstones(library)?;
        if tombstones.is_empty() {
            return Ok(());
        }
        let listed = self
            .files
            .iter()
            .filter_map(|file| note_id_from_filename(&file.name))
            .map(str::to_owned)
            .collect::<HashSet<_>>();
        let mut files = Vec::new();
        for (id, deleted_at) in tombstones {
            let state = self.states.get(&id);
            let known_remotely = state.is_some() || listed.contains(id.as_str());
            if self.knows_deletion(&id) {
                // The remote knows the note is gone. Another storage may
                // not, and the deletion waits for it.
                settle_note_tombstone(library, &id)?;
                continue;
            }
            if !known_remotely {
                // Nothing to tell the remote: it never had the note. That
                // it need not be told is remembered where another storage
                // has yet to be.
                if self.others {
                    self.record(Record {
                        id: &id,
                        revision: 0,
                        mark: DELETED,
                        version: "",
                        local_revision: NOT_AS_HERE,
                    })?;
                    settle_note_tombstone(library, &id)?;
                } else {
                    clear_note_tombstone(library, &id)?;
                }
                continue;
            }
            let revision = state.map_or(0, |state| state.remote_revision) + 1;
            let envelope = Envelope {
                id: id.clone(),
                revision,
                updated_at: deleted_at,
                device_id: device_id.clone(),
                deleted: true,
                payload: None,
                notebook: None,
                stack: None,
            };
            let name = note_file(&id);
            files.push(((id, revision), name, serde_json::to_vec(&envelope)?));
        }
        if files.is_empty() {
            return Ok(());
        }
        progress.emit("pushing", "Uploading deletions", 0, 0);
        let items = layout.items();
        for_each_parallel(
            requests(files, remote.files_per_upload()),
            WORKERS,
            &progress.cancel(),
            |upload| remote.upload_all(&items, &upload.files),
            |upload, stored| {
                for ((id, revision), file) in upload.notes.into_iter().zip(stored) {
                    self.record(Record {
                        id: &id,
                        revision,
                        mark: DELETED,
                        version: &file.version,
                        local_revision: NOT_AS_HERE,
                    })?;
                    settle_note_tombstone(library, &id)?;
                    report.pushed += 1;
                }
                Ok(())
            },
        )
    }

    /// Whether the remote knows that a note was deleted.
    fn knows_deletion(&self, id: &str) -> bool {
        self.states
            .get(id)
            .is_some_and(|state| state.synced_hash == DELETED)
    }

    /// Notes that the remote has a note as it is here, without anything
    /// having been sent.
    fn settle(&self, note: &Note) -> Result<()> {
        let connection = self.library.connection.lock();
        connection.execute(
            "UPDATE sync_state SET local_revision = ?3 WHERE destination = ?1 AND kind = 'note' AND id = ?2",
            params![self.layout.destination, note.id, note.revision],
        )?;
        Ok(())
    }

    /// Whether a note is, in everything but its revision, what this library
    /// last sent or received of it. The marks that are not a note's hash
    /// (see [`NEEDS_PUSH`], [`DELETED`]) equal no hash.
    fn is_as_synced(&self, note: &Note) -> Result<bool> {
        match self.states.get(&note.id) {
            Some(state) if state.synced_hash.len() == 64 => {
                Ok(state.synced_hash == content_hash(note)?)
            }
            _ => Ok(false),
        }
    }

    fn is_unchanged(&self, id: &str, file: &RemoteFile) -> bool {
        !file.version.is_empty()
            && self
                .states
                .get(id)
                .is_some_and(|state| state.remote_version == file.version)
    }

    /// Records what the remote holds of a note and how this library stands
    /// to it.
    fn record(&mut self, record: Record<'_>) -> Result<()> {
        let version = if record.version.is_empty() {
            UNKNOWN
        } else {
            record.version
        };
        let connection = self.library.connection.lock();
        connection.execute(
            "INSERT INTO sync_state(destination, kind, id, remote_revision, synced_hash, synced_at, remote_version, local_revision) VALUES (?1, 'note', ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(destination, kind, id) DO UPDATE SET remote_revision = excluded.remote_revision, synced_hash = excluded.synced_hash, synced_at = excluded.synced_at, remote_version = excluded.remote_version, local_revision = excluded.local_revision",
            params![
                self.layout.destination,
                record.id,
                record.revision,
                record.mark,
                Utc::now().timestamp_millis(),
                version,
                record.local_revision,
            ],
        )?;
        self.states.insert(
            record.id.to_owned(),
            SyncState {
                remote_revision: record.revision,
                synced_hash: record.mark.to_owned(),
                remote_version: version.to_owned(),
            },
        );
        Ok(())
    }

    /// Records the version of an envelope that told this library nothing new.
    fn remember_version(&mut self, id: &str, version: &str) -> Result<()> {
        let Some(state) = self.states.get_mut(id) else {
            return Ok(());
        };
        let version = if version.is_empty() { UNKNOWN } else { version };
        let connection = self.library.connection.lock();
        connection.execute(
            "UPDATE sync_state SET remote_version = ?3 WHERE destination = ?1 AND kind = 'note' AND id = ?2",
            params![self.layout.destination, id, version],
        )?;
        state.remote_version = version.to_owned();
        Ok(())
    }
}

fn note_id_from_filename(filename: &str) -> Option<&str> {
    filename
        .strip_prefix("note-")?
        .strip_suffix(".json")
        .filter(|id| !id.is_empty())
}

/// Identity of a note's content. The revision is bookkeeping, not content.
fn content_hash(note: &Note) -> Result<String> {
    let mut note = note.clone();
    note.revision = 0;
    // The order tags and attributes are written in is not content.
    note.tags.sort();
    note.attributes = sorted_json(&note.attributes);
    for resource in &mut note.resources {
        resource.attributes = sorted_json(&resource.attributes);
    }
    Ok(format!("{:x}", Sha256::digest(serde_json::to_vec(&note)?)))
}

/// Marks a note as needing upload, to every storage, without treating it
/// as edited by the user.
pub(crate) fn mark_needs_push(connection: &rusqlite::Connection, note_id: &str) -> Result<()> {
    connection.execute(
        "UPDATE sync_state SET synced_hash = ?2 WHERE kind = 'note' AND id = ?1",
        params![note_id, NEEDS_PUSH],
    )?;
    Ok(())
}

/// Whether a note was changed here since a storage had it as it was here.
/// A note the storage was never told of counts as changed: it is not known
/// to be the note the storage has under its name.
fn changed_here(
    connection: &rusqlite::Connection,
    destination: &str,
    note_id: &str,
) -> Result<Option<bool>> {
    Ok(connection
        .query_row(
            "SELECT s.local_revision IS NOT n.revision FROM notes n
             LEFT JOIN sync_state s ON s.destination = ?1 AND s.kind = 'note' AND s.id = n.id
             WHERE n.id = ?2",
            params![destination, note_id],
            |row| row.get(0),
        )
        .optional()?)
}

struct Applied {
    conflict: bool,
    needs_push: bool,
    /// The note was here already as the remote has it, and stays where it
    /// is filed.
    as_here: bool,
}

/// Replaces the local copy of a note with the remote one, in one transaction.
///
/// When the local copy was edited since the last run and differs, it is kept
/// as a separate "conflict copy" note first. The decision is made inside the
/// transaction, so an edit saved while attachments were downloading is seen.
///
/// The other storages of the library have the note as it was here, if at
/// all, and are given it as it is now by their next runs.
fn apply_remote_note(
    library: &Library,
    destination: &str,
    remote: &Note,
    placement: &Placement,
) -> Result<Applied> {
    let mut connection = library.connection.lock();
    let transaction = connection.transaction()?;
    let local = match note_with(&transaction, &remote.id) {
        Ok(note) => Some(note),
        Err(BeverError::NotFound(_)) => None,
        Err(error) => return Err(error),
    };
    let mut conflict = false;
    // The very note that is here, to its revision: received from another
    // storage, or sent to this one by this device without that having been
    // recorded. Nothing changes here then.
    let mut as_here = false;
    if let Some(local) = &local {
        let edited = changed_here(&transaction, destination, &remote.id)?.unwrap_or(true);
        let same = content_hash(local)? == content_hash(remote)?;
        as_here = same && local.revision == remote.revision;
        if edited && !same {
            let mut copy = local.clone();
            copy.id = Uuid::new_v4().to_string();
            let title = if local.title.is_empty() {
                "Untitled"
            } else {
                &local.title
            };
            copy.title = format!("{title} (conflict copy)");
            copy.revision = 1;
            copy.evernote_guid = None;
            for resource in &mut copy.resources {
                resource.id = Uuid::new_v4().to_string();
                resource.note_id = copy.id.clone();
            }
            insert_note(&transaction, &copy)?;
            mark_ocr_pending(&transaction, &copy.id)?;
            conflict = true;
        }
    }

    // Replacing the row would otherwise lose what only this device knows:
    // text it recognised in images, and which import the note came from.
    let recognised = transaction
        .prepare("SELECT sha256, recognition_text, ocr_state, recognition_xml FROM resources WHERE note_id = ?1 AND ocr_state IN (2, 3)")?
        .query_map([&remote.id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    let imports = transaction
        .prepare("SELECT import_key, imported_at FROM import_sources WHERE note_id = ?1")?
        .query_map([&remote.id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;

    let mut note = remote.clone();
    let mut needs_push = false;
    let mut refiled = false;
    let notebook_exists = transaction
        .prepare("SELECT 1 FROM notebooks WHERE id = ?1")?
        .exists([&note.notebook_id])?;
    if !notebook_exists {
        let described = placement
            .notebook
            .as_ref()
            .filter(|notebook| notebook.id == note.notebook_id);
        let deleted = metadata::deleted_at(&transaction, "notebook", &note.notebook_id)?.is_some();
        match described {
            // Not deleted, only not heard of yet: the device that wrote the
            // note has not uploaded its notebook list. Filing the note
            // elsewhere, and uploading that, would undo its notebook for
            // every device.
            Some(notebook) if !deleted => {
                metadata::adopt_notebook(&transaction, notebook, placement.stack.as_ref())?;
            }
            // Its notebook was deleted; the corrected placement is uploaded.
            _ => {
                note.notebook_id = default_notebook(&transaction, None)?;
                needs_push = true;
                refiled = true;
            }
        }
    }
    unindex_note(&transaction, &note.id)?;
    transaction.execute("DELETE FROM notes WHERE id = ?1", [&note.id])?;
    insert_note(&transaction, &note)?;
    for (import_key, imported_at) in imports {
        transaction.execute(
            "INSERT OR IGNORE INTO import_sources(import_key, note_id, imported_at) VALUES (?1, ?2, ?3)",
            params![import_key, note.id, imported_at],
        )?;
    }
    let mut restored_text = false;
    for (sha256, text, state, xml) in recognised {
        let restored = transaction.execute(
            "UPDATE resources SET recognition_text = ?3, ocr_state = ?4, recognition_xml = ?5
             WHERE note_id = ?1 AND sha256 = ?2 AND recognition_text IS NULL AND recognition_xml IS NULL",
            params![note.id, sha256, text, state, xml],
        )?;
        restored_text |= restored > 0 && text.is_some();
    }
    if restored_text {
        reindex_note(&transaction, &note.id)?;
        needs_push = true;
    }
    mark_ocr_pending(&transaction, &note.id)?;
    if !as_here || refiled {
        transaction.execute(
            "UPDATE sync_state SET local_revision = ?3 WHERE kind = 'note' AND id = ?1 AND destination != ?2",
            params![note.id, destination, NOT_AS_HERE],
        )?;
    }
    transaction.commit()?;
    Ok(Applied {
        conflict,
        needs_push,
        as_here: as_here && !refiled,
    })
}

/// What became of a note here that the remote says was deleted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Deletion {
    Removed,
    /// It was not here: never, or no longer, as when another storage of the
    /// library told of the deletion first.
    NotHere,
    /// It was edited here since the last run, and is left alone.
    Outlived,
}

/// Removes a note the remote deleted, unless it was edited here since the
/// last run. `others` says that the library is kept in other storages too:
/// they have the note still, and the deletion is left to be told them, or
/// their next runs would bring the note back.
fn apply_remote_deletion(
    library: &Library,
    destination: &str,
    id: &str,
    others: bool,
) -> Result<Deletion> {
    let edited = changed_here(&library.connection.lock(), destination, id)?;
    match edited {
        Some(true) => Ok(Deletion::Outlived),
        Some(false) => {
            library.purge_notes(std::slice::from_ref(&id.to_owned()), others)?;
            Ok(Deletion::Removed)
        }
        None => Ok(Deletion::NotHere),
    }
}

/// Notes to upload: ones changed since the remote had them as they were
/// here, ones the remote has never seen, and ones marked by
/// [`mark_needs_push`]. Decided from what is recorded alone, so a run with
/// nothing to do never loads a note.
fn pending_note_ids(library: &Library, destination: &str) -> Result<Vec<String>> {
    let connection = library.connection.lock();
    let ids = connection
        .prepare(
            "SELECT n.id FROM notes n
             LEFT JOIN sync_state s ON s.destination = ?1 AND s.kind = 'note' AND s.id = n.id
             WHERE s.id IS NULL OR s.synced_hash = ?2 OR s.local_revision != n.revision
             ORDER BY n.title COLLATE NOCASE, n.id",
        )?
        .query_map(params![destination, NEEDS_PUSH], |row| {
            row.get::<_, String>(0)
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(ids)
}

/// Gives a note the revision it was uploaded with. Returns false when the
/// note changed after it was read for uploading; it then is not what the
/// remote has, and goes with the next run.
fn mark_note_synced(
    library: &Library,
    id: &str,
    loaded_revision: i64,
    uploaded_revision: i64,
) -> Result<bool> {
    let connection = library.connection.lock();
    let unchanged = connection.execute(
        "UPDATE notes SET revision = ?3 WHERE id = ?1 AND revision = ?2",
        params![id, loaded_revision, uploaded_revision],
    )? > 0;
    Ok(unchanged)
}

fn local_note_tombstones(library: &Library) -> Result<Vec<(String, i64)>> {
    let connection = library.connection.lock();
    let rows = connection
        .prepare("SELECT id, deleted_at FROM sync_tombstones WHERE kind = 'note' ORDER BY id")?
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Lets go of a note's deletion once every storage knows of it.
fn settle_note_tombstone(library: &Library, id: &str) -> Result<()> {
    destination::settle_tombstone(&library.connection.lock(), id)
}

fn clear_note_tombstone(library: &Library, id: &str) -> Result<()> {
    let connection = library.connection.lock();
    connection.execute(
        "DELETE FROM sync_tombstones WHERE kind = 'note' AND id = ?1",
        [id],
    )?;
    Ok(())
}

fn sync_states(library: &Library, destination: &str) -> Result<HashMap<String, SyncState>> {
    let connection = library.connection.lock();
    let rows = connection
        .prepare(
            "SELECT id, remote_revision, synced_hash, remote_version FROM sync_state WHERE destination = ?1 AND kind = 'note'",
        )?
        .query_map([destination], |row| {
            Ok((
                row.get::<_, String>(0)?,
                SyncState {
                    remote_revision: row.get::<_, i64>(1)?,
                    synced_hash: row.get::<_, String>(2)?,
                    remote_version: row.get::<_, String>(3)?,
                },
            ))
        })?
        .collect::<std::result::Result<HashMap<_, _>, _>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_keeps_an_attachment_from_being_read_is_said_in_words() {
        let missing = why_unreadable("a.pdf", &io::Error::from(io::ErrorKind::NotFound));
        assert!(missing.contains("“a.pdf” is missing"), "{missing}");
        let odd = why_unreadable("a.pdf", &io::Error::other("the disk fell out"));
        assert!(
            odd.contains("could not be read (the disk fell out)"),
            "{odd}"
        );
        // What Windows answers when its antivirus withholds a file.
        #[cfg(windows)]
        {
            let blocked = why_unreadable("game.apk", &io::Error::from_raw_os_error(225));
            assert!(blocked.contains("antivirus"), "{blocked}");
            assert!(blocked.contains("“game.apk”"), "{blocked}");
            let held = why_unreadable("a.pdf", &io::Error::from_raw_os_error(32));
            assert!(held.contains("held by another program"), "{held}");
        }
    }

    #[test]
    fn remote_note_ids_accept_only_note_envelopes() {
        assert_eq!(note_id_from_filename("note-abc.json"), Some("abc"));
        assert_eq!(note_id_from_filename("index.json"), None);
        assert_eq!(note_id_from_filename("note-.json"), None);
    }
}
