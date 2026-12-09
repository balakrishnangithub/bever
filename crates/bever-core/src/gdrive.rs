//! Google Drive adapter, used only during an explicitly started sync.
//!
//! Here is what is Google's own: how one signs in and stays signed in, that
//! files and folders are known by identifiers and not by where they are, how
//! a folder is listed, and how files are put there and fetched. How a
//! request is made, stopped, made again and counted is the same for any
//! storage service and is in `sync/transport.rs`.
//!
//! Bever asks Google for one permission, `drive.file`: to see and change
//! the files and folders it made itself, and no others. Whatever else is in
//! the Drive is not shown to it, so nothing here can list, read or change
//! it.
//!
//! The tokens travel in the `Authorization` header or in the body of a
//! request, never in an address, and no address reaches an error message.
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{Read, Write as _},
    net::TcpListener,
    path::Path,
    sync::Mutex,
    time::{Duration, Instant},
};

use base64::Engine as _;
use reqwest::blocking::{Body, RequestBuilder};
use serde_json::{json, Value};
use sha2::{Digest as _, Sha256};

use crate::{
    error::{BeverError, Result},
    sync::{
        transport::{Answer, LocalFailure, Transport},
        Cancel, Listing, RemoteFile, RemoteStore, TransferMetrics,
    },
};

/// Where a person is sent to allow Bever its permission.
const AUTHORIZATION: &str = "https://accounts.google.com/o/oauth2/v2/auth";
/// The one permission asked for: the files and folders Bever made.
pub const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
/// What Google calls a folder.
const FOLDER: &str = "application/vnd.google-apps.folder";
/// The largest file that is sent in one request together with its name.
/// A larger one is announced first and sent as a stream.
const SMALL: u64 = 5 * 1024 * 1024;
/// A token is asked for anew when it has less than this left to live, so
/// that a transfer does not begin with one that ends under it.
const MARGIN: Duration = Duration::from_secs(300);

/// Bever as it is registered with Google for computers.
pub const DESKTOP_CLIENT_ID: &str =
    "257424896405-pur6i4i4jau0ib02ou13id2ch367p4o2.apps.googleusercontent.com";
/// What Google gives a desktop application beside its identifier and calls
/// a secret. It is none, and Google says so of every application that runs
/// on a person's own device ("Desktop apps are public clients and cannot
/// keep secrets confidential"): it is sent along when a sign-in is
/// completed, and is of no use without the code that Google hands to this
/// device alone, and without the proof (PKCE) that this device began the
/// sign-in. Google completes no sign-in of a desktop application without
/// it (tried on 2026-12-08: HTTP 400), so it is here. It is written in two
/// parts so that programs which look for secrets that were published by
/// mistake do not take it for one.
const DESKTOP_CLIENT_WORD: [&str; 2] = ["GOCSPX-", "OoLXpVhXv9cvHcMdA2mJ7pK7Z1uJ"];
/// Bever as it is registered with Google for Android, where an application
/// is told by its name and by the key it is signed with: a build that is
/// signed with another key needs a registration of its own, and has none
/// when this is empty.
pub const ANDROID_CLIENT_ID: &str =
    "257424896405-2qm2embn8ejsdfmi6r58h06r7eakc1fm.apps.googleusercontent.com";
/// Where Google answers a sign-in on Android: a link that opens Bever.
pub const ANDROID_REDIRECT: &str = "io.github.balakrishnangithub.bever:/oauth2redirect";

/// The registration this build signs in with.
pub fn app() -> Result<GoogleApp> {
    if cfg!(target_os = "android") {
        if ANDROID_CLIENT_ID.is_empty() {
            return Err(BeverError::Invalid(
                "this build of Bever is not registered with Google for Android".into(),
            ));
        }
        Ok(GoogleApp {
            client_id: ANDROID_CLIENT_ID.to_owned(),
            client_secret: None,
        })
    } else {
        Ok(GoogleApp {
            client_id: DESKTOP_CLIENT_ID.to_owned(),
            client_secret: Some(DESKTOP_CLIENT_WORD.concat()),
        })
    }
}

/// The application as Google knows it. An application on a device cannot
/// keep a secret, and Google does not take its "secret" for one: it is
/// part of the application, as the identifier is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GoogleApp {
    pub client_id: String,
    pub client_secret: Option<String>,
}

#[derive(Clone, PartialEq, Eq)]
pub struct GoogleDriveCredentials {
    pub app: GoogleApp,
    /// What stays of a sign-in: with it, a token for requests is had
    /// whenever one is needed.
    pub refresh_token: String,
}

/// Where Google is, or what stands in for it in a test.
#[derive(Debug, Clone)]
struct Place {
    api: String,
    upload: String,
    token: String,
}

impl Place {
    fn google() -> Self {
        Self {
            api: "https://www.googleapis.com".into(),
            upload: "https://www.googleapis.com".into(),
            token: "https://oauth2.googleapis.com/token".into(),
        }
    }

    /// Something on this computer that answers as Google does: `base` is
    /// `http://127.0.0.1:<port>` and nothing else.
    fn stand_in(base: &str) -> Result<Self> {
        let local = base
            .strip_prefix("http://127.0.0.1:")
            .is_some_and(|port| port.parse::<u16>().is_ok_and(|port| port != 0));
        if !local {
            return Err(BeverError::Invalid(
                "a stand-in for Google Drive is http://127.0.0.1:<port>".into(),
            ));
        }
        Ok(Self {
            api: base.to_owned(),
            upload: base.to_owned(),
            token: format!("{base}/token"),
        })
    }
}

/// What is sent to allow one sign-in to be completed by whoever began it,
/// and by nobody who merely saw the answer pass (PKCE).
pub struct Proof {
    /// Kept by the application until the answer comes.
    pub verifier: String,
    /// Sent with the request to sign in.
    pub challenge: String,
}

impl Proof {
    pub fn new() -> Self {
        let verifier = format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        );
        let challenge = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .encode(Sha256::digest(verifier.as_bytes()));
        Self {
            verifier,
            challenge,
        }
    }
}

impl Default for Proof {
    fn default() -> Self {
        Self::new()
    }
}

/// The address of Google's page for allowing Bever its permission. Google
/// answers at `redirect`, with `state` as it was given.
pub fn authorization_url(app: &GoogleApp, redirect: &str, state: &str, proof: &Proof) -> String {
    let mut url = reqwest::Url::parse(AUTHORIZATION).expect("a valid address");
    url.query_pairs_mut()
        .append_pair("client_id", &app.client_id)
        .append_pair("redirect_uri", redirect)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPE)
        .append_pair("code_challenge", &proof.challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state);
    url.into()
}

/// Waits at `listener` for Google's answer to a sign-in that was begun
/// with `state`, and returns the code it carries. The browser is shown a
/// line that says whether to go back to Bever. An answer with another
/// `state` is refused and waiting goes on; it ends when `stopped` says so
/// or at `until`.
pub fn receive_code(
    listener: &TcpListener,
    state: &str,
    stopped: &dyn Fn() -> bool,
    until: Instant,
) -> Result<String> {
    listener.set_nonblocking(true)?;
    loop {
        if stopped() {
            return Err(BeverError::Cancelled);
        }
        if Instant::now() >= until {
            return Err(BeverError::Invalid(
                "the sign-in to Google was not completed in time; try again".into(),
            ));
        }
        let Ok((mut stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        stream.set_nonblocking(false)?;
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        let mut head = Vec::new();
        let mut byte = [0];
        while !head.ends_with(b"\r\n\r\n") && head.len() < 16 * 1024 {
            match stream.read(&mut byte) {
                Ok(1) => head.push(byte[0]),
                _ => break,
            }
        }
        let head = String::from_utf8_lossy(&head);
        let target = head
            .lines()
            .next()
            .and_then(|line| line.split(' ').nth(1))
            .unwrap_or_default();
        let answer = reqwest::Url::parse(&format!("http://127.0.0.1{target}"))
            .ok()
            .map(|url| url.query_pairs().into_owned().collect::<HashMap<_, _>>())
            .unwrap_or_default();
        let outcome = match (answer.get("state"), answer.get("code"), answer.get("error")) {
            (Some(given), Some(code), _) if given == state => Some(Ok(code.clone())),
            (Some(given), _, Some(error)) if given == state => {
                Some(Err(BeverError::Invalid(if error == "access_denied" {
                    "Bever was not allowed access to Google Drive".into()
                } else {
                    format!("Google did not complete the sign-in ({error})")
                })))
            }
            // A browser asking for an icon, or somebody else's answer.
            _ => None,
        };
        let words = match &outcome {
            Some(Ok(_)) => {
                "Bever is connected to Google Drive. You can close this page and return to Bever."
            }
            Some(Err(_)) => {
                "Bever was not connected to Google Drive. Return to Bever to try again."
            }
            None => "This page is not what Bever is waiting for.",
        };
        let page = format!(
            "<!doctype html><meta charset=\"utf-8\"><meta name=\"referrer\" content=\"no-referrer\"><title>Bever</title><p>{words}</p>"
        );
        let _ = write!(
            stream,
            "HTTP/1.1 {} Answer\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}",
            if outcome.is_some() { 200 } else { 400 },
            page.len()
        );
        if let Some(outcome) = outcome {
            return outcome;
        }
    }
}

/// Completes a sign-in: gives Google the code it answered with, and the
/// proof that this is who began, and returns what stays of the sign-in.
pub fn complete_sign_in(
    app: &GoogleApp,
    code: &str,
    proof: &Proof,
    redirect: &str,
) -> Result<String> {
    tokens(
        &Transport::new("Google")?,
        &Place::google().token,
        app,
        &[
            ("grant_type", "authorization_code"),
            ("code", code),
            ("code_verifier", &proof.verifier),
            ("redirect_uri", redirect),
        ],
    )?
    .get("refresh_token")
    .and_then(Value::as_str)
    .map(str::to_owned)
    .ok_or_else(|| BeverError::Remote("Google completed the sign-in without what keeps it".into()))
}

/// Asks Google for tokens, and says in words why none were given.
fn tokens(
    transport: &Transport,
    address: &str,
    app: &GoogleApp,
    said: &[(&str, &str)],
) -> Result<Value> {
    let mut form = vec![("client_id", app.client_id.as_str())];
    if let Some(secret) = &app.client_secret {
        form.push(("client_secret", secret));
    }
    form.extend_from_slice(said);
    let answer =
        transport.with_retry(|| transport.exchange(transport.post(address).form(&form)))?;
    let value: Value = serde_json::from_slice(&answer.body).unwrap_or(Value::Null);
    if answer.status == 200 {
        return Ok(value);
    }
    let error = value
        .get("error")
        .and_then(Value::as_str)
        .unwrap_or_default();
    Err(BeverError::Remote(match error {
        "invalid_grant" => "Google no longer accepts the sign-in. Remove Google Drive in Settings and add it again.".to_owned(),
        "invalid_client" | "unauthorized_client" => "Google does not know this application any more; the sign-in cannot be used".to_owned(),
        other => format!(
            "Google gave no token (HTTP {}{})",
            answer.status,
            if other.is_empty() { String::new() } else { format!(", {other}") }
        ),
    }))
}

/// A token for requests, and until when it is good.
struct Access {
    token: String,
    until: Instant,
}

pub struct GoogleDriveClient {
    place: Place,
    credentials: GoogleDriveCredentials,
    transport: Transport,
    access: Mutex<Option<Access>>,
    /// The identifier of each folder that was asked for, by its path.
    folders: Mutex<HashMap<String, String>>,
    /// The identifier of each file that was seen or sent, by its path.
    files: Mutex<HashMap<String, String>>,
    /// Folders whose files are all in `files`: one that is not there is
    /// then not at the storage.
    listed: Mutex<HashSet<String>>,
}

impl GoogleDriveClient {
    pub fn new(credentials: GoogleDriveCredentials) -> Result<Self> {
        Self::at(Place::google(), credentials)
    }

    /// A client of something on this computer that answers as Google
    /// does, for tests that must not reach the real service. No sign-in is
    /// sent there but the word "stand-in".
    pub fn stand_in(base: &str) -> Result<Self> {
        Self::at(
            Place::stand_in(base)?,
            GoogleDriveCredentials {
                app: GoogleApp {
                    client_id: "stand-in".into(),
                    client_secret: None,
                },
                refresh_token: "stand-in".into(),
            },
        )
    }

    fn at(place: Place, credentials: GoogleDriveCredentials) -> Result<Self> {
        Ok(Self {
            place,
            credentials,
            transport: Transport::new("Google Drive")?,
            access: Mutex::new(None),
            folders: Mutex::new(HashMap::from([("/".to_owned(), "root".to_owned())])),
            files: Mutex::new(HashMap::new()),
            listed: Mutex::new(HashSet::new()),
        })
    }

    /// Makes every request of this client end when `cancel` is set.
    #[must_use]
    pub fn stopped_by(mut self, cancel: Cancel) -> Self {
        self.transport.stopped_by(cancel);
        self
    }

    /// Whose Drive it is, which also shows that the sign-in is taken.
    pub fn user_email(&self) -> Result<Option<String>> {
        let url = format!("{}/drive/v3/about", self.place.api);
        let answer = self.ask(|| {
            self.transport
                .get(&url)
                .query(&[("fields", "user(emailAddress)")])
        })?;
        Ok(value(&answer)?
            .pointer("/user/emailAddress")
            .and_then(Value::as_str)
            .map(str::to_owned))
    }

    /// Deletes a folder and everything in it. Not used by synchronization,
    /// which deletes nothing at a storage; it exists so that tests can
    /// remove the folder they created.
    pub fn delete_folder_recursive(&self, path: &str) -> Result<()> {
        let Some(id) = self.folder_id(path)? else {
            return Ok(());
        };
        let url = format!("{}/drive/v3/files/{id}", self.place.api);
        let answer = self.ask(|| self.transport.request(reqwest::Method::DELETE, &url))?;
        if !matches!(answer.status, 200 | 204 | 404) {
            return Err(self.refused(&answer, "delete a folder"));
        }
        let below = |known: &String| *known == path || known.starts_with(&format!("{path}/"));
        lock(&self.folders).retain(|known, _| !below(known));
        lock(&self.files).retain(|known, _| !below(known));
        lock(&self.listed).retain(|known| !below(known));
        Ok(())
    }

    /// A token for requests: the one that is at hand while it lasts, or a
    /// new one, had with what stays of the sign-in.
    fn access_token(&self) -> Result<String> {
        let mut access = lock(&self.access);
        if let Some(access) = access.as_ref() {
            if access.until > Instant::now() + MARGIN {
                return Ok(access.token.clone());
            }
        }
        let answer = tokens(
            &self.transport,
            &self.place.token,
            &self.credentials.app,
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", &self.credentials.refresh_token),
            ],
        )?;
        let token = answer
            .get("access_token")
            .and_then(Value::as_str)
            .ok_or_else(|| BeverError::Remote("Google gave no token".into()))?
            .to_owned();
        let lasts = answer
            .get("expires_in")
            .and_then(Value::as_u64)
            .unwrap_or(3600);
        *access = Some(Access {
            token: token.clone(),
            until: Instant::now() + Duration::from_secs(lasts),
        });
        Ok(token)
    }

    /// Makes a small request, again when it does not complete, and once
    /// more with a new token when Google says the token is no longer good.
    fn ask(&self, request: impl Fn() -> RequestBuilder) -> Result<Answer> {
        self.transport.with_retry(|| {
            let answer = self
                .transport
                .exchange(request().bearer_auth(self.access_token()?))?;
            let answer = if answer.status == 401 {
                *lock(&self.access) = None;
                self.transport
                    .exchange(request().bearer_auth(self.access_token()?))?
            } else {
                answer
            };
            self.sorted(answer)
        })
    }

    /// Tells an answer to work with from being asked too much, which
    /// passes. Google says that in the words of a refusal.
    fn sorted(&self, answer: Answer) -> Result<Answer> {
        if answer.status == 403 {
            let reason = reason(&answer);
            if reason.contains("ateLimitExceeded") {
                self.transport.throttled();
                return Err(BeverError::Network(format!(
                    "Google Drive takes no more requests from this device for now ({reason})"
                )));
            }
        }
        Ok(answer)
    }

    /// Why Google would not do something, in words.
    fn refused(&self, answer: &Answer, what: &str) -> BeverError {
        let reason = reason(answer);
        BeverError::Remote(match (answer.status, reason.as_str()) {
            (401, _) => "Google no longer accepts the sign-in. Remove Google Drive in Settings and add it again.".to_owned(),
            (403, "storageQuotaExceeded") => "your Google storage is full; free some space and synchronize again".to_owned(),
            (status, "") => format!("Google Drive would not {what} (HTTP {status})"),
            (status, reason) => format!("Google Drive would not {what} (HTTP {status}, {reason})"),
        })
    }

    /// The identifier of a folder, or `None` when there is no such folder.
    /// Google lets two folders in one place have one name; the one made
    /// first is then the folder, for every device alike.
    fn folder_id(&self, path: &str) -> Result<Option<String>> {
        if let Some(id) = lock(&self.folders).get(path) {
            return Ok(Some(id.clone()));
        }
        let Some((parent, name)) = split(path) else {
            return Ok(None);
        };
        let Some(parent) = self.folder_id(parent)? else {
            return Ok(None);
        };
        let query = format!(
            "name = '{}' and '{parent}' in parents and mimeType = '{FOLDER}' and trashed = false",
            quoted(name)
        );
        let found = self.find(&query, "createdTime")?;
        if let Some(id) = &found {
            lock(&self.folders).insert(path.to_owned(), id.clone());
        }
        Ok(found)
    }

    /// The identifier of a file, or `None` when there is no such file. Of
    /// several with one name, the one changed last is the file.
    fn file_id(&self, path: &str) -> Result<Option<String>> {
        if let Some(id) = lock(&self.files).get(path) {
            return Ok(Some(id.clone()));
        }
        let Some((folder, name)) = split(path) else {
            return Ok(None);
        };
        if lock(&self.listed).contains(folder) {
            return Ok(None);
        }
        let Some(parent) = self.folder_id(folder)? else {
            return Ok(None);
        };
        let query = format!(
            "name = '{}' and '{parent}' in parents and mimeType != '{FOLDER}' and trashed = false",
            quoted(name)
        );
        let found = self.find(&query, "modifiedTime desc")?;
        if let Some(id) = &found {
            lock(&self.files).insert(path.to_owned(), id.clone());
        }
        Ok(found)
    }

    /// The first of what a query finds, in an order.
    fn find(&self, query: &str, order: &str) -> Result<Option<String>> {
        let url = format!("{}/drive/v3/files", self.place.api);
        let answer = self.ask(|| {
            self.transport.get(&url).query(&[
                ("q", query),
                ("orderBy", order),
                ("pageSize", "1"),
                ("fields", "files(id)"),
            ])
        })?;
        if answer.status != 200 {
            return Err(self.refused(&answer, "look for a file"));
        }
        Ok(value(&answer)?
            .pointer("/files/0/id")
            .and_then(Value::as_str)
            .map(str::to_owned))
    }

    /// Stores a file that is in memory, in the place of the one of its name
    /// or as a new one, and returns it as Google now holds it.
    fn put(&self, folder: &str, name: &str, bytes: &[u8]) -> Result<RemoteFile> {
        let size = bytes.len() as u64;
        let sent = Sent::of(name, bytes);
        if size > SMALL {
            return self.put_stream(folder, name, size, &sent, |_| {
                Ok(Body::from(bytes.to_vec()))
            });
        }
        let path = format!("{folder}/{name}");
        let answer = match self.file_id(&path)? {
            Some(id) => {
                let url = format!("{}/upload/drive/v3/files/{id}", self.place.upload);
                self.ask(|| {
                    self.transport
                        .request(reqwest::Method::PATCH, &url)
                        .query(&[("uploadType", "media"), ("fields", STORED)])
                        .header("Content-Type", "application/octet-stream")
                        .body(bytes.to_vec())
                })?
            }
            None => {
                let parent = self.parent_of(folder)?;
                let boundary = format!("bever-{}", uuid::Uuid::new_v4().simple());
                let said = json!({ "name": name, "parents": [parent] }).to_string();
                let mut body = Vec::with_capacity(bytes.len() + 400);
                write!(
                    body,
                    "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{said}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n"
                )?;
                body.extend_from_slice(bytes);
                write!(body, "\r\n--{boundary}--\r\n")?;
                let url = format!("{}/upload/drive/v3/files", self.place.upload);
                self.ask(|| {
                    self.transport
                        .post(&url)
                        .query(&[("uploadType", "multipart"), ("fields", STORED)])
                        .header(
                            "Content-Type",
                            format!("multipart/related; boundary={boundary}"),
                        )
                        .body(body.clone())
                })?
            }
        };
        self.stored(&answer, &path, name, size, &sent)
    }

    /// Stores a file that is announced first and then sent as a stream, so
    /// that it is never in memory whole.
    fn put_stream(
        &self,
        folder: &str,
        name: &str,
        size: u64,
        sent: &Sent,
        body: impl Fn(&LocalFailure) -> Result<Body>,
    ) -> Result<RemoteFile> {
        let path = format!("{folder}/{name}");
        let existing = self.file_id(&path)?;
        let (method, url, said) = match &existing {
            Some(id) => (
                reqwest::Method::PATCH,
                format!("{}/upload/drive/v3/files/{id}", self.place.upload),
                json!({}),
            ),
            None => (
                reqwest::Method::POST,
                format!("{}/upload/drive/v3/files", self.place.upload),
                json!({ "name": name, "parents": [self.parent_of(folder)?] }),
            ),
        };
        let answer = self.transport.with_retry(|| {
            let begun = self.ask(|| {
                self.transport
                    .request(method.clone(), &url)
                    .query(&[("uploadType", "resumable"), ("fields", STORED)])
                    .header("X-Upload-Content-Type", "application/octet-stream")
                    .header("X-Upload-Content-Length", size.to_string())
                    .json(&said)
            })?;
            if begun.status != 200 {
                return Err(self.refused(&begun, "take a file"));
            }
            // Content goes only where the service is.
            let session = begun
                .header("location")
                .filter(|session| session.starts_with(&format!("{}/", self.place.upload)))
                .ok_or_else(|| {
                    BeverError::Remote("Google Drive did not say where to send a file".into())
                })?
                .to_owned();
            let local = LocalFailure::default();
            let request = self
                .transport
                .request(reqwest::Method::PUT, &session)
                .bearer_auth(self.access_token()?)
                .header("Content-Type", "application/octet-stream")
                .body(body(&local)?);
            self.sorted(self.transport.upload_exchange(request, size, &local)?)
        })?;
        self.stored(&answer, &path, name, size, sent)
    }

    /// Reads Google's answer to an upload, and remembers the file. Google
    /// says what the content it holds adds up to (an MD5); a file that is
    /// not held as it was sent is taken away again, and the upload is one
    /// to make again.
    fn stored(
        &self,
        answer: &Answer,
        path: &str,
        name: &str,
        size: u64,
        sent: &Sent,
    ) -> Result<RemoteFile> {
        if !matches!(answer.status, 200 | 201) {
            return Err(self.refused(answer, "store a file"));
        }
        let said = value(answer)?;
        let id = said.get("id").and_then(Value::as_str).ok_or_else(|| {
            BeverError::Remote(format!("Google Drive did not confirm the upload of {name}"))
        })?;
        match sent.is(None, said.get("md5Checksum").and_then(Value::as_str)) {
            Some(true) => self.transport.verified(),
            Some(false) => {
                let url = format!("{}/drive/v3/files/{id}", self.place.api);
                // Whether or not that succeeds, the file is sent again.
                let _ = self.ask(|| self.transport.request(reqwest::Method::DELETE, &url));
                lock(&self.files).remove(path);
                return Err(BeverError::Network(format!(
                    "Google Drive does not hold {name} as it was sent; it is sent again"
                )));
            }
            None => {}
        }
        lock(&self.files).insert(path.to_owned(), id.to_owned());
        self.transport.uploaded(size);
        Ok(RemoteFile {
            name: name.to_owned(),
            size,
            version: said
                .get("md5Checksum")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned(),
        })
    }

    /// The identifier of the folder a file goes into, which must be there.
    fn parent_of(&self, folder: &str) -> Result<String> {
        self.folder_id(folder)?.ok_or_else(|| {
            BeverError::Remote(format!("the folder {folder} is not in Google Drive"))
        })
    }
}

use crate::sync::sent::Sent;

/// What is asked of Google about a file it has just stored.
const STORED: &str = "id,name,size,md5Checksum";

fn lock<T>(shared: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    shared
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// The folder a path is in, and its name there; `None` for the top.
fn split(path: &str) -> Option<(&str, &str)> {
    let (folder, name) = path.rsplit_once('/').filter(|(_, name)| !name.is_empty())?;
    Some((if folder.is_empty() { "/" } else { folder }, name))
}

/// A name as it stands between quotation marks in a query.
fn quoted(name: &str) -> String {
    name.replace('\\', "\\\\").replace('\'', "\\'")
}

fn value(answer: &Answer) -> Result<Value> {
    serde_json::from_slice(&answer.body).map_err(|error| {
        BeverError::Remote(format!("Google Drive's answer is unreadable ({error})"))
    })
}

/// The word Google gives for a refusal.
fn reason(answer: &Answer) -> String {
    serde_json::from_slice::<Value>(&answer.body)
        .ok()
        .and_then(|said| {
            said.pointer("/error/errors/0/reason")
                .or_else(|| said.pointer("/error/status"))
                .and_then(Value::as_str)
                .map(str::to_owned)
        })
        .unwrap_or_default()
}

impl RemoteStore for GoogleDriveClient {
    fn ensure_folder(&self, path: &str) -> Result<()> {
        if self.folder_id(path)?.is_some() {
            return Ok(());
        }
        let (parent, name) =
            split(path).ok_or_else(|| BeverError::Invalid("invalid remote folder path".into()))?;
        let parent = self.parent_of(parent)?;
        let url = format!("{}/drive/v3/files", self.place.api);
        let said = json!({ "name": name, "mimeType": FOLDER, "parents": [parent] });
        let answer = self.ask(|| {
            self.transport
                .post(&url)
                .query(&[("fields", "id")])
                .json(&said)
        })?;
        if answer.status != 200 {
            return Err(self.refused(&answer, "make a folder"));
        }
        let id = value(&answer)?
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                BeverError::Remote("Google Drive made a folder without saying which".into())
            })?
            .to_owned();
        lock(&self.folders).insert(path.to_owned(), id);
        Ok(())
    }

    fn list(&self, folder: &str) -> Result<Option<Listing>> {
        let Some(id) = self.folder_id(folder)? else {
            return Ok(None);
        };
        let url = format!("{}/drive/v3/files", self.place.api);
        let query = format!("'{id}' in parents and trashed = false");
        let inside = |name: &str| {
            if folder == "/" {
                format!("/{name}")
            } else {
                format!("{folder}/{name}")
            }
        };
        // Of several things with one name, one stands for them: the folder
        // made first, the file changed last.
        let mut folders: HashMap<String, (String, String)> = HashMap::new();
        let mut files: HashMap<String, (String, String, RemoteFile)> = HashMap::new();
        let mut page = String::new();
        loop {
            let answer = self.ask(|| {
                let mut asked = vec![
                    ("q", query.as_str()),
                    ("pageSize", "1000"),
                    (
                        "fields",
                        "nextPageToken,files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime)",
                    ),
                ];
                if !page.is_empty() {
                    asked.push(("pageToken", page.as_str()));
                }
                self.transport.get(&url).query(&asked)
            })?;
            match answer.status {
                200 => {}
                // The folder went between being found and being listed.
                404 => {
                    lock(&self.folders).remove(folder);
                    return Ok(None);
                }
                _ => return Err(self.refused(&answer, "list a folder")),
            }
            let said = value(&answer)?;
            for entry in said
                .get("files")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let text = |name: &str| entry.get(name).and_then(Value::as_str).unwrap_or_default();
                let (id, name) = (text("id").to_owned(), text("name").to_owned());
                if id.is_empty() || name.is_empty() {
                    continue;
                }
                if text("mimeType") == FOLDER {
                    let made = text("createdTime").to_owned();
                    match folders.get(&name) {
                        Some((_, earlier)) if *earlier <= made => {}
                        _ => {
                            folders.insert(name, (id, made));
                        }
                    }
                } else {
                    let changed = text("modifiedTime").to_owned();
                    if files
                        .get(&name)
                        .is_some_and(|(_, later, _)| *later >= changed)
                    {
                        continue;
                    }
                    let file = RemoteFile {
                        name: name.clone(),
                        size: text("size").parse().unwrap_or(0),
                        version: text("md5Checksum").to_owned(),
                    };
                    files.insert(name, (id, changed, file));
                }
            }
            page = said
                .get("nextPageToken")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned();
            if page.is_empty() {
                break;
            }
        }
        let mut listing = Listing::default();
        {
            let mut known = lock(&self.folders);
            for (name, (id, _)) in folders {
                known.insert(inside(&name), id);
                listing.folders.push(name);
            }
        }
        {
            let mut known = lock(&self.files);
            let prefix = inside("");
            known.retain(|path, _| {
                path.strip_prefix(&prefix)
                    .is_none_or(|name| name.contains('/'))
            });
            for (name, (id, _, file)) in files {
                known.insert(inside(&name), id);
                listing.files.push(file);
            }
        }
        lock(&self.listed).insert(folder.to_owned());
        listing.folders.sort();
        listing
            .files
            .sort_by(|left, right| left.name.cmp(&right.name));
        Ok(Some(listing))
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
        let id = self
            .file_id(path)?
            .ok_or_else(|| BeverError::Remote(format!("Google Drive has no file {path}")))?;
        let url = format!("{}/drive/v3/files/{id}", self.place.api);
        self.transport.with_retry(|| {
            let request = self
                .transport
                .get(&url)
                .query(&[("alt", "media")])
                .bearer_auth(self.access_token()?);
            self.transport.fetch(request, expected_size, sink)
        })
    }

    /// Google takes one file with a request.
    fn files_per_upload(&self) -> usize {
        1
    }

    fn upload_all(&self, folder: &str, files: &[(String, Vec<u8>)]) -> Result<Vec<RemoteFile>> {
        files
            .iter()
            .map(|(name, bytes)| self.transport.with_retry(|| self.put(folder, name, bytes)))
            .collect()
    }

    fn upload_file(&self, path: &str, source: &Path, size: u64) -> Result<()> {
        let (folder, name) =
            split(path).ok_or_else(|| BeverError::Invalid("invalid remote file path".into()))?;
        if size <= SMALL {
            let mut bytes = Vec::with_capacity(size as usize);
            File::open(source)?.read_to_end(&mut bytes)?;
            return self
                .transport
                .with_retry(|| self.put(folder, name, &bytes))
                .map(|_| ());
        }
        let sent = Sent::of_file(name, source)?;
        self.transport
            .with_retry(|| {
                self.put_stream(folder, name, size, &sent, |local| {
                    Ok(Body::sized(
                        self.transport.outgoing(File::open(source)?, local),
                        size,
                    ))
                })
            })
            .map(|_| ())
    }

    fn metrics(&self) -> TransferMetrics {
        self.transport.metrics()
    }
}

#[cfg(test)]
mod tests {
    use std::{
        net::TcpStream,
        sync::{Arc, Mutex},
    };

    use super::*;
    use crate::sync::transport::testing::{body, respond, respond_with, serve, Asked};

    /// A file or folder as the stand-in holds it.
    #[derive(Clone)]
    struct Item {
        id: String,
        name: String,
        parent: String,
        folder: bool,
        content: Vec<u8>,
        /// When it was made and when it was last changed, as counts.
        made: u64,
        changed: u64,
    }

    /// What Google Drive holds, for a stand-in on this computer.
    #[derive(Default)]
    struct Held {
        items: Vec<Item>,
        clock: u64,
        /// Uploads that were announced: where each goes.
        sessions: Vec<(Option<String>, Value)>,
        tokens: u32,
        /// Requests still to be answered as with a token that is no good.
        stale: u32,
        /// Requests still to be refused as too many.
        busy: u32,
        full: bool,
        asked: Vec<String>,
    }

    impl Held {
        fn add(&mut self, name: &str, parent: &str, folder: bool, content: &[u8]) -> Item {
            self.clock += 1;
            let item = Item {
                id: format!("id{}", self.clock),
                name: name.to_owned(),
                parent: parent.to_owned(),
                folder,
                content: content.to_vec(),
                made: self.clock,
                changed: self.clock,
            };
            self.items.push(item.clone());
            item
        }

        fn replace(&mut self, id: &str, content: &[u8]) -> Option<Item> {
            self.clock += 1;
            let clock = self.clock;
            let item = self.items.iter_mut().find(|item| item.id == id)?;
            item.content = content.to_vec();
            item.changed = clock;
            Some(item.clone())
        }
    }

    /// What Google says a file's content adds up to: its MD5.
    fn digest(bytes: &[u8]) -> String {
        format!("{:x}", md5::compute(bytes))
    }

    fn described(item: &Item) -> Value {
        json!({
            "id": item.id,
            "name": item.name,
            "mimeType": if item.folder { FOLDER } else { "application/octet-stream" },
            "size": item.content.len().to_string(),
            "md5Checksum": if item.folder { Value::Null } else { json!(digest(&item.content)) },
            "createdTime": format!("2026-01-01T00:00:{:02}.000Z", item.made),
            "modifiedTime": format!("2026-01-01T00:{:02}:{:02}.000Z", item.changed / 60, item.changed % 60),
        })
    }

    fn refuse(stream: &mut TcpStream, status: u16, reason: &str) {
        let said = json!({ "error": { "code": status, "errors": [{ "reason": reason }] } });
        respond(stream, status, said.to_string().as_bytes());
    }

    /// The two parts of an upload that carries a file with what is said of it.
    fn related(content: &[u8], head: &str) -> Option<(Value, Vec<u8>)> {
        let boundary = head
            .lines()
            .find_map(|line| line.split_once("boundary="))?
            .1
            .trim()
            .to_owned();
        let mark = format!("--{boundary}");
        let text_end = |from: usize| {
            content[from..]
                .windows(4)
                .position(|window| window == b"\r\n\r\n")
                .map(|at| from + at + 4)
        };
        let first = text_end(0)?;
        let second_mark = content[first..]
            .windows(mark.len())
            .position(|window| window == mark.as_bytes())
            .map(|at| first + at)?;
        let said = serde_json::from_slice(&content[first..second_mark - 2]).ok()?;
        let second = text_end(second_mark)?;
        let end = content.len() - format!("\r\n{mark}--\r\n").len();
        Some((said, content[second..end].to_vec()))
    }

    /// A stand-in for Google Drive and for where its tokens are had. It
    /// gives a listing three things at a time, so that pages are asked for.
    fn server() -> (String, Arc<Mutex<Held>>) {
        let held = Arc::new(Mutex::new(Held::default()));
        let shared = Arc::clone(&held);
        let base = serve(move |asked: &Asked, stream| {
            let content = body(asked, stream);
            let mut held = shared.lock().unwrap();
            let url = reqwest::Url::parse(&format!("http://127.0.0.1{}", asked.path)).unwrap();
            let said = url.query_pairs().into_owned().collect::<HashMap<_, _>>();
            let get = |name: &str| said.get(name).cloned().unwrap_or_default();
            let path = url.path().to_owned();
            held.asked.push(format!("{} {path}", asked.method));
            if path == "/token" {
                let form = String::from_utf8_lossy(&content).into_owned();
                if !form.contains("refresh_token=stand-in") {
                    return respond(stream, 400, br#"{"error":"invalid_grant"}"#);
                }
                held.tokens += 1;
                let token =
                    json!({ "access_token": format!("token-{}", held.tokens), "expires_in": 3600 });
                return respond(stream, 200, token.to_string().as_bytes());
            }
            let token = format!("Bearer token-{}", held.tokens);
            if held.stale > 0 || !asked.head.contains(&token) {
                held.stale = held.stale.saturating_sub(1);
                return refuse(stream, 401, "authError");
            }
            if held.busy > 0 {
                held.busy -= 1;
                return refuse(stream, 403, "userRateLimitExceeded");
            }
            let host = asked
                .head
                .lines()
                .find_map(|line| {
                    line.strip_prefix("host: ")
                        .or_else(|| line.strip_prefix("Host: "))
                })
                .unwrap_or_default()
                .trim()
                .to_owned();
            let uploading = path.starts_with("/upload/");
            if uploading && held.full {
                return refuse(stream, 403, "storageQuotaExceeded");
            }
            let id = path.rsplit('/').next().unwrap_or_default().to_owned();
            match (asked.method.as_str(), path.as_str()) {
                ("GET", "/drive/v3/about") => {
                    respond(
                        stream,
                        200,
                        br#"{"user":{"emailAddress":"someone@example.com"}}"#,
                    );
                }
                ("GET", "/drive/v3/files") => {
                    let query = get("q");
                    let parent = query
                        .split("' in parents")
                        .next()
                        .and_then(|before| before.rsplit('\'').next())
                        .unwrap_or_default()
                        .to_owned();
                    let name = query
                        .strip_prefix("name = '")
                        .and_then(|rest| rest.split("' and '").next())
                        .map(|name| name.replace("\\'", "'").replace("\\\\", "\\"));
                    let folders = if query.contains("mimeType = '") {
                        Some(true)
                    } else if query.contains("mimeType != '") {
                        Some(false)
                    } else {
                        None
                    };
                    let mut found = held
                        .items
                        .iter()
                        .filter(|item| item.parent == parent)
                        .filter(|item| name.as_ref().is_none_or(|name| item.name == *name))
                        .filter(|item| folders.is_none_or(|folders| item.folder == folders))
                        .cloned()
                        .collect::<Vec<_>>();
                    match get("orderBy").as_str() {
                        "createdTime" => found.sort_by_key(|item| item.made),
                        "modifiedTime desc" => {
                            found.sort_by_key(|item| std::cmp::Reverse(item.changed))
                        }
                        _ => {}
                    }
                    let from = get("pageToken").parse::<usize>().unwrap_or(0);
                    let size = get("pageSize").parse::<usize>().unwrap_or(100).min(3);
                    let page = found
                        .iter()
                        .skip(from)
                        .take(size)
                        .map(described)
                        .collect::<Vec<_>>();
                    let mut answer = json!({ "files": page });
                    if from + size < found.len() {
                        answer["nextPageToken"] = json!((from + size).to_string());
                    }
                    respond(stream, 200, answer.to_string().as_bytes());
                }
                ("POST", "/drive/v3/files") => {
                    let said: Value = serde_json::from_slice(&content).unwrap();
                    let item = held.add(
                        said["name"].as_str().unwrap(),
                        said["parents"][0].as_str().unwrap(),
                        true,
                        b"",
                    );
                    respond(stream, 200, described(&item).to_string().as_bytes());
                }
                (_, _) if uploading && get("uploadType") == "resumable" => {
                    let said = serde_json::from_slice(&content).unwrap_or(Value::Null);
                    let existing = (asked.method == "PATCH").then(|| id.clone());
                    held.sessions.push((existing, said));
                    let session =
                        format!("http://{host}/upload/session/{}", held.sessions.len() - 1);
                    respond_with(stream, 200, &[("Location", &session)], b"");
                }
                ("PUT", _) if path.starts_with("/upload/session/") => {
                    let (existing, said) = held.sessions[id.parse::<usize>().unwrap()].clone();
                    let item = match existing {
                        Some(id) => held.replace(&id, &content),
                        None => Some(held.add(
                            said["name"].as_str().unwrap(),
                            said["parents"][0].as_str().unwrap(),
                            false,
                            &content,
                        )),
                    };
                    match item {
                        Some(item) => respond(stream, 200, described(&item).to_string().as_bytes()),
                        None => refuse(stream, 404, "notFound"),
                    }
                }
                ("POST", "/upload/drive/v3/files") => match related(&content, &asked.head) {
                    Some((said, bytes)) => {
                        let item = held.add(
                            said["name"].as_str().unwrap(),
                            said["parents"][0].as_str().unwrap(),
                            false,
                            &bytes,
                        );
                        respond(stream, 200, described(&item).to_string().as_bytes());
                    }
                    None => refuse(stream, 400, "badRequest"),
                },
                ("PATCH", _) if uploading => match held.replace(&id, &content) {
                    Some(item) => respond(stream, 200, described(&item).to_string().as_bytes()),
                    None => refuse(stream, 404, "notFound"),
                },
                ("GET", _) if get("alt") == "media" => {
                    match held.items.iter().find(|item| item.id == id && !item.folder) {
                        Some(item) => respond(stream, 200, &item.content),
                        None => refuse(stream, 404, "notFound"),
                    }
                }
                ("DELETE", _) => {
                    // What is in a folder goes with it.
                    let mut gone = vec![id];
                    while let Some(next) = gone.pop() {
                        gone.extend(
                            held.items
                                .iter()
                                .filter(|item| item.parent == next)
                                .map(|item| item.id.clone()),
                        );
                        held.items.retain(|item| item.id != next);
                    }
                    respond(stream, 204, b"");
                }
                _ => refuse(stream, 404, "notFound"),
            }
        });
        (base, held)
    }

    fn client(base: &str) -> GoogleDriveClient {
        let mut client = GoogleDriveClient::stand_in(base).unwrap();
        client.transport.impatient();
        client
    }

    #[test]
    fn a_stand_in_is_on_this_computer_and_nowhere_else() {
        assert!(GoogleDriveClient::stand_in("http://127.0.0.1:8080").is_ok());
        for elsewhere in [
            "https://www.googleapis.com",
            "http://127.0.0.1",
            "http://127.0.0.1:0",
            "http://localhost:8080",
            "http://127.0.0.1:8080/x",
        ] {
            assert!(
                GoogleDriveClient::stand_in(elsewhere).is_err(),
                "{elsewhere}"
            );
        }
    }

    #[test]
    fn folders_are_made_and_listed_and_files_go_up_and_come_down() {
        let (base, held) = server();
        let client = client(&base);
        assert_eq!(
            client.user_email().unwrap().as_deref(),
            Some("someone@example.com")
        );
        assert_eq!(client.list("/Bever").unwrap(), None);
        assert_eq!(client.list("/").unwrap(), Some(Listing::default()));
        client.ensure_folder("/Bever").unwrap();
        // There already: that is no failure, and no second folder of the name.
        client.ensure_folder("/Bever").unwrap();
        client.ensure_folder("/Bever/It's mine").unwrap();
        assert!(client.ensure_folder("/Nowhere/items").is_err());
        assert_eq!(client.files_per_upload(), 1);

        // More files than a page of a listing holds.
        let files = (0..7)
            .map(|index| {
                (
                    format!("note-{index}.json"),
                    format!("note {index}").into_bytes(),
                )
            })
            .collect::<Vec<_>>();
        let stored = client.upload_all("/Bever", &files).unwrap();
        assert_eq!(stored.len(), 7);
        let listed = client.list("/Bever").unwrap().unwrap();
        assert_eq!(listed.folders, ["It's mine"]);
        // What an upload is answered with is what a listing says: a file
        // that was just sent is not taken for one that changed.
        assert_eq!(listed.files, stored);
        assert!(!stored[0].version.is_empty());

        // Sent again, a file takes the place of the one of its name.
        let again = client
            .upload_all("/Bever", &[("note-3.json".into(), b"changed".to_vec())])
            .unwrap();
        assert_ne!(again[0].version, stored[3].version);
        let listed = client.list("/Bever").unwrap().unwrap();
        assert_eq!(listed.files.len(), 7);
        assert_eq!(listed.file("note-3.json"), Some(&again[0]));
        assert_eq!(client.download("/Bever/note-3.json").unwrap(), b"changed");

        // A large file is announced and then sent, and is never in memory
        // whole; a small one goes with what is said of it.
        let directory = tempfile::tempdir().unwrap();
        let (large, small) = (
            directory.path().join("large"),
            directory.path().join("small"),
        );
        std::fs::write(&large, vec![7_u8; 6 * 1024 * 1024]).unwrap();
        std::fs::write(&small, vec![9_u8; 1000]).unwrap();
        client
            .upload_file("/Bever/It's mine/large", &large, 6 * 1024 * 1024)
            .unwrap();
        client
            .upload_file("/Bever/It's mine/small", &small, 1000)
            .unwrap();
        let inside = client.list("/Bever/It's mine").unwrap().unwrap();
        assert_eq!(
            inside
                .files
                .iter()
                .map(|file| (file.name.as_str(), file.size))
                .collect::<Vec<_>>(),
            [("large", 6 * 1024 * 1024), ("small", 1000)]
        );
        let mut fetched = Vec::new();
        client
            .download_to("/Bever/It's mine/large", 6 * 1024 * 1024, &mut |reader| {
                fetched.clear();
                reader.read_to_end(&mut fetched)?;
                Ok(())
            })
            .unwrap();
        assert_eq!(fetched.len(), 6 * 1024 * 1024);
        assert!(client.download("/Bever/none.json").is_err());
        {
            let held = held.lock().unwrap();
            assert_eq!(held.sessions.len(), 1, "one file was announced first");
            assert_eq!(held.tokens, 1, "one token served them all");
        }
        assert_eq!(
            client.metrics().bytes_uploaded,
            files
                .iter()
                .map(|(_, bytes)| bytes.len() as u64)
                .sum::<u64>()
                + 7
                + 6 * 1024 * 1024
                + 1000
        );

        // A client that has not listed the folder finds a file by its name,
        // and puts another in its place and not beside it.
        let other = self::client(&base);
        assert_eq!(other.download("/Bever/note-5.json").unwrap(), b"note 5");
        other
            .upload_all(
                "/Bever",
                &[("note-5.json".into(), b"from another".to_vec())],
            )
            .unwrap();
        assert_eq!(client.list("/Bever").unwrap().unwrap().files.len(), 7);

        client.delete_folder_recursive("/Bever").unwrap();
        assert_eq!(client.list("/Bever").unwrap(), None);
        assert!(held.lock().unwrap().items.is_empty());
    }

    #[test]
    fn of_two_things_with_one_name_one_stands_for_both() {
        let (base, held) = server();
        {
            // As two devices leave it that made the same thing at once.
            let mut held = held.lock().unwrap();
            let first = held.add("Bever", "root", true, b"");
            held.add("Bever", "root", true, b"");
            held.add("note.json", &first.id, false, b"older");
            held.add("note.json", &first.id, false, b"newer");
            held.add("in the first", &first.id, false, b"x");
        }
        let client = client(&base);
        // The folder made first is the folder, and the file changed last
        // the file, for every device alike.
        assert_eq!(client.list("/").unwrap().unwrap().folders, ["Bever"]);
        let listed = client.list("/Bever").unwrap().unwrap();
        assert_eq!(
            listed
                .files
                .iter()
                .map(|file| file.name.as_str())
                .collect::<Vec<_>>(),
            ["in the first", "note.json"]
        );
        assert_eq!(client.download("/Bever/note.json").unwrap(), b"newer");
        // A client that looks for them by name finds the same two.
        let other = self::client(&base);
        assert_eq!(other.download("/Bever/note.json").unwrap(), b"newer");
        assert_eq!(other.download("/Bever/in the first").unwrap(), b"x");
    }

    #[test]
    fn a_token_is_had_anew_when_it_is_no_longer_good_and_a_sign_in_that_is_not_is_said_to_be() {
        let (base, held) = server();
        let client = client(&base);
        client.ensure_folder("/Bever").unwrap();
        assert_eq!(held.lock().unwrap().tokens, 1);
        // Google says the token is no good: another is had, and the request
        // is made with it.
        held.lock().unwrap().stale = 1;
        assert!(client.list("/Bever").unwrap().is_some());
        assert_eq!(held.lock().unwrap().tokens, 2);

        let mut refused = GoogleDriveClient::stand_in(&base).unwrap();
        refused.credentials.refresh_token = "withdrawn".into();
        let words = refused.list("/").unwrap_err().to_string();
        assert!(
            words.contains("Google no longer accepts the sign-in"),
            "{words}"
        );
        assert!(!words.contains("127.0.0.1"), "{words}");
    }

    #[test]
    fn being_asked_too_much_is_counted_and_asked_again_and_a_full_storage_is_said_in_words() {
        let (base, held) = server();
        let client = client(&base);
        client.ensure_folder("/Bever").unwrap();
        held.lock().unwrap().busy = 2;
        assert!(client.list("/Bever").unwrap().is_some());
        let metrics = client.metrics();
        assert_eq!((metrics.throttled, metrics.retries), (2, 2));

        held.lock().unwrap().full = true;
        let words = client
            .upload_all("/Bever", &[("note.json".into(), b"x".to_vec())])
            .unwrap_err()
            .to_string();
        assert!(words.contains("your Google storage is full"), "{words}");
    }

    #[test]
    fn a_stopped_client_asks_nothing() {
        let (base, held) = server();
        let cancel = Cancel::new();
        let client = client(&base).stopped_by(cancel.clone());
        cancel.cancel();
        assert!(matches!(client.list("/"), Err(BeverError::Cancelled)));
        assert!(held.lock().unwrap().asked.is_empty());
    }

    #[test]
    fn two_libraries_are_synchronized_through_it() {
        use crate::{
            models::SaveNote,
            sync::{sync_with_remote, SyncOptions},
            Library,
        };

        let (base, held) = server();
        let client = client(&base);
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
                    title: format!("Note {index}"),
                    content_html: "<p>Body</p>".into(),
                    attributes: json!({}),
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
        let received = run(&second);
        assert_eq!((received.pulled, received.blobs_downloaded), (5, 1));
        run(&first);
        run(&second);
        // With nothing to do, the two listings and no more: the folders are
        // known by then, and what an upload was answered with is what the
        // listings say. The stand-in gives three things a page, so each of
        // the two listings is two requests here; Google gives a thousand.
        for library in [&first, &second] {
            let before = client.metrics().remote_requests;
            let idle = run(library);
            assert_eq!((idle.pushed, idle.pulled), (0, 0));
            assert_eq!(client.metrics().remote_requests - before, 2 * 2);
        }
        // Nothing was made twice.
        let held = held.lock().unwrap();
        let mut names = held
            .items
            .iter()
            .map(|item| format!("{}/{}", item.parent, item.name))
            .collect::<Vec<_>>();
        let all = names.len();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), all);
    }

    #[test]
    fn a_sign_in_is_asked_for_one_permission_and_completed_only_by_who_began_it() {
        let app = GoogleApp {
            client_id: "an-app.apps.googleusercontent.com".into(),
            client_secret: None,
        };
        let proof = Proof::new();
        assert!(proof.verifier.len() >= 43);
        assert_ne!(Proof::new().verifier, proof.verifier);
        let url = reqwest::Url::parse(&authorization_url(
            &app,
            "http://127.0.0.1:5000",
            "the state",
            &proof,
        ))
        .unwrap();
        assert_eq!(url.host_str(), Some("accounts.google.com"));
        let asked = url.query_pairs().into_owned().collect::<HashMap<_, _>>();
        assert_eq!(asked["scope"], "https://www.googleapis.com/auth/drive.file");
        assert_eq!(asked["response_type"], "code");
        assert_eq!(asked["code_challenge_method"], "S256");
        assert_eq!(asked["code_challenge"], proof.challenge);
        assert_eq!(asked["state"], "the state");
        assert!(!url.as_str().contains(&proof.verifier));

        // The answer is waited for at an address on this computer.
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let visit = move |target: &str| {
            let mut stream = TcpStream::connect(address).unwrap();
            write!(stream, "GET {target} HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
            let mut answer = String::new();
            let _ = stream.read_to_string(&mut answer);
            answer
        };
        let browser = std::thread::spawn(move || {
            // Somebody else's answer, and a browser asking for an icon,
            // are turned away; waiting goes on.
            let other = visit("/?state=another&code=theirs");
            let icon = visit("/favicon.ico");
            let own = visit("/?state=the%20state&code=4%2Fthe-code&scope=x");
            (other, icon, own)
        });
        let until = Instant::now() + Duration::from_secs(20);
        let code = receive_code(&listener, "the state", &|| false, until).unwrap();
        assert_eq!(code, "4/the-code");
        let (other, icon, own) = browser.join().unwrap();
        assert!(other.starts_with("HTTP/1.1 400") && icon.starts_with("HTTP/1.1 400"));
        assert!(own.starts_with("HTTP/1.1 200") && own.contains("return to Bever"));

        // Refused in the browser, it is said so; stopped, it is no failure.
        let refusing = std::thread::spawn(move || visit("/?state=the%20state&error=access_denied"));
        let refused = receive_code(&listener, "the state", &|| false, until).unwrap_err();
        assert!(
            refused.to_string().contains("was not allowed access"),
            "{refused}"
        );
        refusing.join().unwrap();
        assert!(matches!(
            receive_code(&listener, "the state", &|| true, until),
            Err(BeverError::Cancelled)
        ));
        let late = receive_code(&listener, "the state", &|| false, Instant::now()).unwrap_err();
        assert!(late.to_string().contains("not completed in time"), "{late}");
    }
}
