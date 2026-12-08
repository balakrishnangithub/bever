# Security policy

Bever handles private notes, attachments, and cloud access tokens. Please do not disclose a suspected vulnerability in a public issue or attach private note exports to a report.

Report it privately through the repository's **Security** tab (**Report a vulnerability**). If that option is not offered, open an issue that only asks for a private contact, without any detail of the problem. In the report, include the affected version, reproduction steps, impact, and a minimal synthetic example. Remove all personal note content and credentials.

## How notes are contained

Notes are untrusted input: they come from imported files and from other devices.

- Scripts in notes do not run. The content security policy allows no inline or remote script, and the editor keeps only the elements and attributes it knows.
- The part of the application that displays notes cannot name a file to read or write. Files are chosen in system dialogs opened by the native side.
- Importing from the Evernote application reads the folder in which Evernote keeps an account, which the native side finds by itself; the interface chooses only among the notebooks found there. The files are opened for reading only, and what Evernote keeps for signing in is not looked at.
- Links open only `http`, `https`, `mailto`, and `tel` addresses, in the system's own applications.
- Attachments are served to the interface by content hash only, with headers that prevent them from being executed.
- Images hosted on other websites are not requested unless you ask. Requesting one tells that website your network address and that the note was opened.
- A web clipping is shown with the layout of the page it came from. Its markup is rebuilt from known elements and attributes before it is drawn, without scripts, forms, or embedded pages, and it is drawn in a sandboxed frame.

## Credential safety

- pCloud access tokens are kept in the operating system credential vault, and are sent only to pCloud's API hosts, in a request header.
- The password of a WebDAV storage is kept in the same vault, under a name of its own, and is sent only to the server whose address was given, in a request header (HTTP Basic). The address must begin with `https://`; `http://` is taken only for a device on the local network, and a certificate that cannot be checked is not accepted. Use a password made for programs (an "app password") where the server offers one: it can be withdrawn there without changing your own.
- What stays of a sign-in to Google is kept in the same vault, and is sent only to Google, in the body of the request that asks for a token; the tokens for requests are kept in memory and sent only to Google's API, in a request header. Bever asks Google for access to the files and folders it made itself, and to nothing else in the Drive.
- **Remove**, beside a storage in Settings, removes its token or password from the vault. So do **Remove all data from this device** and, on Windows, the `setup.exe` uninstaller when **Delete the application data** is ticked. The MSI uninstaller leaves it.
- No secret of a server is in the application. pCloud's implicit-grant flow has none. Google gives a desktop application what it calls a client secret and says itself that such an application cannot keep one; it is in the source beside the identifier, and what is sent with it is of no use without the code that Google hands to the device that began a sign-in and the proof (PKCE) that only that device holds.
- Never commit `.env` files, ENEX files, application databases, token dumps, or the ignored `reference/` and `test-data/` directories.
- Logs, error messages, and bug reports must not contain access tokens or full note contents.

## Data-protection expectations

Local notes are stored in the current user's application-data directory, not in an application-managed encrypted vault. Device disk encryption and OS account security remain important. Transport to a storage uses HTTPS (see above for the one exception), but the remote Bever copy is not end-to-end encrypted: whoever runs the storage can read it. Evernote encrypted blocks are retained but not decrypted by Bever. The earlier versions of a note that Bever keeps before the note is changed are in the same database on the device; they go when the note is deleted for good, and with **Remove all data from this device**.

The Windows installers attached to releases are not code-signed. The Android package is signed with the developer's debug key, which is how Android knows a later version to be the same application; it is not a release key. From 1.8.0 the package is not debuggable. Verify a download against the `SHA256SUMS.txt` of its release.

## Reviews and scans

What was found when Bever was held against OWASP MASVS, which scans are run (known vulnerabilities, licences, secrets in the history, CodeQL), with their results and how to run them again, is in [docs/reviews.md](docs/reviews.md). A request is never followed from an `https` address to an `http` one.
