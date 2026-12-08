//! Sign-ins that come back to Bever by a link, on Android.
//!
//! Android cannot use the desktop loopback listener. pCloud returns to the
//! `bever://oauth/pcloud` deep link, with implicit-grant credentials in the
//! URL fragment; Google returns to a link of the application's own name,
//! with a code (`google_auth.rs`). Callback URLs and tokens are never
//! logged or emitted.
use bever_core::{
    error::{BeverError, Result as BeverResult},
    Library,
};
use tauri::{App, AppHandle, Emitter};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;
use url::Url;

use crate::{
    pcloud_auth::{
        parse_loopback_credentials, pcloud_authorization_url, pcloud_callback_parameters,
        pcloud_status_inner, save_credentials, status_for_saved_credentials, PCloudStatus,
    },
    AppState,
};

pub fn begin(app: &AppHandle, library: &Library) -> BeverResult<PCloudStatus> {
    let expected_state = uuid::Uuid::new_v4().to_string();
    library.set_setting("pcloud_oauth_state", &expected_state)?;
    let authorization =
        pcloud_authorization_url(&expected_state, bever_core::pcloud::MOBILE_REDIRECT_URI);
    if let Err(error) = app.opener().open_url(authorization.as_str(), None::<&str>) {
        let _ = library.set_setting("pcloud_oauth_state", "");
        return Err(BeverError::Invalid(format!(
            "cannot open the browser for pCloud authorization: {error}"
        )));
    }
    pcloud_status_inner(library)
}

pub fn register(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    // Register first so a warm callback cannot race with cold-link retrieval.
    app.deep_link().on_open_url(move |event| {
        for url in event.urls() {
            dispatch(handle.clone(), url);
        }
    });
    if let Some(urls) = app.deep_link().get_current()? {
        for url in urls {
            dispatch(app.handle().clone(), url);
        }
    }
    Ok(())
}

fn dispatch(app: AppHandle, url: Url) {
    if crate::google_auth::is_answer(&url) {
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let library = &AppState::of(&app).library;
            match crate::google_auth::complete(library, &url) {
                Ok(Some(storage)) => {
                    let _ = app.emit("bever:storage-added", &storage);
                }
                Ok(None) => {}
                Err(error) => {
                    let _ = app.emit("bever:storage-error", error.to_string());
                }
            }
        });
        return;
    }
    let _ = tauri::async_runtime::spawn_blocking(move || match complete(&app, &url) {
        Ok(Some(status)) => {
            let _ = app.emit("bever:pcloud-status", &status);
        }
        Ok(None) => {}
        Err(error) => {
            let _ = app.emit("bever:pcloud-error", error.to_string());
        }
    });
}

fn complete(app: &AppHandle, url: &Url) -> BeverResult<Option<PCloudStatus>> {
    let library = &AppState::of(app).library;
    let Some(expected_state) = library
        .setting("pcloud_oauth_state")?
        .filter(|state| !state.is_empty())
    else {
        // A cold link may be delivered twice. Once consumed, it must not be
        // allowed to overwrite newer credentials or report a stale error.
        return Ok(None);
    };
    let parameters = pcloud_callback_parameters(url)?;
    let credentials = parse_loopback_credentials(&parameters, &expected_state)?;
    save_credentials(library, &credentials, None)?;
    Ok(Some(status_for_saved_credentials(&credentials, None)))
}
