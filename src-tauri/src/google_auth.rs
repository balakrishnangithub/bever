//! Signing in to Google Drive. Once signed in, Google Drive is one of the
//! library's storages (`storage.rs`); what is here is its sign-in alone.
//!
//! Google is asked in the browser, where the person is signed in already,
//! and never in a page of Bever's own. On a computer Google answers at an
//! address on that computer, which is listened at before the browser is
//! opened; on Android it answers with a link that opens Bever. Either way
//! the answer is taken only with the word that was sent along (`state`),
//! and is of use only with a proof that never left the device (PKCE). What
//! stays of the sign-in is kept in the credential vault of the system.
#[cfg(not(target_os = "android"))]
use std::{
    net::TcpListener,
    sync::{atomic::Ordering, Arc},
    time::{Duration, Instant},
};

#[cfg(target_os = "android")]
use bever_core::Library;
use bever_core::{
    error::{BeverError, Result as BeverResult},
    gdrive::{self, authorization_url, complete_sign_in, Proof},
};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

#[cfg(not(target_os = "android"))]
use crate::AppState;
use crate::{
    blocking,
    storage::{self, StorageStatus},
};

/// How long a sign-in that was begun in the browser is waited for.
#[cfg(not(target_os = "android"))]
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);
/// The settings a sign-in that is under way on Android is kept in, until
/// Google's answer opens Bever again.
#[cfg(target_os = "android")]
const STATE: &str = "google_oauth_state";
#[cfg(target_os = "android")]
const VERIFIER: &str = "google_oauth_verifier";

fn open_browser(app: &AppHandle, address: &str) -> BeverResult<()> {
    app.opener()
        .open_url(address, None::<&str>)
        .map_err(|error| {
            BeverError::Invalid(format!(
                "cannot open the browser for the sign-in to Google: {error}"
            ))
        })
}

/// Opens the browser for the sign-in and waits for Google's answer.
/// Returns the storage, whose folder is still to be chosen. Ends early
/// when [`cancel_google_connect`] is called.
#[cfg(not(target_os = "android"))]
#[tauri::command]
pub(crate) async fn connect_google_drive(app: AppHandle) -> Result<Option<StorageStatus>, String> {
    let cancelled = Arc::clone(&AppState::of(&app).oauth_cancelled);
    blocking(&app, move |app, state| {
        if storage::gdrive_stand_in().is_some() {
            return storage::add_google_drive(&state.library, None).map(Some);
        }
        cancelled.store(false, Ordering::SeqCst);
        let google = gdrive::app()?;
        // Any port that is free: Google takes every one of this computer's
        // for a desktop application.
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let redirect = format!("http://127.0.0.1:{}", listener.local_addr()?.port());
        let (proof, expected) = (Proof::new(), uuid::Uuid::new_v4().to_string());
        open_browser(
            app,
            &authorization_url(&google, &redirect, &expected, &proof),
        )?;
        let code = gdrive::receive_code(
            &listener,
            &expected,
            &|| cancelled.load(Ordering::SeqCst),
            Instant::now() + SIGN_IN_TIMEOUT,
        )?;
        let kept = complete_sign_in(&google, &code, &proof, &redirect)?;
        storage::add_google_drive(&state.library, Some(&kept)).map(Some)
    })
    .await
}

/// Opens the browser for the sign-in. Google's answer opens Bever again,
/// and the storage is then announced by an event (`android_oauth.rs`).
#[cfg(target_os = "android")]
#[tauri::command]
pub(crate) async fn connect_google_drive(app: AppHandle) -> Result<Option<StorageStatus>, String> {
    blocking(&app, |app, state| {
        let google = gdrive::app()?;
        let (proof, expected) = (Proof::new(), uuid::Uuid::new_v4().to_string());
        state.library.set_setting(STATE, &expected)?;
        state.library.set_setting(VERIFIER, &proof.verifier)?;
        let address = authorization_url(&google, gdrive::ANDROID_REDIRECT, &expected, &proof);
        if let Err(error) = open_browser(app, &address) {
            forget_attempt(&state.library);
            return Err(error);
        }
        Ok(None)
    })
    .await
}

/// Abandons a sign-in that is still waiting for Google's answer.
#[tauri::command]
pub(crate) async fn cancel_google_connect(app: AppHandle) -> Result<(), String> {
    blocking(&app, |_, state| {
        #[cfg(not(target_os = "android"))]
        state
            .oauth_cancelled
            .store(true, std::sync::atomic::Ordering::SeqCst);
        #[cfg(target_os = "android")]
        forget_attempt(&state.library);
        Ok(())
    })
    .await
}

#[cfg(target_os = "android")]
fn forget_attempt(library: &Library) {
    let _ = library.set_setting(STATE, "");
    let _ = library.set_setting(VERIFIER, "");
}

/// Whether a link that opened Bever is Google's answer to a sign-in.
#[cfg(target_os = "android")]
pub(crate) fn is_answer(url: &url::Url) -> bool {
    gdrive::ANDROID_REDIRECT
        .split_once(':')
        .is_some_and(|(scheme, path)| url.scheme() == scheme && url.path() == path)
}

/// Completes the sign-in that Google's answer belongs to. `None` when no
/// sign-in is waiting: a link may be delivered twice, and once it was
/// taken it must not be taken again.
#[cfg(target_os = "android")]
pub(crate) fn complete(library: &Library, url: &url::Url) -> BeverResult<Option<StorageStatus>> {
    let waiting = |key: &str| -> BeverResult<Option<String>> {
        Ok(library.setting(key)?.filter(|value| !value.is_empty()))
    };
    let (Some(expected), Some(verifier)) = (waiting(STATE)?, waiting(VERIFIER)?) else {
        return Ok(None);
    };
    let answer = url
        .query_pairs()
        .into_owned()
        .collect::<std::collections::HashMap<_, _>>();
    if answer.get("state") != Some(&expected) {
        return Err(BeverError::Invalid(
            "Google's answer does not belong to the sign-in that was begun; try again".into(),
        ));
    }
    forget_attempt(library);
    let Some(code) = answer.get("code") else {
        return Err(BeverError::Invalid(
            match answer.get("error").map(String::as_str) {
                Some("access_denied") => "Bever was not allowed access to Google Drive".into(),
                other => format!(
                    "Google did not complete the sign-in ({})",
                    other.unwrap_or("no reason given")
                ),
            },
        ));
    };
    let proof = Proof {
        verifier,
        challenge: String::new(),
    };
    let kept = complete_sign_in(&gdrive::app()?, code, &proof, gdrive::ANDROID_REDIRECT)?;
    storage::add_google_drive(library, Some(&kept)).map(Some)
}
