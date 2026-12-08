//! Platform-native persistence for what signs in to a storage: pCloud's
//! access token, and the password of each WebDAV storage. Each is kept
//! under a name of its own; pCloud's under the one it always had.
use bever_core::error::{BeverError, Result};

const KEYRING_SERVICE: &str = "io.github.balakrishnangithub.bever";
const PCLOUD: &str = "pcloud";

#[cfg(not(target_os = "android"))]
mod platform {
    use super::*;

    fn entry(name: &str) -> Result<keyring::Entry> {
        keyring::Entry::new(KEYRING_SERVICE, name).map_err(storage_error)
    }

    fn storage_error(error: keyring::Error) -> BeverError {
        BeverError::Invalid(format!("secure credential storage: {error}"))
    }

    pub fn save_secret(name: &str, secret: &str) -> Result<()> {
        entry(name)?.set_password(secret).map_err(storage_error)
    }

    pub fn read_secret(name: &str) -> Result<Option<String>> {
        match entry(name)?.get_password() {
            Ok(secret) if !secret.trim().is_empty() => Ok(Some(secret)),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(storage_error(error)),
        }
    }

    pub fn delete_secret(name: &str) -> Result<()> {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(storage_error(error)),
        }
    }
}

#[cfg(target_os = "android")]
mod platform {
    use std::collections::HashMap;

    use android_native_keyring_store::Store;
    use keyring_core::api::CredentialStoreApi;

    use super::*;

    fn entry(name: &str) -> Result<keyring_core::Entry> {
        let store = Store::new_with_configuration(&HashMap::from([("name", KEYRING_SERVICE)]))
            .map_err(storage_error)?;
        store
            .build(KEYRING_SERVICE, name, None)
            .map_err(storage_error)
    }

    fn storage_error(error: keyring_core::Error) -> BeverError {
        BeverError::Invalid(format!("Android Keystore credential storage: {error}"))
    }

    pub fn save_secret(name: &str, secret: &str) -> Result<()> {
        entry(name)?.set_password(secret).map_err(storage_error)
    }

    pub fn read_secret(name: &str) -> Result<Option<String>> {
        match entry(name)?.get_password() {
            Ok(secret) if !secret.trim().is_empty() => Ok(Some(secret)),
            Ok(_) | Err(keyring_core::Error::NoEntry) => Ok(None),
            Err(error) => Err(storage_error(error)),
        }
    }

    pub fn delete_secret(name: &str) -> Result<()> {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
            Err(error) => Err(storage_error(error)),
        }
    }
}

pub use platform::{delete_secret, read_secret, save_secret};

pub fn save_access_token(token: &str) -> Result<()> {
    save_secret(PCLOUD, token)
}

pub fn read_access_token() -> Result<Option<String>> {
    read_secret(PCLOUD)
}

pub fn delete_access_token() -> Result<()> {
    delete_secret(PCLOUD)
}
