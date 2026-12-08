//! Opt-in end-to-end check of synchronization against a real Google Drive.
//!
//! ```sh
//! cargo run --release -p bever-core --example gdrive_selftest
//! ```
//!
//! It opens the browser for the sign-in to Google, as the application
//! does, with the registration the application has, and asks for the one
//! permission the application asks for: the files and folders it makes
//! itself. What stays of the sign-in is kept in memory for the run and
//! nowhere else. Everything happens in a new folder at the top of the
//! Drive named `Bever-selftest-<random>`, which is deleted at the end;
//! nothing else in the Drive can be seen with that permission. Local data
//! lives in temporary directories. Neither the account nor any token nor
//! any note content is printed. What is tested is in `selftest/mod.rs`,
//! and is the same for every storage service.
//!
//! `BEVER_GOOGLE_WITHOUT_WORD=1` completes the sign-in without what Google
//! calls the client secret, to see whether Google asks for it, and stops
//! there.
use std::{
    env,
    net::TcpListener,
    process::Command,
    time::{Duration, Instant},
};

use bever_core::{
    gdrive::{
        self, authorization_url, complete_sign_in, receive_code, GoogleDriveClient,
        GoogleDriveCredentials, Proof,
    },
    BeverError, Result,
};

#[path = "selftest/mod.rs"]
mod selftest;

impl selftest::Storage for GoogleDriveClient {
    fn remove_folder(&self, path: &str) -> Result<()> {
        self.delete_folder_recursive(path)
    }
}

/// Opens an address in the browser of this computer.
fn open_browser(address: &str) -> Result<()> {
    let opened = if cfg!(target_os = "windows") {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", address])
            .status()
    } else if cfg!(target_os = "macos") {
        Command::new("open").arg(address).status()
    } else {
        Command::new("xdg-open").arg(address).status()
    };
    match opened {
        Ok(status) if status.success() => Ok(()),
        _ => Err(BeverError::Invalid(
            "the browser could not be opened for the sign-in".into(),
        )),
    }
}

fn main() -> Result<()> {
    let mut app = gdrive::app()?;
    let without = env::var("BEVER_GOOGLE_WITHOUT_WORD").is_ok_and(|value| value == "1");
    if without {
        app.client_secret = None;
        println!("Completing the sign-in without what Google calls the client secret.");
    }
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let redirect = format!("http://127.0.0.1:{}", listener.local_addr()?.port());
    let (proof, state) = (Proof::new(), uuid::Uuid::new_v4().to_string());
    open_browser(&authorization_url(&app, &redirect, &state, &proof))?;
    println!("The browser was opened for the sign-in to Google. Allow Bever there; this waits five minutes.");
    let code = receive_code(
        &listener,
        &state,
        &|| false,
        Instant::now() + Duration::from_secs(300),
    )?;
    println!("Google answered.");
    let refresh_token = complete_sign_in(&app, &code, &proof, &redirect)?;
    println!("The sign-in is complete.");
    if without {
        return Ok(());
    }
    let client = GoogleDriveClient::new(GoogleDriveCredentials { app, refresh_token })?;
    println!(
        "The account is {}.",
        if client.user_email()?.is_some() {
            "told"
        } else {
            "not told"
        }
    );
    selftest::run_in_a_folder_of_its_own(&client)
}
