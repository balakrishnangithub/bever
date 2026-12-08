//! The storages this library is synchronized with: which there are, what is
//! shown of each, how each is reached, and adding and removing one.
//!
//! This is the one place that knows which storage services there are. The
//! worker, its status, stopping and the choice of a folder are handed a
//! `RemoteStore` and the name of the storage, and know no more. What a
//! service needs for its sign-in is in a module of its own (`pcloud_auth`,
//! `google_auth`), or here where it is little (WebDAV: an address, a user
//! name and a password).
use bever_core::{
    error::{BeverError, Result as BeverResult},
    gdrive::{self, GoogleDriveClient, GoogleDriveCredentials},
    sync::{
        destination::{Destination, FIRST},
        Cancel, RemoteStore,
    },
    webdav::{self, WebDavClient, WebDavCredentials},
    Library,
};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::{blocking, credentials, pcloud_auth};

pub(crate) const PCLOUD: &str = "pcloud";
pub(crate) const WEBDAV: &str = "webdav";
/// Google Drive, as a service and as the name of the one storage of it a
/// library has.
pub(crate) const GDRIVE: &str = "gdrive";

/// A storage of the library, as the interface lists it.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StorageStatus {
    pub(crate) id: String,
    service: String,
    /// What it is called: the service, and for WebDAV the server.
    pub(crate) label: String,
    /// Whose storage it is there, where that is known.
    account: Option<String>,
    /// Whether the sign-in for it is at hand on this device.
    pub(crate) connected: bool,
    /// The folder the library is kept in there, once that is settled.
    pub(crate) folder: Option<String>,
    last_sync_at: Option<i64>,
}

/// Which service a storage is. The storage a library had when it could have
/// one only is pCloud, whatever is recorded of it.
fn service(destination: &Destination) -> &str {
    if destination.id == FIRST {
        PCLOUD
    } else {
        &destination.service
    }
}

fn text<'a>(config: &'a Value, name: &str) -> &'a str {
    config.get(name).and_then(Value::as_str).unwrap_or_default()
}

/// The address of a stand-in for a WebDAV server on this computer, when a
/// test names one in `BEVER_WEBDAV_STAND_IN`. As with pCloud's, only a
/// library that is itself named by `BEVER_DATA_DIR` listens to it, and
/// while one is used no password is saved, read, removed or sent anywhere:
/// what is sent to the stand-in is the word "stand-in".
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn webdav_stand_in() -> Option<String> {
    if !crate::erase::is_other_library() {
        return None;
    }
    std::env::var("BEVER_WEBDAV_STAND_IN")
        .ok()
        .filter(|base| base.starts_with("http://127.0.0.1:"))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn webdav_stand_in() -> Option<String> {
    None
}

/// The address of a stand-in for Google Drive on this computer, when a
/// test names one in `BEVER_GDRIVE_STAND_IN`; see [`webdav_stand_in`].
/// With one, no sign-in to Google is begun, kept or sent.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub(crate) fn gdrive_stand_in() -> Option<String> {
    if !crate::erase::is_other_library() {
        return None;
    }
    std::env::var("BEVER_GDRIVE_STAND_IN")
        .ok()
        .filter(|base| base.starts_with("http://127.0.0.1:"))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub(crate) fn gdrive_stand_in() -> Option<String> {
    None
}

/// The way to Google Drive, by what stays of the sign-in; `None` when
/// this device has none.
fn gdrive_client() -> BeverResult<Option<GoogleDriveClient>> {
    if let Some(base) = gdrive_stand_in() {
        return GoogleDriveClient::stand_in(&base).map(Some);
    }
    let Some(refresh_token) = credentials::read_secret(GDRIVE)? else {
        return Ok(None);
    };
    GoogleDriveClient::new(GoogleDriveCredentials {
        app: gdrive::app()?,
        refresh_token,
    })
    .map(Some)
}

/// Makes Google Drive one of the library's storages, with what stays of a
/// sign-in that was just completed (none with a stand-in). Returns the
/// storage, whose folder is still to be chosen.
pub(crate) fn add_google_drive(
    library: &Library,
    kept: Option<&str>,
) -> BeverResult<StorageStatus> {
    if let Some(kept) = kept {
        credentials::save_secret(GDRIVE, kept)?;
        if credentials::read_secret(GDRIVE)?.as_deref() != Some(kept) {
            return Err(BeverError::Invalid(
                "secure credential storage could not retain the sign-in to Google; check your system credential manager and try again".into(),
            ));
        }
    }
    // Whose Drive it is, for what is shown of the storage. The sign-in is
    // complete without it.
    let account = gdrive_client()?
        .and_then(|client| client.user_email().ok().flatten())
        .unwrap_or_default();
    library.add_sync_destination(
        GDRIVE,
        GDRIVE,
        "Google Drive",
        &json!({ "account": account }),
    )?;
    storages_inner(library)?
        .into_iter()
        .find(|storage| storage.id == GDRIVE)
        .ok_or_else(|| BeverError::NotFound("the storage that was just added".into()))
}

/// The password a WebDAV storage is reached with, when this device has it.
fn webdav_password(id: &str, address: &str) -> BeverResult<Option<String>> {
    match webdav_stand_in() {
        Some(base) => Ok(address.starts_with(&base).then(|| "stand-in".to_owned())),
        None => credentials::read_secret(id),
    }
}

pub(crate) fn storages_inner(library: &Library) -> BeverResult<Vec<StorageStatus>> {
    let pcloud = pcloud_auth::pcloud_status_inner(library)?;
    // A connection made before storages were listed, or by a stand-in, is
    // one of the library's storages all the same.
    if pcloud.connected
        && library
            .sync_destination(FIRST)?
            .is_none_or(|known| known.service != PCLOUD)
    {
        library.add_sync_destination(FIRST, PCLOUD, "pCloud", &json!({}))?;
    }
    library
        .sync_destinations()?
        .into_iter()
        .map(|destination| {
            let (label, account, connected) = match service(&destination) {
                PCLOUD => ("pCloud".to_owned(), pcloud.email.clone(), pcloud.connected),
                WEBDAV => {
                    let user = text(&destination.config, "user");
                    (
                        destination.label.clone(),
                        (!user.is_empty()).then(|| user.to_owned()),
                        webdav_password(&destination.id, text(&destination.config, "address"))?
                            .is_some(),
                    )
                }
                GDRIVE => {
                    let account = text(&destination.config, "account");
                    (
                        "Google Drive".to_owned(),
                        (!account.is_empty()).then(|| account.to_owned()),
                        gdrive_stand_in().is_some() || credentials::read_secret(GDRIVE)?.is_some(),
                    )
                }
                other => (other.to_owned(), None, false),
            };
            Ok(StorageStatus {
                service: service(&destination).to_owned(),
                id: destination.id,
                label,
                account,
                connected,
                folder: destination.folder,
                last_sync_at: destination.last_sync_at,
            })
        })
        .collect()
}

/// The way to one of the library's storages, stopped by `cancel`.
pub(crate) fn remote_store(
    library: &Library,
    id: &str,
    cancel: Cancel,
) -> BeverResult<Box<dyn RemoteStore>> {
    let destination = library.sync_destination(id)?;
    match destination.as_ref().map(service) {
        Some(PCLOUD) => Ok(Box::new(pcloud_auth::client(library)?.stopped_by(cancel))),
        None if id == FIRST => Ok(Box::new(pcloud_auth::client(library)?.stopped_by(cancel))),
        Some(WEBDAV) => {
            let config = &destination.as_ref().expect("matched as some").config;
            let address = text(config, "address").to_owned();
            let password = webdav_password(id, &address)?.ok_or_else(|| {
                BeverError::Invalid(
                    "the password for this WebDAV storage is not on this device any more; remove the storage and add it again".into(),
                )
            })?;
            let client = WebDavClient::new(WebDavCredentials {
                address,
                user: text(config, "user").to_owned(),
                password,
            })?;
            Ok(Box::new(client.stopped_by(cancel)))
        }
        Some(GDRIVE) => {
            let client = gdrive_client()?.ok_or_else(|| {
                BeverError::Invalid(
                    "the sign-in to Google is not on this device any more; remove Google Drive and add it again".into(),
                )
            })?;
            Ok(Box::new(client.stopped_by(cancel)))
        }
        Some(other) => Err(BeverError::Invalid(format!(
            "this version of Bever does not know the storage service “{other}”"
        ))),
        None => Err(BeverError::NotFound(
            "that storage is not one of this library's".into(),
        )),
    }
}

#[tauri::command]
pub(crate) async fn storages(app: AppHandle) -> Result<Vec<StorageStatus>, String> {
    blocking(&app, |_, state| storages_inner(&state.library)).await
}

/// Makes a WebDAV folder one of the library's storages, once the server
/// has taken the sign-in: what is wrong with the address or the password
/// is said now, not by the first run. Returns the storage, whose folder is
/// still to be chosen.
#[tauri::command]
pub(crate) async fn add_webdav_storage(
    app: AppHandle,
    address: String,
    user: String,
    password: String,
) -> Result<StorageStatus, String> {
    blocking(&app, move |_, state| {
        let library = &state.library;
        let address = webdav::address(&address)?;
        let user = user.trim().to_owned();
        if user.is_empty() || password.is_empty() {
            return Err(BeverError::Invalid(
                "enter the user name and the password the server asks for".into(),
            ));
        }
        let known = library.sync_destinations()?.into_iter().any(|destination| {
            service(&destination) == WEBDAV
                && text(&destination.config, "address") == address
                && text(&destination.config, "user") == user
        });
        if known {
            return Err(BeverError::Invalid(
                "this library is synchronized with that storage already".into(),
            ));
        }
        let stand_in = webdav_stand_in();
        let password = match &stand_in {
            Some(base) if address.starts_with(base) => "stand-in".to_owned(),
            Some(_) => {
                return Err(BeverError::Invalid(
                    "a stand-in for WebDAV is in use, and this is another address".into(),
                ))
            }
            None => password,
        };
        WebDavClient::new(WebDavCredentials {
            address: address.clone(),
            user: user.clone(),
            password: password.clone(),
        })?
        .check()?;

        let id = format!("{WEBDAV}-{}", &uuid::Uuid::new_v4().simple().to_string()[..12]);
        if stand_in.is_none() {
            credentials::save_secret(&id, &password)?;
            if credentials::read_secret(&id)?.as_deref() != Some(password.as_str()) {
                return Err(BeverError::Invalid(
                    "secure credential storage could not retain the password; check your system credential manager and try again".into(),
                ));
            }
        }
        let server = url::Url::parse(&address)
            .ok()
            .and_then(|url| url.host_str().map(str::to_owned))
            .unwrap_or_else(|| "WebDAV".to_owned());
        library.add_sync_destination(
            &id,
            WEBDAV,
            &server,
            &json!({ "address": address, "user": user }),
        )?;
        storages_inner(library)?
            .into_iter()
            .find(|storage| storage.id == id)
            .ok_or_else(|| BeverError::NotFound("the storage that was just added".into()))
    })
    .await
}

/// Stops synchronizing with a storage. What this device knows of it is
/// forgotten, and its sign-in with it; nothing is changed at the storage,
/// and no note on this device.
#[tauri::command]
pub(crate) async fn remove_storage(
    app: AppHandle,
    id: String,
) -> Result<Vec<StorageStatus>, String> {
    blocking(&app, move |_, state| {
        if state.sync.is_running() {
            return Err(BeverError::Invalid(
                "stop the synchronization first, or wait until it has finished".into(),
            ));
        }
        let library = &state.library;
        let Some(destination) = library.sync_destination(&id)? else {
            return storages_inner(library);
        };
        match service(&destination) {
            PCLOUD => pcloud_auth::forget(library)?,
            WEBDAV if webdav_stand_in().is_none() => credentials::delete_secret(&id)?,
            GDRIVE if gdrive_stand_in().is_none() => credentials::delete_secret(GDRIVE)?,
            _ => {}
        }
        library.remove_sync_destination(&id)?;
        storages_inner(library)
    })
    .await
}

/// Removes the sign-ins of the library's storages from this device, for
/// when the library itself is removed. Those of a stand-in were never kept.
/// Android removes an application's data itself, and does not ask for this.
#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
pub(crate) fn forget_sign_ins(destinations: &[Destination]) -> BeverResult<()> {
    for destination in destinations {
        match service(destination) {
            WEBDAV if webdav_stand_in().is_none() => credentials::delete_secret(&destination.id)?,
            GDRIVE if gdrive_stand_in().is_none() => credentials::delete_secret(GDRIVE)?,
            _ => {}
        }
    }
    Ok(())
}
