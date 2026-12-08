//! WebDAV adapter: a storage that is a folder on a server, as Nextcloud,
//! ownCloud, Koofr, a Synology or QNAP device and many others offer one.
//!
//! Here is what is WebDAV's own: how a folder is listed (`PROPFIND`), made
//! (`MKCOL`), and how files are put there and fetched. How a request is
//! made, stopped, made again and counted is the same for any storage
//! service and is in `sync/transport.rs`.
//!
//! The address is that of a folder; the paths the engine works with are
//! below it. The user name and password travel in the `Authorization`
//! header of each request, never in an address, and no address reaches an
//! error message. They are sent over HTTPS only, except to a device on the
//! local network, which often has no certificate a program can check.
use std::{fs::File, io::Read, net::IpAddr, path::Path};

use percent_encoding::percent_decode_str;
use quick_xml::{events::Event, Reader};
use reqwest::{
    blocking::{Body, RequestBuilder},
    Method, Url,
};

use crate::{
    enex::resolve_reference,
    error::{BeverError, Result},
    sync::{
        transport::{Answer, LocalFailure, Transport},
        Cancel, Listing, RemoteFile, RemoteStore, TransferMetrics,
    },
};

/// What a listing asks of each thing in a folder.
const PROPERTIES: &str = r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getetag/></d:prop></d:propfind>"#;

#[derive(Clone, PartialEq, Eq)]
pub struct WebDavCredentials {
    /// The address of the folder that is the top of the storage.
    pub address: String,
    pub user: String,
    pub password: String,
}

pub struct WebDavClient {
    base: Url,
    user: String,
    password: String,
    transport: Transport,
}

/// The address of a storage as it is kept and used: of a folder, with
/// nothing in it but where the folder is.
pub fn address(given: &str) -> Result<String> {
    parsed(given).map(String::from)
}

fn parsed(given: &str) -> Result<Url> {
    let invalid = |why: &str| BeverError::Invalid(format!("the address {why}"));
    let mut url = Url::parse(given.trim())
        .map_err(|_| invalid("is not one: it begins with https:// and names a server"))?;
    let host = url
        .host_str()
        .ok_or_else(|| invalid("names no server"))?
        .to_owned();
    match url.scheme() {
        "https" => {}
        "http" if is_local(&host) => {}
        "http" => {
            return Err(invalid(
                "begins with http://, which would send the password unprotected. That is taken only for a device on the local network; use https:// for this one",
            ))
        }
        _ => return Err(invalid("must begin with https://")),
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(invalid(
            "has a user name in it; give the user name and the password in their own fields",
        ));
    }
    url.set_query(None);
    url.set_fragment(None);
    if !url.path().ends_with('/') {
        let path = format!("{}/", url.path());
        url.set_path(&path);
    }
    Ok(url)
}

/// Whether a server is on the local network, by its name or its number.
fn is_local(host: &str) -> bool {
    let host = host.trim_start_matches('[').trim_end_matches(']');
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(address)) => {
            address.is_loopback() || address.is_private() || address.is_link_local()
        }
        Ok(IpAddr::V6(address)) => {
            address.is_loopback()
                // Unique local (fc00::/7) and link-local (fe80::/10).
                || (address.segments()[0] & 0xfe00) == 0xfc00
                || (address.segments()[0] & 0xffc0) == 0xfe80
        }
        Err(_) => {
            let host = host.to_ascii_lowercase();
            host == "localhost"
                || !host.contains('.')
                || [".local", ".lan", ".home.arpa", ".internal"]
                    .iter()
                    .any(|ending| host.ends_with(ending))
        }
    }
}

impl WebDavClient {
    pub fn new(credentials: WebDavCredentials) -> Result<Self> {
        Ok(Self {
            base: parsed(&credentials.address)?,
            user: credentials.user,
            password: credentials.password,
            transport: Transport::new("the WebDAV server")?,
        })
    }

    /// Makes every request of this client end when `cancel` is set.
    #[must_use]
    pub fn stopped_by(mut self, cancel: Cancel) -> Self {
        self.transport.stopped_by(cancel);
        self
    }

    /// Whether the address is that of a WebDAV folder and the sign-in is
    /// taken there: asked once, when a storage is added, so that what is
    /// wrong is said then and in words.
    pub fn check(&self) -> Result<()> {
        match self.list("/")? {
            Some(_) => Ok(()),
            None => Err(BeverError::Remote(
                "there is no folder at that address. It is the address of a folder at the server, as the server's own instructions for WebDAV give it.".into(),
            )),
        }
    }

    /// Deletes a folder and everything in it, and returns when it is gone.
    /// Not used by synchronization, which deletes nothing at a storage; it
    /// exists so that tests can remove the folder they created.
    ///
    /// Servers differ in this more than in anything a run needs. One
    /// answers when the folder is gone; one that it has begun; pCloud's
    /// answers with what became of each thing in the folder (HTTP 207),
    /// shows the folder for some seconds more, and may have left part of
    /// it, which the next request removes. So the folder is asked for until
    /// it is not there, and the request is made again while it is.
    pub fn delete_folder_recursive(&self, path: &str) -> Result<()> {
        let url = self.url(path, true)?;
        let mut answered = 0;
        for _ in 0..6 {
            answered = self.ask(Method::DELETE, &url, |request| request)?.status;
            if !matches!(answered, 200 | 202 | 204 | 207 | 404) {
                return Err(self.refused(answered, "delete a folder"));
            }
            for _ in 0..10 {
                if self.list(path)?.is_none() {
                    return Ok(());
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
        }
        Err(BeverError::Remote(format!(
            "the WebDAV server answered HTTP {answered} to deleting a folder, and the folder is still there"
        )))
    }

    /// The address of something in the storage. That of a folder ends with
    /// a slash, which some servers insist on.
    fn url(&self, path: &str, folder: bool) -> Result<Url> {
        let mut url = self.base.clone();
        {
            let mut segments = url
                .path_segments_mut()
                .map_err(|()| BeverError::Invalid("the address cannot hold folders".into()))?;
            segments.pop_if_empty();
            segments.extend(path.split('/').filter(|part| !part.is_empty()));
            if folder {
                segments.push("");
            }
        }
        Ok(url)
    }

    fn request(&self, method: Method, url: &Url) -> RequestBuilder {
        self.transport
            .request(method, url.as_str())
            .basic_auth(&self.user, Some(&self.password))
    }

    /// Makes a small request, again when it does not complete.
    fn ask(
        &self,
        method: Method,
        url: &Url,
        with: impl Fn(RequestBuilder) -> RequestBuilder,
    ) -> Result<Answer> {
        self.transport.with_retry(|| {
            self.transport
                .exchange(with(self.request(method.clone(), url)))
        })
    }

    /// Why the server would not do something, in words.
    fn refused(&self, status: u16, what: &str) -> BeverError {
        BeverError::Remote(match status {
            401 => "the WebDAV server did not take the user name or the password. Where the account signs in in two steps, the server gives a password of its own for programs such as this one.".to_owned(),
            403 => format!("the WebDAV server does not allow this account to {what}"),
            507 => "the storage at the WebDAV server is full".to_owned(),
            status => format!("the WebDAV server would not {what} (HTTP {status})"),
        })
    }

    /// Stores a file and returns what stands for its content there, when
    /// the server says.
    fn put(
        &self,
        url: &Url,
        body: impl Fn(&LocalFailure) -> Result<Body>,
        size: u64,
    ) -> Result<String> {
        let answer = self.transport.with_retry(|| {
            let local = LocalFailure::default();
            let request = self
                .request(Method::PUT, url)
                .header("Content-Type", "application/octet-stream")
                .body(body(&local)?);
            self.transport.upload_exchange(request, size, &local)
        })?;
        match answer.status {
            200 | 201 | 204 => {
                self.transport.uploaded(size);
                // Nextcloud and ownCloud say it under a name of their own
                // where they keep the usual one for something else.
                Ok(answer
                    .header("oc-etag")
                    .or_else(|| answer.header("etag"))
                    .map(version)
                    .unwrap_or_default())
            }
            status => Err(self.refused(status, "store a file")),
        }
    }
}

/// One of WebDAV's own kinds of request.
fn method(name: &'static [u8]) -> Method {
    Method::from_bytes(name).expect("a word is a method")
}

/// An entity tag as a version: without what marks it as weak and without
/// its quotation marks, so that the one a listing gives and the one an
/// upload is answered with are the same word.
fn version(tag: &str) -> String {
    let tag = tag.trim();
    let tag = tag.strip_prefix("W/").unwrap_or(tag);
    tag.trim_matches('"').to_owned()
}

impl RemoteStore for WebDavClient {
    fn ensure_folder(&self, path: &str) -> Result<()> {
        let answer = self.ask(method(b"MKCOL"), &self.url(path, true)?, |request| request)?;
        match answer.status {
            // 405: there is something of that name, which is the folder.
            200 | 201 | 405 => Ok(()),
            status => Err(self.refused(status, "make a folder")),
        }
    }

    fn list(&self, folder: &str) -> Result<Option<Listing>> {
        let url = self.url(folder, true)?;
        let answer = self.ask(method(b"PROPFIND"), &url, |request| {
            request
                .header("Depth", "1")
                .header("Content-Type", "application/xml; charset=utf-8")
                .body(PROPERTIES)
        })?;
        match answer.status {
            207 => listing(&answer.body, &url).map(Some),
            404 => Ok(None),
            status => Err(self.refused(status, "list a folder")),
        }
    }

    fn download(&self, path: &str) -> Result<Vec<u8>> {
        let mut bytes = Vec::new();
        self.download_to(path, 0, &mut |reader| {
            bytes.clear();
            reader.read_to_end(&mut bytes)?;
            Ok(())
        })?;
        Ok(bytes)
    }

    fn download_to(
        &self,
        path: &str,
        expected_size: u64,
        sink: &mut dyn FnMut(&mut dyn Read) -> Result<()>,
    ) -> Result<()> {
        let url = self.url(path, false)?;
        self.transport.with_retry(|| {
            // What is fetched was named by a listing, or by a note that
            // was: a server that does not have it yet may have it soon.
            self.transport
                .fetch_listed(self.request(Method::GET, &url), expected_size, sink)
        })
    }

    /// WebDAV takes one file with a request.
    fn files_per_upload(&self) -> usize {
        1
    }

    fn upload_all(&self, folder: &str, files: &[(String, Vec<u8>)]) -> Result<Vec<RemoteFile>> {
        files
            .iter()
            .map(|(name, bytes)| {
                let url = self.url(&format!("{folder}/{name}"), false)?;
                let size = bytes.len() as u64;
                let version = self.put(&url, |_| Ok(Body::from(bytes.clone())), size)?;
                Ok(RemoteFile {
                    name: name.clone(),
                    size,
                    version,
                })
            })
            .collect()
    }

    fn upload_file(&self, path: &str, source: &Path, size: u64) -> Result<()> {
        let url = self.url(path, false)?;
        self.put(
            &url,
            |local| {
                Ok(Body::sized(
                    self.transport.outgoing(File::open(source)?, local),
                    size,
                ))
            },
            size,
        )
        .map(|_| ())
    }

    fn metrics(&self) -> TransferMetrics {
        self.transport.metrics()
    }
}

/// One thing a listing names.
#[derive(Default)]
struct Entry {
    href: String,
    folder: bool,
    size: u64,
    tag: String,
}

/// Reads the answer to a listing of the folder at `asked`. The folder
/// itself is in it too, and is left out.
fn listing(answer: &[u8], asked: &Url) -> Result<Listing> {
    let unreadable = |error: &dyn std::fmt::Display| {
        BeverError::Remote(format!(
            "the WebDAV server's listing is unreadable ({error})"
        ))
    };
    let text = std::str::from_utf8(answer).map_err(|error| unreadable(&error))?;
    let mut reader = Reader::from_str(text);
    let mut listing = Listing::default();
    let mut entry: Option<Entry> = None;
    // The element whose text is being read, by its name without a prefix:
    // servers write `d:href`, `D:href` or `href`.
    let mut within = Vec::new();
    let mut words = String::new();
    let own = decoded(asked.path());
    loop {
        match reader.read_event().map_err(|error| unreadable(&error))? {
            Event::Start(start) => {
                let name = start.local_name().as_ref().to_ascii_lowercase();
                if name == "response" {
                    entry = Some(Entry::default());
                } else if name == "collection" {
                    if let Some(entry) = &mut entry {
                        entry.folder = true;
                    }
                }
                within.push(name);
                words.clear();
            }
            Event::Empty(empty) => {
                if empty
                    .local_name()
                    .as_ref()
                    .eq_ignore_ascii_case("collection")
                {
                    if let Some(entry) = &mut entry {
                        entry.folder = true;
                    }
                }
            }
            Event::Text(text) => match quick_xml::escape::unescape(&text) {
                Ok(text) => words.push_str(&text),
                Err(_) => words.push_str(&text),
            },
            Event::CData(data) => words.push_str(&data),
            Event::GeneralRef(reference) => words.push_str(&resolve_reference(&reference)),
            Event::End(_) => {
                let Some(name) = within.pop() else { continue };
                match (name.as_str(), &mut entry) {
                    ("href", Some(entry)) => entry.href = words.trim().to_owned(),
                    ("getcontentlength", Some(entry)) => {
                        entry.size = words.trim().parse().unwrap_or(0);
                    }
                    ("getetag", Some(entry)) => entry.tag = version(&words),
                    ("response", _) => {
                        if let Some(entry) = entry.take() {
                            // An address in full or from the top of the
                            // server, as the server pleases.
                            let path = asked
                                .join(&entry.href)
                                .map(|url| decoded(url.path()))
                                .unwrap_or_default();
                            let name = path.rsplit('/').next().unwrap_or_default().to_owned();
                            if path == own || name.is_empty() {
                                continue;
                            }
                            if entry.folder {
                                listing.folders.push(name);
                            } else {
                                listing.files.push(RemoteFile {
                                    name,
                                    size: entry.size,
                                    version: entry.tag,
                                });
                            }
                        }
                    }
                    _ => {}
                }
                words.clear();
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(listing)
}

/// A path of an address as the names in it are, without the slash a folder
/// ends with.
fn decoded(path: &str) -> String {
    percent_decode_str(path.trim_end_matches('/'))
        .decode_utf8_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use std::{
        collections::{BTreeMap, BTreeSet},
        fmt::Write as _,
        sync::{Arc, Mutex},
    };

    use super::*;
    use crate::sync::transport::testing::{body, respond, respond_with, serve, Asked};

    /// What a WebDAV server holds, for a stand-in on this computer.
    #[derive(Default)]
    struct Held {
        folders: BTreeSet<String>,
        files: BTreeMap<String, Vec<u8>>,
        /// Whether an upload is answered with what stands for the file.
        tags: bool,
        /// Requests still to be refused as too many.
        busy: u32,
        /// Times a file that is there is still to be said not to be, as by
        /// a server that has it in one place and is asked in another.
        late: u32,
        asked: Vec<String>,
    }

    fn tag_of(bytes: &[u8]) -> String {
        use sha2::{Digest as _, Sha256};
        format!("{:x}", Sha256::digest(bytes))[..12].to_owned()
    }

    /// A stand-in for a WebDAV server whose storage is at `/dav/`.
    fn server(tags: bool) -> (String, Arc<Mutex<Held>>) {
        let held = Arc::new(Mutex::new(Held {
            tags,
            ..Held::default()
        }));
        held.lock().unwrap().folders.insert("/dav".into());
        let shared = Arc::clone(&held);
        let base = serve(move |asked: &Asked, stream| {
            let content = body(asked, stream);
            let mut held = shared.lock().unwrap();
            held.asked.push(format!("{} {}", asked.method, asked.path));
            if !asked.head.contains("Basic dXNlcjpzZWNyZXQ=") {
                return respond(stream, 401, b"");
            }
            if held.busy > 0 {
                held.busy -= 1;
                return respond(stream, 429, b"");
            }
            let path = decoded(&asked.path);
            match asked.method.as_str() {
                "MKCOL" => {
                    let status = if held.folders.insert(path) { 201 } else { 405 };
                    respond(stream, status, b"");
                }
                "PROPFIND" => {
                    if !held.folders.contains(&path) {
                        return respond(stream, 404, b"");
                    }
                    let inside = |other: &str| {
                        other
                            .strip_prefix(&format!("{path}/"))
                            .is_some_and(|name| !name.contains('/'))
                    };
                    let mut answer =
                        String::from(r#"<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">"#);
                    let mut say = |href: &str, properties: String| {
                        write!(
                            answer,
                            "<d:response><d:href>{href}</d:href><d:propstat><d:prop>{properties}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"
                        )
                        .unwrap();
                    };
                    let encoded = |path: &str| path.replace(' ', "%20").replace('&', "&amp;");
                    say(
                        &format!("{}/", encoded(&path)),
                        "<d:resourcetype><d:collection/></d:resourcetype>".into(),
                    );
                    for folder in held.folders.iter().filter(|folder| inside(folder)) {
                        say(
                            &format!("{}/", encoded(folder)),
                            "<d:resourcetype><d:collection/></d:resourcetype>".into(),
                        );
                    }
                    for (file, bytes) in held.files.iter().filter(|(file, _)| inside(file)) {
                        say(
                            &encoded(file),
                            format!(
                                "<d:resourcetype/><d:getcontentlength>{}</d:getcontentlength><d:getetag>&quot;{}&quot;</d:getetag>",
                                bytes.len(),
                                tag_of(bytes)
                            ),
                        );
                    }
                    answer.push_str("</d:multistatus>");
                    respond(stream, 207, answer.as_bytes());
                }
                "PUT" => {
                    let folder = path.rsplit_once('/').map_or("", |(folder, _)| folder);
                    if !held.folders.contains(folder) {
                        return respond(stream, 409, b"");
                    }
                    let tag = tag_of(&content);
                    held.files.insert(path, content);
                    if held.tags {
                        respond_with(stream, 201, &[("ETag", &format!("W/\"{tag}\""))], b"");
                    } else {
                        respond(stream, 204, b"");
                    }
                }
                "GET" if held.late > 0 && held.files.contains_key(&path) => {
                    held.late -= 1;
                    respond(stream, 404, b"");
                }
                "GET" => match held.files.get(&path) {
                    Some(bytes) => respond(stream, 200, bytes),
                    None => respond(stream, 404, b""),
                },
                "DELETE" => {
                    let below =
                        |other: &String| *other == path || other.starts_with(&format!("{path}/"));
                    held.folders.retain(|folder| !below(folder));
                    held.files.retain(|file, _| !below(file));
                    respond(stream, 204, b"");
                }
                _ => respond(stream, 405, b""),
            }
        });
        (format!("{base}/dav"), held)
    }

    fn client(address: &str, password: &str) -> WebDavClient {
        let mut client = WebDavClient::new(WebDavCredentials {
            address: address.to_owned(),
            user: "user".into(),
            password: password.into(),
        })
        .unwrap();
        client.transport.impatient();
        client
    }

    #[test]
    fn an_address_is_of_a_folder_and_is_not_sent_a_password_unprotected() {
        let kept = |given: &str| address(given);
        assert_eq!(
            kept(" https://cloud.example.com/remote.php/dav/files/me ").unwrap(),
            "https://cloud.example.com/remote.php/dav/files/me/"
        );
        assert_eq!(
            kept("https://cloud.example.com/dav/?x=1#top").unwrap(),
            "https://cloud.example.com/dav/"
        );
        // A device on the local network, by number or by name.
        for local in [
            "http://192.168.1.20:5005/notes",
            "http://10.0.0.2/dav",
            "http://127.0.0.1:8080/",
            "http://nas/dav",
            "http://diskstation.local:5005/home",
            "http://[fd00::1]/dav",
        ] {
            assert!(kept(local).is_ok(), "{local}");
        }
        for refused in [
            "http://cloud.example.com/dav",
            "http://8.8.8.8/dav",
            "ftp://cloud.example.com/dav",
            "cloud.example.com/dav",
            "https://me:secret@cloud.example.com/dav",
            "",
        ] {
            assert!(kept(refused).is_err(), "{refused}");
        }
        let words = kept("http://cloud.example.com/dav")
            .unwrap_err()
            .to_string();
        assert!(words.contains("unprotected"), "{words}");
    }

    #[test]
    fn folders_are_made_and_listed_and_files_go_up_and_come_down() {
        let (address, held) = server(true);
        let client = client(&address, "secret");
        client.check().unwrap();
        assert_eq!(client.list("/Bever").unwrap(), None);
        client.ensure_folder("/Bever").unwrap();
        // There already: that is no failure.
        client.ensure_folder("/Bever").unwrap();
        client.ensure_folder("/Bever/My notes & more").unwrap();
        assert_eq!(client.files_per_upload(), 1);

        let stored = client
            .upload_all(
                "/Bever",
                &[
                    ("one.json".into(), b"first".to_vec()),
                    ("two two.json".into(), b"second".to_vec()),
                ],
            )
            .unwrap();
        assert_eq!(stored.len(), 2);
        let directory = tempfile::tempdir().unwrap();
        let source = directory.path().join("blob");
        std::fs::write(&source, vec![7_u8; 200_000]).unwrap();
        client
            .upload_file("/Bever/My notes & more/blob", &source, 200_000)
            .unwrap();

        let listed = client.list("/Bever").unwrap().unwrap();
        assert_eq!(listed.folders, ["My notes & more"]);
        // What an upload is answered with is what a listing says: a file
        // that was just sent is not taken for one that changed.
        assert_eq!(listed.files, stored);
        assert_eq!(
            (listed.files[1].name.as_str(), listed.files[1].size),
            ("two two.json", 6)
        );
        assert!(!listed.files[0].version.is_empty() && !listed.files[0].version.contains('"'));
        let inside = client.list("/Bever/My notes & more").unwrap().unwrap();
        assert_eq!(
            (inside.files[0].name.as_str(), inside.files[0].size),
            ("blob", 200_000)
        );
        // The top of the storage lists what is in it, and not itself.
        let top = client.list("/").unwrap().unwrap();
        assert_eq!(
            (top.folders, top.files.len()),
            (vec!["Bever".to_owned()], 0)
        );

        assert_eq!(client.download("/Bever/two two.json").unwrap(), b"second");
        let mut fetched = Vec::new();
        client
            .download_to("/Bever/My notes & more/blob", 200_000, &mut |reader| {
                fetched.clear();
                reader.read_to_end(&mut fetched)?;
                Ok(())
            })
            .unwrap();
        assert_eq!(fetched, vec![7_u8; 200_000]);
        assert!(client.download("/Bever/none.json").is_err());

        let metrics = client.metrics();
        assert_eq!(metrics.bytes_uploaded, 5 + 6 + 200_000);
        assert!(metrics.bytes_downloaded >= 200_006);
        // Every request went to the folder that is the storage.
        assert!(held.lock().unwrap().asked.iter().all(|asked| asked
            .split(' ')
            .nth(1)
            .is_some_and(|path| path.starts_with("/dav"))));

        client.delete_folder_recursive("/Bever").unwrap();
        assert_eq!(client.list("/Bever").unwrap(), None);
    }

    #[test]
    fn a_server_that_does_not_say_what_stands_for_a_file_is_believed_to_have_changed_it() {
        let (address, _held) = server(false);
        let client = client(&address, "secret");
        client.ensure_folder("/Bever").unwrap();
        let stored = client
            .upload_all("/Bever", &[("one.json".into(), b"first".to_vec())])
            .unwrap();
        assert_eq!(stored[0].version, "");
        let listed = client.list("/Bever").unwrap().unwrap();
        assert!(!listed.files[0].version.is_empty());
    }

    #[test]
    fn what_is_wrong_with_a_sign_in_or_an_address_is_said_in_words() {
        let (address, _held) = server(true);
        let refused = client(&address, "wrong").check().unwrap_err().to_string();
        assert!(
            refused.contains("did not take the user name or the password"),
            "{refused}"
        );
        assert!(!refused.contains("127.0.0.1"), "{refused}");
        let nowhere = client(&format!("{address}/nowhere"), "secret")
            .check()
            .unwrap_err()
            .to_string();
        assert!(
            nowhere.contains("there is no folder at that address"),
            "{nowhere}"
        );
        // A file into a folder that is not there.
        let orphan = client(&address, "secret")
            .upload_all("/Nowhere", &[("one.json".into(), b"first".to_vec())])
            .unwrap_err()
            .to_string();
        assert!(
            orphan.contains("would not store a file (HTTP 409)"),
            "{orphan}"
        );
    }

    #[test]
    fn being_asked_too_much_is_counted_and_asked_again() {
        let (address, held) = server(true);
        let client = client(&address, "secret");
        held.lock().unwrap().busy = 2;
        client.ensure_folder("/Bever").unwrap();
        let metrics = client.metrics();
        assert_eq!((metrics.throttled, metrics.retries), (2, 2));
        assert!(client.list("/Bever").unwrap().is_some());
    }

    #[test]
    fn a_file_that_was_listed_and_is_not_there_yet_is_asked_for_again() {
        let (address, held) = server(true);
        let client = client(&address, "secret");
        client.ensure_folder("/Bever").unwrap();
        client
            .upload_all("/Bever", &[("one.json".into(), b"first".to_vec())])
            .unwrap();
        // As a server that names a file before every place of it has it.
        held.lock().unwrap().late = 2;
        assert_eq!(client.download("/Bever/one.json").unwrap(), b"first");
        assert_eq!(client.metrics().retries, 2);
        // One that never comes is said to be missing, after as much patience.
        let missing = client.download("/Bever/none.json").unwrap_err();
        assert!(missing.is_transient(), "{missing}");
        let words = missing.to_string();
        assert!(
            words.contains("does not have a file that it listed"),
            "{words}"
        );
        assert!(!words.contains("127.0.0.1"), "{words}");
    }

    #[test]
    fn a_stopped_client_asks_nothing() {
        let (address, held) = server(true);
        let cancel = Cancel::new();
        let client = client(&address, "secret").stopped_by(cancel.clone());
        cancel.cancel();
        assert!(matches!(client.list("/"), Err(BeverError::Cancelled)));
        assert!(held.lock().unwrap().asked.is_empty());
    }

    #[test]
    fn two_libraries_are_synchronized_through_a_server() {
        use crate::{
            models::SaveNote,
            sync::{sync_with_remote, SyncOptions},
            Library,
        };

        let (address, held) = server(true);
        let client = client(&address, "secret");
        let directory = tempfile::tempdir().unwrap();
        let library = |name: &str| {
            Library::open_at(
                directory.path().join(format!("{name}.db")),
                directory.path().join(format!("{name}-blobs")),
            )
            .unwrap()
        };
        let (first, second) = (library("first"), library("second"));
        for index in 0..5 {
            let note = first.create_note(None).unwrap();
            first
                .save_note(&SaveNote {
                    id: note.id.clone(),
                    notebook_id: note.notebook_id,
                    title: format!("Note {index} & more"),
                    content_html: "<p>Body</p>".into(),
                    attributes: serde_json::json!({}),
                    tags: Vec::new(),
                    base_revision: None,
                })
                .unwrap();
            if index == 0 {
                first
                    .add_resource(&note.id, &mut &b"attached"[..], "file.bin", None)
                    .unwrap();
            }
        }
        let run = |library: &Library| {
            sync_with_remote(library, &client, &SyncOptions::default(), |_| {}).unwrap()
        };
        let sent = run(&first);
        assert_eq!((sent.pushed, sent.blobs_uploaded), (5, 1));
        // Each note is a request of its own, where pCloud takes them in one.
        let puts = |held: &Arc<Mutex<Held>>| {
            held.lock()
                .unwrap()
                .asked
                .iter()
                .filter(|asked| asked.starts_with("PUT /dav/Bever/items/"))
                .count()
        };
        assert_eq!(puts(&held), 5);
        let received = run(&second);
        assert_eq!((received.pulled, received.blobs_downloaded), (5, 1));
        run(&first);
        run(&second);
        // With nothing to do, the two listings and no more: what an upload
        // was answered with is what the listings say.
        for library in [&first, &second] {
            let before = client.metrics().remote_requests;
            let idle = run(library);
            assert_eq!((idle.pushed, idle.pulled), (0, 0));
            assert_eq!(client.metrics().remote_requests - before, 2);
        }
    }

    #[test]
    fn listings_are_read_as_servers_write_them() {
        let asked = Url::parse("https://cloud.example.com/remote.php/dav/files/me/Bever/").unwrap();
        // Another prefix, addresses in full, a weak tag, a second set of
        // properties that were not found, and a name with a space and a
        // sign that is written differently in XML and in an address.
        let answer = br#"<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:" xmlns:oc="http://owncloud.org/ns">
 <D:response><D:href>/remote.php/dav/files/me/Bever/</D:href>
  <D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype><D:getetag>"5f"</D:getetag></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
  <D:propstat><D:prop><D:getcontentlength/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat>
 </D:response>
 <D:response><D:href>https://cloud.example.com/remote.php/dav/files/me/Bever/items/</D:href>
  <D:propstat><D:prop><D:resourcetype><D:collection></D:collection></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
 </D:response>
 <D:response><D:href>/remote.php/dav/files/me/Bever/Tom%20%26%20Jerry.json</D:href>
  <D:propstat><D:prop><D:resourcetype/><D:getcontentlength>42</D:getcontentlength><D:getetag>W/&quot;abc-1&quot;</D:getetag></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
 </D:response>
</D:multistatus>"#;
        let listing = listing(answer, &asked).unwrap();
        assert_eq!(listing.folders, ["items"]);
        assert_eq!(
            listing.files,
            [RemoteFile {
                name: "Tom & Jerry.json".into(),
                size: 42,
                version: "abc-1".into()
            }]
        );
        assert!(super::listing(b"<multistatus><response>", &asked)
            .is_ok_and(|listing| listing.files.is_empty()));
        assert!(super::listing(&[0xff, 0xfe], &asked).is_err());
    }
}
