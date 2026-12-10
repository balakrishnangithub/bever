//! Which note leads to which.
//!
//! A link to another note is an address in the note's text and nothing
//! else; to draw all of them, every note would have to be read. So the
//! links are also kept in a table of their own, `note_links`, which holds
//! nothing that the notes do not and is made again from them when it is
//! missing.
//!
//! The table is not written wherever a note is. The database itself puts
//! down which notes changed in a way that may concern it (`note_links_due`,
//! by triggers that are plain SQL, so that they also work for a program
//! that knows nothing of them, as an earlier version), and those notes are
//! read again the next time the links are asked for. Opening the library
//! and writing a note cost nothing more for it, and asking costs the notes
//! that changed since the last time, not all of them.

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};

use crate::{
    db::Library,
    models::{LinkGraph, LinkedNote},
    Result,
};

/// What every link to a note of this library begins with.
const NOTE: &str = "bever://note/";

/// Stands in `note_links_due` for every note there is: the table is new,
/// and no note has been read for it yet. No note has this id.
const ALL: &str = "";

/// The tables, and what keeps `note_links_due` in step with the notes.
pub(crate) const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS note_links (
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    PRIMARY KEY (from_id, to_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS note_links_to ON note_links(to_id, from_id);
CREATE TABLE IF NOT EXISTS note_links_due (
    note_id TEXT PRIMARY KEY
) WITHOUT ROWID;
-- A note without a link in it has no row in `note_links` and needs none.
CREATE TRIGGER IF NOT EXISTS note_links_note_added
AFTER INSERT ON notes WHEN instr(new.content_html, 'bever://note/') > 0
BEGIN
    INSERT OR IGNORE INTO note_links_due(note_id) VALUES (new.id);
END;
CREATE TRIGGER IF NOT EXISTS note_links_note_changed
AFTER UPDATE OF content_html ON notes
WHEN old.content_html IS NOT new.content_html
 AND (instr(new.content_html, 'bever://note/') > 0 OR instr(old.content_html, 'bever://note/') > 0)
BEGIN
    INSERT OR IGNORE INTO note_links_due(note_id) VALUES (new.id);
END;
CREATE TRIGGER IF NOT EXISTS note_links_note_removed
AFTER DELETE ON notes
BEGIN
    DELETE FROM note_links WHERE from_id = old.id;
    DELETE FROM note_links_due WHERE note_id = old.id;
END;
"#;

/// Makes the tables. In a library that did not have them, every note is
/// due: which of them have links is found out when the links are first
/// asked for, not now, while the library is being opened.
pub(crate) fn prepare(connection: &Connection) -> Result<()> {
    let known = connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'note_links_due'",
            [],
            |_| Ok(()),
        )
        .optional()?
        .is_some();
    connection.execute_batch(SCHEMA)?;
    if !known {
        connection.execute(
            "INSERT OR IGNORE INTO note_links_due(note_id) VALUES (?1)",
            [ALL],
        )?;
    }
    Ok(())
}

/// The notes a page leads to, each once, in the order they come in it. A
/// note's address that is only written in the text is not a link.
pub(crate) fn linked_notes(html: &str) -> Vec<String> {
    static LINK: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i)\bhref\s*=\s*["']\s*bever://note/([^"'?#\s<>]+)"#).expect("valid regex")
    });
    let mut seen = HashSet::new();
    LINK.captures_iter(html)
        .map(|found| html_escape::decode_html_entities(&found[1]).into_owned())
        .filter(|id| seen.insert(id.clone()))
        .collect()
}

/// Brings `note_links` in step with the notes: reads the notes that are
/// due, and no others.
pub(crate) fn refresh(connection: &mut Connection) -> Result<()> {
    let transaction = connection.transaction()?;
    let all = transaction.execute("DELETE FROM note_links_due WHERE note_id = ?1", [ALL])? > 0;
    if all {
        transaction.execute("DELETE FROM note_links", [])?;
        transaction.execute(
            "INSERT OR IGNORE INTO note_links_due(note_id)
             SELECT id FROM notes WHERE instr(content_html, ?1) > 0",
            [NOTE],
        )?;
    }
    let due = transaction
        .prepare("SELECT note_id FROM note_links_due")?
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    if !due.is_empty() {
        let mut page = transaction.prepare("SELECT content_html FROM notes WHERE id = ?1")?;
        let mut clear = transaction.prepare("DELETE FROM note_links WHERE from_id = ?1")?;
        let mut add = transaction
            .prepare("INSERT OR IGNORE INTO note_links(from_id, to_id) VALUES (?1, ?2)")?;
        for id in &due {
            clear.execute([id])?;
            let html: Option<String> = page.query_row([id], |row| row.get(0)).optional()?;
            for target in linked_notes(&html.unwrap_or_default()) {
                add.execute(params![id, target])?;
            }
        }
    }
    transaction.execute("DELETE FROM note_links_due", [])?;
    transaction.commit()?;
    Ok(())
}

impl Library {
    /// The notes that are joined by links, and the links: every note that
    /// leads to another or is led to, the trash and links to notes that are
    /// gone left out, and a note's links to itself.
    pub fn link_graph(&self) -> Result<LinkGraph> {
        let mut connection = self.connection.lock();
        refresh(&mut connection)?;
        // The notes in the trash, by the index of them: asking each linked
        // note whether it is there would read past its whole text.
        let trashed = connection
            .prepare("SELECT id FROM notes INDEXED BY notes_deleted WHERE deleted_at > ?1")?
            .query_map([i64::MIN], |row| row.get::<_, String>(0))?
            .collect::<std::result::Result<HashSet<_>, _>>()?;
        let pairs = connection
            .prepare("SELECT from_id, to_id FROM note_links WHERE from_id <> to_id")?
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;

        // What each linked note is called and where it is kept, asked in one
        // go: each is found by its identifier, and the title and the
        // notebook are at the beginning of its row, before its text. A note
        // in the trash, or one that is gone, is not among them.
        let known = connection
            .prepare(
                "SELECT l.id, n.title, n.notebook_id
                   FROM (SELECT from_id AS id FROM note_links UNION SELECT to_id FROM note_links) l
                   JOIN notes n ON n.id = l.id",
            )?
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    (row.get::<_, String>(1)?, row.get::<_, String>(2)?),
                ))
            })?
            .filter(|row| !matches!(row, Ok((id, _)) if trashed.contains(id)))
            .collect::<std::result::Result<HashMap<_, _>, _>>()?;
        // A note is in the graph for a link whose other end is there too.
        let mut notes: Vec<LinkedNote> = Vec::new();
        let mut places: HashMap<&str, u32> = HashMap::new();
        let mut links = Vec::with_capacity(pairs.len() * 2);
        for (from, to) in &pairs {
            if !known.contains_key(from) || !known.contains_key(to) {
                continue;
            }
            for id in [from, to] {
                let next = notes.len() as u32;
                let at = *places.entry(id.as_str()).or_insert(next);
                if at == next {
                    let (title, notebook_id) = known[id].clone();
                    notes.push(LinkedNote {
                        id: id.clone(),
                        title,
                        notebook_id,
                    });
                }
                links.push(at);
            }
        }
        Ok(LinkGraph { notes, links })
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::models::SaveNote;

    fn library() -> (tempfile::TempDir, Library) {
        let directory = tempfile::tempdir().unwrap();
        let library =
            Library::open_at(directory.path().join("db"), directory.path().join("blobs")).unwrap();
        (directory, library)
    }

    fn write(library: &Library, id: &str, title: &str, html: &str) {
        let note = library.get_note(id).unwrap();
        library
            .save_note(&SaveNote {
                id: id.to_owned(),
                notebook_id: note.notebook_id,
                title: title.into(),
                content_html: html.into(),
                attributes: json!({}),
                tags: vec![],
                base_revision: None,
            })
            .unwrap();
    }

    fn add(library: &Library, title: &str) -> String {
        let note = library.create_note(None).unwrap();
        write(library, &note.id, title, "<p>Nothing yet</p>");
        note.id
    }

    fn to(ids: &[&str]) -> String {
        ids.iter()
            .map(|id| format!(r#"<p><a href="bever://note/{id}">there</a></p>"#))
            .collect()
    }

    /// The links by the titles of their notes, in order.
    fn drawn(library: &Library) -> Vec<String> {
        let graph = library.link_graph().unwrap();
        let mut links = graph
            .links
            .chunks(2)
            .map(|pair| {
                format!(
                    "{} > {}",
                    graph.notes[pair[0] as usize].title, graph.notes[pair[1] as usize].title
                )
            })
            .collect::<Vec<_>>();
        links.sort();
        links
    }

    fn due(library: &Library) -> i64 {
        library
            .connection
            .lock()
            .query_row("SELECT count(*) FROM note_links_due", [], |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn reads_links_and_not_addresses_that_are_only_written() {
        assert_eq!(
            linked_notes(
                r#"<a href="bever://note/one">1</a> <a rel="x" HREF = 'bever://note/two'>2</a>
                   <a href="bever://note/one">again</a> bever://note/three
                   <a href="https://example.com/?q=bever://note/four">web</a>
                   <a href="bever://note/five?x=1">5</a>"#
            ),
            ["one", "two", "five"]
        );
        assert!(linked_notes("<p>No links</p>").is_empty());
    }

    #[test]
    fn the_graph_is_the_notes_that_are_joined_and_follows_what_is_written() {
        let (_directory, library) = library();
        let a = add(&library, "A");
        let b = add(&library, "B");
        let c = add(&library, "C");
        let _alone = add(&library, "Alone");
        assert!(drawn(&library).is_empty());
        assert!(library.link_graph().unwrap().notes.is_empty());

        // A leads to B and C, and to itself, which is no link to draw.
        write(&library, &a, "A", &to(&[&b, &c, &a]));
        assert_eq!(due(&library), 1);
        assert_eq!(drawn(&library), ["A > B", "A > C"]);
        assert_eq!(due(&library), 0);
        let graph = library.link_graph().unwrap();
        assert_eq!(graph.notes.len(), 3);
        assert!(graph.notes.iter().all(|note| !note.notebook_id.is_empty()));

        // Both ways is two links; a link taken out is gone.
        write(&library, &b, "B", &to(&[&a]));
        write(&library, &a, "A", &to(&[&b]));
        assert_eq!(drawn(&library), ["A > B", "B > A"]);

        // A note that is renamed is drawn by its new title, with nothing read again.
        write(&library, &c, "C renamed", &to(&[&a]));
        assert_eq!(drawn(&library), ["A > B", "B > A", "C renamed > A"]);

        // Saving a note as it is leaves nothing to read.
        write(&library, &c, "C renamed", &to(&[&a]));
        assert_eq!(due(&library), 0);
    }

    #[test]
    fn the_trash_and_notes_that_are_gone_are_left_out() {
        let (_directory, library) = library();
        let a = add(&library, "A");
        let b = add(&library, "B");
        let c = add(&library, "C");
        write(&library, &a, "A", &to(&[&b, &c, "no-such-note"]));
        write(&library, &c, "C", &to(&[&b]));
        assert_eq!(drawn(&library), ["A > B", "A > C", "C > B"]);

        // In the trash, C is not drawn, nor what leads to it or from it.
        library
            .set_notes_trashed(std::slice::from_ref(&c), true)
            .unwrap();
        assert_eq!(drawn(&library), ["A > B"]);
        assert_eq!(library.link_graph().unwrap().notes.len(), 2);
        // Taken out of it, it is back, with its links.
        library
            .set_notes_trashed(std::slice::from_ref(&c), false)
            .unwrap();
        assert_eq!(drawn(&library), ["A > B", "A > C", "C > B"]);

        // Deleted for good, its own links go with it.
        library
            .set_notes_trashed(std::slice::from_ref(&c), true)
            .unwrap();
        library
            .delete_notes_permanently(std::slice::from_ref(&c))
            .unwrap();
        assert_eq!(drawn(&library), ["A > B"]);
        let left: i64 = library
            .connection
            .lock()
            .query_row(
                "SELECT count(*) FROM note_links WHERE from_id = ?1",
                [&c],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(left, 0);

        // A note that only led to notes that are gone is not in the graph.
        library
            .set_notes_trashed(std::slice::from_ref(&b), true)
            .unwrap();
        let graph = library.link_graph().unwrap();
        assert!(graph.notes.is_empty() && graph.links.is_empty());
    }

    #[test]
    fn a_library_that_had_no_table_of_links_gets_one_from_its_notes() {
        let directory = tempfile::tempdir().unwrap();
        let open = || {
            Library::open_at(directory.path().join("db"), directory.path().join("blobs")).unwrap()
        };
        let (a, b) = {
            let library = open();
            let a = add(&library, "A");
            let b = add(&library, "B");
            write(&library, &a, "A", &to(&[&b]));
            // As an earlier version left it: no tables, and nothing that
            // keeps them.
            library
                .connection
                .lock()
                .execute_batch(
                    "DROP TRIGGER note_links_note_added;
                     DROP TRIGGER note_links_note_changed;
                     DROP TRIGGER note_links_note_removed;
                     DROP TABLE note_links;
                     DROP TABLE note_links_due;",
                )
                .unwrap();
            write(&library, &b, "B", &to(&[&a]));
            (a, b)
        };
        let library = open();
        // Opening read no note: all of them are due, in one row.
        assert_eq!(due(&library), 1);
        assert_eq!(drawn(&library), ["A > B", "B > A"]);
        assert_eq!(due(&library), 0);
        // And from then on it follows.
        write(&library, &a, "A", "<p>No link any more</p>");
        assert_eq!(drawn(&library), ["B > A"]);
        drop(library);
        // Opened again, nothing is read again.
        let library = open();
        assert_eq!(due(&library), 0);
        assert_eq!(drawn(&library), ["B > A"]);
        let _ = b;
    }

    #[test]
    fn the_notes_in_the_trash_are_found_by_their_index() {
        let (_directory, library) = library();
        let plan: String = library
            .connection
            .lock()
            .query_row(
                "EXPLAIN QUERY PLAN SELECT id FROM notes INDEXED BY notes_deleted WHERE deleted_at > ?1",
                [i64::MIN],
                |row| row.get(3),
            )
            .unwrap();
        assert!(plan.contains("notes_deleted"), "{plan}");
    }
}
