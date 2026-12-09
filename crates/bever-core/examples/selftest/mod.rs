//! What the self-tests of the storage services have in common: a run of
//! the engine against a real storage, in a folder that the test makes and
//! removes. It is the same for every service, as the engine is.
//!
//! Nothing of a sign-in, of an address or of a note's content is printed.
use std::time::Instant;

use bever_core::{
    models::{Note, SaveNote, SyncReport},
    sync::{
        destination::FIRST,
        folder::{choose, look, Choice},
        sync_with_remote, RemoteStore, SyncOptions,
    },
    BeverError, Library, Result,
};
use serde_json::json;

/// The folders of the tests are named so, at the top of a storage.
pub const ROOT_PREFIX: &str = "/Bever-selftest-";
/// A second storage of a library, for the part that keeps one in two.
const SECOND: &str = "second";

/// A storage as a test needs it: one that a folder can be removed from,
/// which synchronization itself never does.
pub trait Storage: RemoteStore {
    /// Removes a folder and everything in it, and returns when it is gone.
    fn remove_folder(&self, path: &str) -> Result<()>;
}

struct Device {
    _directory: tempfile::TempDir,
    library: Library,
}

impl Device {
    fn new() -> Result<Self> {
        let directory = tempfile::tempdir()?;
        let library = Library::open(directory.path().join("library"))?;
        Ok(Self {
            _directory: directory,
            library,
        })
    }

    /// Synchronizes with one of the library's storages, in the folder that
    /// was chosen for it.
    fn sync(&self, client: &dyn Storage, destination: &str, label: &str) -> Result<SyncReport> {
        let folder = self
            .library
            .sync_folder(destination)?
            .expect("a folder was chosen");
        let options = SyncOptions {
            destination: destination.to_owned(),
            remote_root: folder,
            ..SyncOptions::default()
        };
        let before = client.metrics().remote_requests;
        let started = Instant::now();
        let mut report = sync_with_remote(&self.library, client, &options, |_| {})?;
        // The client is one for the whole test; a run is told by what it added.
        report.remote_requests = client.metrics().remote_requests - before;
        println!(
            "  {label}: {:.1?}: {} up, {} down, {} attachments up, {} attachments down, {} requests, {} warnings",
            started.elapsed(),
            report.pushed,
            report.pulled,
            report.blobs_uploaded,
            report.blobs_downloaded,
            report.remote_requests,
            report.warnings.len(),
        );
        Ok(report)
    }

    fn add(&self, title: &str, html: &str, tags: &[&str]) -> Result<String> {
        let note = self.library.create_note(None)?;
        self.edit(&note.id, title, html, tags)?;
        Ok(note.id)
    }

    fn edit(&self, id: &str, title: &str, html: &str, tags: &[&str]) -> Result<()> {
        let note = self.library.get_note(id)?;
        self.library.save_note(&SaveNote {
            id: id.to_owned(),
            notebook_id: note.notebook_id,
            title: title.to_owned(),
            content_html: html.to_owned(),
            attributes: json!({}),
            tags: tags.iter().map(|tag| (*tag).to_owned()).collect(),
            base_revision: None,
        })?;
        Ok(())
    }

    fn titles(&self) -> Result<Vec<String>> {
        let mut titles = self
            .library
            .all_notes()?
            .into_iter()
            .map(|note| note.title)
            .collect::<Vec<_>>();
        titles.sort();
        Ok(titles)
    }
}

/// Deterministic bytes that do not compress, to exercise real transfer sizes.
fn noise(length: usize, mut seed: u64) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(length);
    while bytes.len() < length {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        bytes.extend_from_slice(&seed.to_le_bytes());
    }
    bytes.truncate(length);
    bytes
}

fn essence(note: &Note) -> String {
    let attachments = note
        .resources
        .iter()
        .map(|attachment| format!("{}:{}", attachment.sha256, attachment.size))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "{}|{}|{}|{:?}|{attachments}",
        note.title, note.content_html, note.updated_at, note.tags
    )
}

fn check(condition: bool, what: &str, failures: &mut Vec<String>) {
    if condition {
        println!("  ok: {what}");
    } else {
        println!("  FAILED: {what}");
        failures.push(what.to_owned());
    }
}

fn same_library(left: &Device, right: &Device) -> Result<bool> {
    let of = |device: &Device| -> Result<Vec<String>> {
        let mut notes = device
            .library
            .all_notes()?
            .iter()
            .map(essence)
            .collect::<Vec<_>>();
        notes.sort();
        Ok(notes)
    };
    Ok(of(left)? == of(right)?)
}

/// The size of the attachment that is too large to go with its name in
/// one request, where a service makes that difference.
const LARGE: usize = 6 * 1024 * 1024;

fn run(client: &dyn Storage, root: &str, failures: &mut Vec<String>) -> Result<()> {
    // A folder whose name has what an address writes otherwise: a space, a
    // sign, an apostrophe, and letters beyond the first hundred and
    // twenty-eight.
    let name = "Notes & Töne, it's";
    let folder = format!("{root}/{name}");
    println!("A library in a folder of its own");
    let first = Device::new()?;
    let second = Device::new()?;
    let mut ids = Vec::new();
    for index in 0..12 {
        ids.push(first.add(
            &format!("Selftest note {index:02}"),
            &format!("<p>Body of note {index}</p>"),
            if index % 3 == 0 {
                &["selftest", "third"]
            } else {
                &["selftest"]
            },
        )?);
    }
    first
        .library
        .add_resource(&ids[0], &mut &noise(LARGE, 7)[..], "large.bin", None)?;
    first.library.add_resource(
        &ids[1],
        &mut &noise(40_000, 11)[..],
        "small one & two.bin",
        None,
    )?;
    choose(&first.library, client, FIRST, &folder, Choice::New)?;
    let taken = choose(&second.library, client, FIRST, &folder, Choice::New);
    check(
        taken.is_err_and(|error| error.to_string().contains("already holds a library")),
        "a folder that is taken is not given to a second library",
        failures,
    );
    let shown = look(&second.library, client, FIRST, root)?;
    check(
        shown.folders == [name] && !shown.holds_library,
        "the folder is listed under its name, as it was given",
        failures,
    );
    let sent = first.sync(client, FIRST, "first upload")?;
    check(
        (sent.pushed, sent.blobs_uploaded) == (12, 2) && sent.warnings.is_empty(),
        "twelve notes and two attachments go up",
        failures,
    );
    choose(&second.library, client, FIRST, &folder, Choice::Existing)?;
    let received = second.sync(client, FIRST, "second device")?;
    check(
        (
            received.pulled,
            received.blobs_downloaded,
            received.conflicts,
        ) == (12, 2, 0),
        "a second device receives them, attachments and all",
        failures,
    );
    check(
        same_library(&first, &second)?,
        "both devices have the same notes",
        failures,
    );
    let fetched = second.library.get_note(&ids[0])?;
    check(
        second.library.read_blob(&fetched.resources[0].sha256)? == noise(LARGE, 7),
        "the large attachment arrived as it was sent",
        failures,
    );

    println!("Runs with nothing to do");
    // Each device has its part in the notebook list, and learns the other's.
    first.sync(client, FIRST, "settling, first")?;
    second.sync(client, FIRST, "settling, second")?;
    first.sync(client, FIRST, "settling, first")?;
    let idle = (
        first.sync(client, FIRST, "idle, first")?,
        second.sync(client, FIRST, "idle, second")?,
    );
    check(
        (idle.0.remote_requests, idle.1.remote_requests) == (2, 2)
            && (idle.0.pushed, idle.0.pulled, idle.1.pushed, idle.1.pulled) == (0, 0, 0, 0),
        "a run with nothing to do makes the two listings and no more",
        failures,
    );

    println!("An edit and a deletion");
    second.edit(
        &ids[2],
        "Selftest note 02, edited",
        "<p>Edited there</p>",
        &["selftest"],
    )?;
    let up = second.sync(client, FIRST, "edit up")?;
    let down = first.sync(client, FIRST, "edit down")?;
    check(
        (up.pushed, down.pulled) == (1, 1)
            && first.library.get_note(&ids[2])?.content_html == "<p>Edited there</p>",
        "an edit reaches the other device",
        failures,
    );
    // What the service says of a file it was just sent decides whether the
    // sender reads it once more.
    let after = second.sync(client, FIRST, "after its own upload")?;
    println!(
        "  (the service {} what stands for a file it was sent: the sender made {} requests afterwards)",
        if after.remote_requests == 2 {
            "says"
        } else {
            "does not say"
        },
        after.remote_requests
    );
    first.library.delete_note_permanently(&ids[3])?;
    first.sync(client, FIRST, "deletion up")?;
    second.sync(client, FIRST, "deletion down")?;
    check(
        second.library.get_note(&ids[3]).is_err() && same_library(&first, &second)?,
        "a deletion reaches the other device",
        failures,
    );

    println!("One library in two storages");
    let other = format!("{root}/second copy");
    choose(&first.library, client, SECOND, &other, Choice::New)?;
    let filled = first.sync(client, SECOND, "second storage filled")?;
    check(
        (filled.pushed, filled.blobs_uploaded) == (11, 2),
        "the second storage is given the whole library",
        failures,
    );
    let added = first.add("Kept in two places", "<p>Twice</p>", &[])?;
    let to = (
        first.sync(client, FIRST, "new note, first storage")?,
        first.sync(client, SECOND, "new note, second storage")?,
    );
    check(
        (to.0.pushed, to.1.pushed) == (1, 1),
        "a new note goes to each once",
        failures,
    );
    let third = Device::new()?;
    choose(&third.library, client, FIRST, &other, Choice::Existing)?;
    let from = third.sync(client, FIRST, "a device that uses the second only")?;
    check(
        from.pulled == 12 && third.library.get_note(&added).is_ok(),
        "a device that uses only the second storage has the library",
        failures,
    );
    third.edit(
        &added,
        "Kept in two places",
        "<p>Changed at the second</p>",
        &[],
    )?;
    third.sync(client, FIRST, "edit at the second")?;
    first.sync(client, FIRST, "first storage, before")?;
    first.sync(client, SECOND, "second storage brings it")?;
    let passed = first.sync(client, FIRST, "first storage is given it")?;
    second.sync(client, FIRST, "the device that uses the first only")?;
    check(
        passed.pushed == 1
            && second.library.get_note(&added)?.content_html == "<p>Changed at the second</p>"
            && second.titles()? == first.titles()?,
        "what the second storage brings is given to the first, with no copy",
        failures,
    );

    println!("A folder that is gone");
    client.remove_folder(&other)?;
    let missed = first.sync(client, SECOND, "after its folder was removed");
    check(
        missed.is_err_and(|error| error.to_string().contains("is not there any more")),
        "a folder that was removed is missed in words",
        failures,
    );
    check(
        client.list(&other)?.is_none(),
        "and is not made again",
        failures,
    );
    let still = first.sync(client, FIRST, "the other storage, all the same")?;
    check(
        still.warnings.is_empty() && first.library.get_note(&added).is_ok(),
        "the other storage is synchronized all the same",
        failures,
    );
    Ok(())
}

/// Makes the folder of a test, runs the test in it, removes the folder
/// whatever became of the test, and says how it went.
pub fn run_in_a_folder_of_its_own(client: &dyn Storage) -> Result<()> {
    let root = format!(
        "{ROOT_PREFIX}{}",
        &uuid::Uuid::new_v4().simple().to_string()[..10]
    );
    client.ensure_folder(&root)?;
    println!("Working in {root}");

    let mut failures = Vec::new();
    let outcome = run(client, &root, &mut failures);
    let removed = client.remove_folder(&root);
    if let Err(error) = &removed {
        println!("  (asked to remove the folder, the service answered: {error})");
    }
    check(
        removed.is_ok() && client.list(&root).is_ok_and(|listing| listing.is_none()),
        "the folder of the test is removed",
        &mut failures,
    );
    let metrics = client.metrics();
    println!(
        "{} requests in all, {} made again, {} because the service asked for fewer; {:.1} MiB up, {:.1} MiB down",
        metrics.remote_requests,
        metrics.retries,
        metrics.throttled,
        metrics.bytes_uploaded as f64 / 1_048_576.0,
        metrics.bytes_downloaded as f64 / 1_048_576.0,
    );
    println!(
        "{} files that were sent, the service said it holds as they were sent",
        metrics.verified
    );
    outcome?;
    if failures.is_empty() {
        println!("PASS");
        Ok(())
    } else {
        Err(BeverError::Invalid(format!(
            "{} checks failed: {}",
            failures.len(),
            failures.join("; ")
        )))
    }
}
