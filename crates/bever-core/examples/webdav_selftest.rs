//! Opt-in end-to-end check of synchronization against a real WebDAV server.
//!
//! ```sh
//! set BEVER_WEBDAV_ADDRESS=https://your.server/remote.php/dav/files/you/
//! set BEVER_WEBDAV_USER=you
//! set BEVER_WEBDAV_PASSWORD=an app password
//! cargo run --release -p bever-core --example webdav_selftest
//! ```
//!
//! Everything happens in a new folder at that address named
//! `Bever-selftest-<random>`, which is deleted at the end; nothing else at
//! the server is read or written but the listing of the top folder, to see
//! that the sign-in is taken. Local data lives in temporary directories.
//! Neither the password nor the address nor any note content is printed.
//! What is tested is in `selftest/mod.rs`, and is the same for every
//! storage service.
use std::env;

use bever_core::{
    webdav::{WebDavClient, WebDavCredentials},
    BeverError, Result,
};

#[path = "selftest/mod.rs"]
mod selftest;

fn credentials() -> Result<WebDavCredentials> {
    let said = |name: &str| {
        env::var(name)
            .ok()
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| {
                BeverError::Invalid(format!("set {name} first; see the top of this file"))
            })
    };
    Ok(WebDavCredentials {
        address: said("BEVER_WEBDAV_ADDRESS")?,
        user: said("BEVER_WEBDAV_USER")?,
        password: said("BEVER_WEBDAV_PASSWORD")?,
    })
}

impl selftest::Storage for WebDavClient {
    fn remove_folder(&self, path: &str) -> Result<()> {
        self.delete_folder_recursive(path)
    }
}

fn main() -> Result<()> {
    let client = WebDavClient::new(credentials()?)?;
    client.check()?;
    println!("The server took the sign-in.");
    selftest::run_in_a_folder_of_its_own(&client)
}
