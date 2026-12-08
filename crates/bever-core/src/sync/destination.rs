//! The storages a library is synchronized with.
//!
//! A library can be kept in several storages at once: each holds the whole
//! library, in the same form, and a device synchronizes with any of them, or
//! with several, one after another. Each is a destination here, with a name
//! of its own on this device.
//!
//! What a device knows of a storage is true of that storage alone: the folder
//! the library is kept in there, which library that folder said it holds,
//! what was last seen of each note and of the list of notebooks. So all of it
//! is kept by destination: in a row of `sync_destinations`, and in the rows
//! of `sync_state` that carry the destination's name.
//!
//! Which service a destination is, and how it is reached, is the
//! application's to know; here it is a word and some settings that are kept
//! for it. Secrets are not among them.
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;

use crate::{db::Library, error::Result};

/// The name of the storage a library had when it could have one only, and
/// the one a run goes to when it is told no other.
pub const FIRST: &str = "pcloud";

/// `sync_state.synced_hash` of a note whose deletion a storage knows of.
pub(crate) const DELETED: &str = "tombstone";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Destination {
    pub id: String,
    /// Which storage service it is, as the application names it.
    pub service: String,
    /// What it is called where storages are listed.
    pub label: String,
    /// What is needed to reach it and is no secret.
    pub config: Value,
    /// The folder the library is kept in there, once that is settled.
    pub folder: Option<String>,
    pub last_sync_at: Option<i64>,
}

/// What is kept of a destination besides what it is.
#[derive(Debug, Clone, Copy)]
pub(crate) enum Kept {
    Folder,
    /// Which library the folder said it holds; see `folder::Known`.
    Library,
    /// What was last seen of the list of notebooks; see `metadata::Seen`.
    MetadataSeen,
    LastSync,
}

impl Kept {
    fn column(self) -> &'static str {
        match self {
            Self::Folder => "folder",
            Self::Library => "library_json",
            Self::MetadataSeen => "metadata_seen",
            Self::LastSync => "last_sync_at",
        }
    }
}

const COLUMNS: &str = "id, service, label, config_json, folder, last_sync_at";

fn destination(row: &rusqlite::Row<'_>) -> rusqlite::Result<Destination> {
    let config: String = row.get(3)?;
    Ok(Destination {
        id: row.get(0)?,
        service: row.get(1)?,
        label: row.get(2)?,
        config: serde_json::from_str(&config).unwrap_or(Value::Null),
        folder: row
            .get::<_, Option<String>>(4)?
            .filter(|folder| !folder.is_empty()),
        last_sync_at: row.get(5)?,
    })
}

impl Library {
    /// The storages this library is synchronized with, in the order they
    /// were added.
    pub fn sync_destinations(&self) -> Result<Vec<Destination>> {
        let connection = self.connection.lock();
        let destinations = connection
            .prepare(&format!(
                "SELECT {COLUMNS} FROM sync_destinations ORDER BY position, id"
            ))?
            .query_map([], destination)?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(destinations)
    }

    pub fn sync_destination(&self, id: &str) -> Result<Option<Destination>> {
        let connection = self.connection.lock();
        Ok(connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM sync_destinations WHERE id = ?1"),
                [id],
                destination,
            )
            .optional()?)
    }

    /// Makes a storage one of this library's, or says anew what one that is
    /// there is. What is known of the storage stays.
    pub fn add_sync_destination(
        &self,
        id: &str,
        service: &str,
        label: &str,
        config: &Value,
    ) -> Result<()> {
        let connection = self.connection.lock();
        connection.execute(
            "INSERT INTO sync_destinations(id, service, label, config_json, position)
             VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position) + 1, 0) FROM sync_destinations))
             ON CONFLICT(id) DO UPDATE SET service = excluded.service, label = excluded.label,
                 config_json = excluded.config_json",
            params![id, service, label, serde_json::to_string(config)?],
        )?;
        Ok(())
    }

    /// Stops synchronizing with a storage: what this device knows of it is
    /// forgotten. Nothing is changed at the storage, and no note here.
    pub fn remove_sync_destination(&self, id: &str) -> Result<()> {
        let mut connection = self.connection.lock();
        let transaction = connection.transaction()?;
        transaction.execute("DELETE FROM sync_destinations WHERE id = ?1", [id])?;
        transaction.execute("DELETE FROM sync_state WHERE destination = ?1", [id])?;
        // A deletion that waited for this storage alone waits no longer.
        // With no storage left it waits on: a storage that is added again
        // is to hear of it.
        transaction.execute(
            &format!(
                "DELETE FROM sync_tombstones WHERE kind = 'note'
                 AND EXISTS(SELECT 1 FROM sync_destinations) AND {SETTLED}"
            ),
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    /// The folder this library is kept in at a storage, once that is
    /// settled.
    pub fn sync_folder(&self, destination: &str) -> Result<Option<String>> {
        let connection = self.connection.lock();
        Ok(kept(&connection, destination, Kept::Folder)?.filter(|folder| !folder.is_empty()))
    }
}

/// True of a row of `sync_tombstones` when every storage knows of the
/// deletion.
const SETTLED: &str = "NOT EXISTS(
    SELECT 1 FROM sync_destinations d WHERE NOT EXISTS(
        SELECT 1 FROM sync_state s
         WHERE s.destination = d.id AND s.kind = 'note' AND s.id = sync_tombstones.id
           AND s.synced_hash = 'tombstone'))";

/// Lets go of a note's deletion once every storage knows of it.
pub(crate) fn settle_tombstone(connection: &Connection, note_id: &str) -> Result<()> {
    connection.execute(
        &format!("DELETE FROM sync_tombstones WHERE kind = 'note' AND id = ?1 AND {SETTLED}"),
        [note_id],
    )?;
    Ok(())
}

/// Whether the library has a storage besides this one.
pub(crate) fn has_others(connection: &Connection, destination: &str) -> Result<bool> {
    Ok(connection
        .prepare_cached("SELECT 1 FROM sync_destinations WHERE id != ?1 LIMIT 1")?
        .exists([destination])?)
}

/// Makes a destination known that a run goes to, when it is not: a run
/// keeps what it learns under the destination's name.
pub(crate) fn ensure(connection: &Connection, destination: &str) -> Result<()> {
    connection.execute(
        "INSERT OR IGNORE INTO sync_destinations(id, position)
         VALUES (?1, (SELECT COALESCE(MAX(position) + 1, 0) FROM sync_destinations))",
        [destination],
    )?;
    Ok(())
}

pub(crate) fn kept(
    connection: &Connection,
    destination: &str,
    what: Kept,
) -> Result<Option<String>> {
    Ok(connection
        .query_row(
            &format!(
                "SELECT CAST({} AS TEXT) FROM sync_destinations WHERE id = ?1",
                what.column()
            ),
            [destination],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()?
        .flatten())
}

pub(crate) fn keep(
    connection: &Connection,
    destination: &str,
    what: Kept,
    value: Option<&str>,
) -> Result<()> {
    ensure(connection, destination)?;
    connection.execute(
        &format!(
            "UPDATE sync_destinations SET {} = ?2 WHERE id = ?1",
            what.column()
        ),
        params![destination, value],
    )?;
    Ok(())
}

/// Takes over what a library knew of its one storage, from when a library
/// had one: it becomes the destination [`FIRST`], kept in the folder every
/// library was kept in unless another was chosen.
///
/// What is taken over is removed where it was. A version of the application
/// from before this one, should the library be opened by it again, then
/// finds a library that has not been synchronized, asks for its folder, and
/// joins what is there, which loses nothing.
pub(crate) fn adopt_single(connection: &Connection) -> Result<()> {
    const WAS: [&str; 4] = [
        "sync_folder",
        "sync_library",
        "sync_metadata_seen",
        "last_sync_at",
    ];
    let transaction = connection.unchecked_transaction()?;
    let known: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sync_items)
             OR EXISTS(SELECT 1 FROM settings WHERE key IN (?1, ?2, ?3, ?4))",
        WAS,
        |row| row.get(0),
    )?;
    if !known {
        return Ok(());
    }
    let was = |key: &str| -> Result<Option<String>> {
        Ok(transaction
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
                row.get::<_, String>(0)
            })
            .optional()?
            .filter(|value| !value.is_empty()))
    };
    let folder = was(WAS[0])?.unwrap_or_else(|| super::DEFAULT_REMOTE_ROOT.to_owned());
    transaction.execute(
        "INSERT OR IGNORE INTO sync_destinations(id, service, label, folder, library_json, metadata_seen, last_sync_at, position)
         VALUES (?1, ?1, 'pCloud', ?2, ?3, ?4, ?5, (SELECT COALESCE(MIN(position) - 1, 0) FROM sync_destinations))",
        params![
            FIRST,
            folder,
            was(WAS[1])?,
            was(WAS[2])?,
            was(WAS[3])?.and_then(|at| at.parse::<i64>().ok()),
        ],
    )?;
    // A note that was marked as changed is one the storage has not got as
    // it is here.
    transaction.execute(
        "INSERT OR IGNORE INTO sync_state(destination, kind, id, remote_revision, synced_hash, synced_at, remote_version, local_revision)
         SELECT ?1, s.kind, s.id, s.remote_revision, s.synced_hash, s.synced_at, s.remote_version,
                CASE WHEN n.dirty = 0 THEN n.revision ELSE -1 END
           FROM sync_items s LEFT JOIN notes n ON s.kind = 'note' AND n.id = s.id",
        [FIRST],
    )?;
    transaction.execute("DELETE FROM sync_items", [])?;
    transaction.execute("DELETE FROM settings WHERE key IN (?1, ?2, ?3, ?4)", WAS)?;
    transaction.commit()?;
    Ok(())
}
