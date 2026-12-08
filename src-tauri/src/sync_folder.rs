//! Where this library is kept at one of its storages: looking at the
//! folders there, and choosing one. What a folder is, and what choosing one
//! does to the library, is the core's (`sync::folder`); nothing here knows
//! which storage service it is.
use bever_core::{
    error::BeverError,
    sync::{
        folder::{choose, look, Choice, FolderView},
        Cancel,
    },
};
use tauri::AppHandle;

use crate::{
    blocking,
    storage::{remote_store, storages_inner, StorageStatus},
};

/// What is in a folder of a storage; `/` is its top.
#[tauri::command]
pub(crate) async fn look_at_sync_folder(
    app: AppHandle,
    storage: String,
    path: String,
) -> Result<FolderView, String> {
    blocking(&app, move |_, state| {
        let remote = remote_store(&state.library, &storage, Cancel::new())?;
        look(&state.library, &*remote, &storage, &path)
    })
    .await
}

/// Settles the folder this library is kept in at a storage: one made for
/// it, or one that holds a library already.
#[tauri::command]
pub(crate) async fn choose_sync_folder(
    app: AppHandle,
    storage: String,
    path: String,
    existing: bool,
) -> Result<Vec<StorageStatus>, String> {
    blocking(&app, move |_, state| {
        // A run works in the folder it began in, with what the library
        // knows of that folder.
        if state.sync.is_running() {
            return Err(BeverError::Invalid(
                "stop the synchronization first, or wait until it has finished".into(),
            ));
        }
        let remote = remote_store(&state.library, &storage, Cancel::new())?;
        let choice = if existing {
            Choice::Existing
        } else {
            Choice::New
        };
        choose(&state.library, &*remote, &storage, &path, choice)?;
        storages_inner(&state.library)
    })
    .await
}
