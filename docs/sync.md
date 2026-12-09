# Synchronization

Bever synchronizes a library with file storage of your own: pCloud, Google Drive, or a folder at a server that offers WebDAV (Nextcloud, ownCloud, Koofr, a Synology or QNAP device, and many others). It uses the storage as storage. It does not deploy compute, a database, or an API service there.

A library can be kept in several storages at once; see [Several storages](#several-storages).

## Remote layout

```text
/Bever/                  the folder chosen for the library; this is its name unless another is given
  library.json           says that the folder holds a library, and which
  metadata.json          stacks, notebooks, tags, shortcuts, and their deletions
  wanted.json            attachments a device could not receive whole, asked for again (only when there are any)
  salted/<sha256>        an attachment the storage does not give back from blobs/, with 16 other bytes in front (only when there are any)
  items/
    note-<uuid>.json     one note, or the record of its deletion
  blobs/
    <sha256>             one attachment's bytes
```

A note envelope holds the note's ID, a revision that only grows, the update time, the device that wrote it, a deletion flag, and the note itself unless it is deleted. It also describes the notebook the note is in, and that notebook's stack, so that a note can be filed before the notebook list that names its notebook has arrived. Attachment bytes are separate files named by their SHA-256, so an attachment shared by several notes is stored once.

A listing of a folder gives, for every file, something that stands for its content: pCloud a number, Google Drive a checksum, a WebDAV server the file's entity tag. The library keeps what it last saw for each envelope and for the metadata, so listing the two folders is enough to tell what changed: nothing is downloaded to find out.

The layout is the same in every storage, whichever service it is. A folder written by one version of Bever is read by the others from 1.0.0 on, which ignore what they do not know (`library.json`, `wanted.json`, `salted`).

## Several storages

A library can be kept in more than one storage: pCloud and Google Drive, a WebDAV server beside either, or two servers. **Each holds the whole library, in the layout above, and none is the first among them.** A device synchronizes with any of them, or with several; devices need not use the same ones.

- **Sync now** goes to each storage of the device in turn, in the order they were added. What one storage brings is given to the next ones by the same or the next run, so a device that uses two storages keeps both the same, and carries changes from the devices that use only the one to those that use only the other.
- **A storage that fails does not keep the others from being synchronized.** The run says which storage failed and why, and that the others were synchronized. What the failed one missed, it is given by the next run.
- **What a device knows is kept by storage**: the folder the library is in there, which library that folder said it holds, what was last seen of each note and of the notebook list, and when it was last synchronized with. A note counts as changed for a storage when it is not what that storage was last known to have, whatever the other storages have.
- **A note is sent to a storage once**, and a storage is not sent what it has: a note received from one storage is recognised in the other by its content, without a second copy, a conflict, or an upload.
- **A deletion is told to every storage.** It is remembered until each has been told, so that a storage that was not reachable at the time does not bring the note back.
- **Removing a storage** (Settings → **Remove**) makes the device forget it and its sign-in. Nothing is removed there, and no note on the device. Added again, with its folder chosen as an existing library, the two are brought together as when a library is joined.

What this is, and is not: two storages are two whole copies of the library, each usable by itself, so that one that is lost, closed or unreachable takes nothing with it. They are made the same by the devices that use both, when those synchronize; there is nothing that copies from one storage to the other without a device. And it is no substitute for exports or backups: a note deleted on a device is deleted in every storage.

## Where a library is kept

At a storage, a library is kept in one folder, and a folder holds one library. One account can therefore hold several: two people who share an account, or one person with two libraries, each in a folder of its own. Nothing of one is read or written by the devices of another, attachments included.

The folder is chosen once on each device for each storage, in Settings, after the storage is added:

- **Start a new library.** A folder is made where it is told, named `Bever` unless another name is given, and `Bever 2` is offered where `Bever` is taken. The folder must be new or empty: a library is not started among other things, nor in or under the name of a folder that holds a library. The folder is marked at once, before anything is synchronized, so that no second library can be started in it meanwhile. The next run uploads every note of the device.
- **Join an existing library.** The folder of a library is opened and chosen. Its notes come to the device, and the notes of the device are added to it. A device that has notes of its own is asked first, because two libraries become one and stay one: a note that both have, and have differently, is kept twice, as a conflict copy, since neither is known to be the later; and a note the library had deleted that the device still has stays.

The chooser shows the folders of the account one level at a time. Where libraries are kept unless told otherwise (`/Bever`) is looked at first, and a library found there is offered: the device that is set up is most often another device of that library.

### How a library is told from another

A folder that holds a library has a small file, `library.json`, with an identifier made when the library was first kept there. A device remembers the identifier of the library it synchronizes with. At the beginning of every run the folder is listed, which a run does anyway, and:

- the file is there and is the one last seen: the run goes on. The listing gives what stands for the file's content, so this costs no request;
- the file changed: it is read, once. If it names the same library, the run goes on; if it names another, the run stops and says so;
- the file is gone, or the folder is: the run stops and says so. **A folder that is gone is not made again.** What a device knows of the storage (which notes are there, and as what) is true of one library only. An empty folder in place of the one that was there would be taken for the library with all its notes already in it, and nothing would be uploaded; another library in its place would be merged with this one.

A run that stops for one of these changes nothing on either side. The folder is then chosen again in Settings: as an existing library if it was moved or renamed, as a new one if it was removed.

Choosing a folder as an existing library when it holds the library the device already synchronizes with (it was moved, or renamed) keeps what the device knows: the next run transfers nothing but what changed. Choosing any other folder forgets it, because it is true of the other library: every note is then compared with what is there, or uploaded. Nothing is ever removed from the folder that is left.

A library that was synchronized before folders could be chosen (1.0.0 to 1.5.0) is kept in `/Bever` and stays there without being asked anything. Its folder has no `library.json`; the first run of a later version writes one, last, and the other devices learn the identifier from it. Earlier versions ignore the file.

The folder, and the identifier of its library, are kept on the device with the storage they belong to. They are not synchronized.

## Connection

### pCloud

Desktop OAuth uses pCloud's implicit token grant with `http://127.0.0.1:53682/` as its redirect. The native listener is bound before the browser opens, so a fast authorization cannot arrive before it is ready. A loopback web page converts the URL fragment into a local callback; the native process accepts it only from that page's own origin and only with the expected OAuth state. A request with the wrong state is refused and the sign-in keeps waiting. A sign-in that is not completed can be cancelled, and otherwise ends after five minutes.

The returned API hostname selects the account's region, with `locationid` as a fallback. Once the token is stored, the application shows the connected state immediately; an optional profile request is not required for synchronization. The pCloud console must enable implicit grant for this flow. Manual token entry is available where loopback OAuth is unsuitable, and validates the token with `userinfo` before saving it.

Android uses the native `bever://oauth/pcloud` deep link instead of a loopback server. Do not add this custom-scheme URI to the pCloud console; the supplied application configuration was observed to redirect to the native Android app without that registration, while the console accepted only HTTPS and local HTTP redirects. Implicit grant must remain enabled. Warm and cold callbacks are handled natively, query and fragment parameters are decoded, and the destination and OAuth state are validated. Already-consumed callbacks are ignored.

Only `api.pcloud.com` and `eapi.pcloud.com` are accepted as API hosts. Download hosts must be pCloud subdomains.

The access token is kept in the operating system credential vault (Keystore-backed encrypted preferences on Android), not in the notes database. It is sent in an `Authorization` header. Addresses are removed from network error messages before they are shown or logged, and a token that pCloud rejects produces a request to reconnect.

### Google Drive

**Settings & sync → Add Google Drive** opens Google's own page in the browser, where the account is chosen and Bever is allowed its permission. No page of Bever's asks for a Google password.

- **One permission is asked for**, `drive.file`: to see and change the files and folders that Bever itself made in the Drive. Nothing else in the Drive is shown to Bever, so it can neither list nor read nor change it. This is the narrowest permission Google has for storing files, and the reason Google asks for no review of the application.
- **What that means for folders.** The chooser shows the folders Bever made, from this device or from another that signed in to the same account, and no others. A library is started in a folder Bever makes, at the top of the Drive or inside a folder it made before; a folder made by hand in Google Drive cannot be chosen. A library's folder that is moved or renamed by hand is missed by the next run, as in any storage, and is found again by choosing it as an existing library, as long as it is still inside what Bever made.
- **The sign-in.** On a computer Google answers at an address of that computer (`http://127.0.0.1`, at a port that is free), which is listened at before the browser is opened. On Android it answers with a link that opens Bever (`io.github.balakrishnangithub.bever:/oauth2redirect`). Either answer is taken only with the word that was sent along, and is of use only with a proof that never left the device (PKCE). A sign-in that is not completed can be cancelled, and otherwise ends after five minutes.
- **What is kept.** What stays of the sign-in (Google's refresh token) is kept in the operating system credential vault, not in the notes database; the tokens that requests are made with live an hour and are kept in memory only. They travel in the `Authorization` header or in the body of a request, never in an address. A sign-in that Google no longer accepts (it was withdrawn in the Google account, or lapsed) produces a request to remove Google Drive and add it again.
- **The registration.** Google knows an application by identifiers that are part of the application: one for computers and one for Android, both in `gdrive.rs`. The one for computers comes with what Google calls a client secret, which is none: Google says of every application that runs on a person's own device that it cannot keep one, and what is sent with it is of no use without the code Google hands to that device and the proof that device holds. The registration for Android names the application and the key it is signed with; a build that is signed with another key needs a registration of its own.

Files and folders are known to Google by identifiers, not by where they are, and it lets several in one place have one name. The adapter finds a folder by its name once in a run and remembers it. Where two devices made the same thing at the same moment, the folder made first and the file changed last stand for both, for every device alike, and nothing is removed.

### WebDAV

A WebDAV storage is a folder at a server, given by its address, a user name and a password. The server's own instructions give the address; for Nextcloud it is `https://<server>/remote.php/dav/files/<user>/`. Where the account signs in in two steps, the server issues a password for programs (an "app password"), and that is the one to use.

- **The address must begin with `https://`.** `http://` is taken only for a device on the local network (an address in a private range, or a name such as `nas` or `diskstation.local`), which often has no certificate a program can check; over the internet it would send the password unprotected, and is refused. A certificate that cannot be checked is not accepted: a device with a certificate of its own making is reached by `http://` on the local network, or given a certificate that can be checked.
- **The sign-in is tried before the storage is added.** A wrong address, a wrong password, or an address at which there is no folder is said then, in words, and nothing is kept.
- **The password is kept in the operating system credential vault**, under a name of its own for each storage, not in the notes database; the address and the user name are kept with the library. The password travels in the `Authorization` header of each request (HTTP Basic), never in an address.
- Bever works below the folder the address names and nowhere else at the server.

What is asked of a server is the plain part of WebDAV: `PROPFIND` with depth 1, `MKCOL`, `PUT`, `GET`. A listing's `getetag` is what stands for a file's content. Where a server answers an upload with the entity tag (Nextcloud and ownCloud do), the uploaded file is known at once; where it does not, the next run reads that note once more to see that it is its own.

## What one run does

In this order:

1. **Merge remote metadata.** Stacks, notebooks, and tags merge by ID, the most recent change winning. An item that arrives with the name of a different local item absorbs it, so two devices that each created “Inbox” end up with one. Deletions listed in the remote metadata are recorded.
2. **Apply remote notes.** Envelopes that are not the ones this library last saw are downloaded, together with any attachments this device does not have yet. A note whose notebook this device has not heard of brings the notebook with it; only a note whose notebook was deleted goes to the default notebook.
3. **Carry out recorded deletions** of stacks, notebooks, tags, and shortcuts. This comes after step 2 so that notes another device moved out of a deleted notebook are already in their new place. A note that is still in a deleted notebook exists only here and moves to the default notebook.
4. **Upload local notes** that were edited, that the remote has never seen, or that gained recognised text, each with a new revision. Their missing attachments are uploaded first. Deletions are uploaded as envelopes with the deletion flag. A note that was changed and put back as it was (_Discard changes_ does that, with the date the note had) is the note the remote already has: it is recognised by its content and not sent, unless the change itself had been sent in between.
5. **Upload the merged metadata**, if it differs from what was downloaded.

A run that is interrupted leaves both sides consistent. The next run continues from there: notes and attachments that already arrived are not transferred again.

A run is with one storage. Where the library has several, **Sync now** makes one after another, each in this order, and each is in the record of runs under its storage.

## Conflicts and deletions

- **Edited on both sides.** The remote version becomes the note. Your version is kept beside it as a separate note titled as a conflict copy. The decision is made in the same database transaction that applies the remote note, so an edit saved while its attachments were downloading is not lost.
- **Deleted on another device, edited here since the last run.** The note is kept and uploaded again, so the edit is not lost.
- **Deleted here, changed on another device since the last run.** The deletion stands and is uploaded. Deleting for good is the later, deliberate act; notes in the trash are ordinary notes and are not affected by this rule.
- **Deleted on both sides, or deleted and untouched.** The note is removed. A deletion record is uploaded once, not on every run.
- **Open in the editor while a run changes it.** Saving reports that the note changed underneath; your text is saved as a conflict copy instead of overwriting the incoming version.
- **Metadata.** A deleted notebook, stack, tag, or shortcut is removed on other devices. A shortcut is identified by what it points to, so two devices that star the same note agree.
- **Across two storages.** The rules above hold for each storage by itself. A note that was changed through one storage and deleted through another, by devices that had not heard of each other's doing, is deleted: the device that uses both tells the deletion to the storage that has the change.

Changing a note's date to an earlier one is an edit like any other and is uploaded.

## Transfers

- Up to four transfers run at a time. Database writes and progress stay on one thread.
- Attachments are uploaded from, and downloaded into, the attachment store as streams. A downloaded attachment is accepted only if its bytes hash to the SHA-256 it was requested by.
- Each request has its own time limit, scaled to the size of the transfer, so a large attachment is not cut off.
- A request that does not complete is made again: when the connection is lost, when the storage does not answer in time, when it answers that it is being asked too much (HTTP 429, or pCloud's result codes from 4000 to 4999), or with a fault of its own; and when a WebDAV server says that it does not have a file it has just listed, as one may that keeps its files in several places. It is made up to five more times, after 1, 3, 9, 27 and 60 seconds. That is a minute and a half in all: long enough for a connection to come back after a device wakes or a router restarts, so that a run of hours is not lost to a gap of seconds. Errors that asking again cannot fix, such as a rejected token or a full account, stop the run with a message.
- A connection that has carried nothing for 30 seconds is probed, so that one whose other end is gone is found out instead of being waited on.
- A note whose attachment cannot be read on this device is held back, and the other notes go. The file may be missing; another program may hold it; or the security software of the device may withhold it. The run says which note and which attachment, and why, and the next run tries again. See [When a file cannot be read](#when-a-file-cannot-be-read).
- Note bodies are handled 32 at a time, which bounds memory however large the library is.

## Requests

A storage service limits how often it is asked, and every request costs a round trip, so a run makes as few as it can. The application shows the count after each run. The numbers below are for one storage; a device with several makes them for each.

| What a run does                                     | Requests |
| --------------------------------------------------- | -------- |
| Nothing: no change on either side                   | 2        |
| Uploads one edited note of text                     | 3        |
| Downloads one changed note                          | 4        |
| Uploads a note with a new attachment                | 5        |
| A change to notebooks, tags, or shortcuts, uploaded | 2 more   |
| The same, downloaded                                | 2 more   |
| The first run in a folder that names no library yet | 1 more   |
| The first run after another device named it         | 2 more   |

- **Two listings open every run**: of the library's folder, which shows whether the metadata changed, and of the notes, which shows which notes did. A run with nothing to do ends there, without loading a note.
- **Folders are made only when the listing shows them missing**, which is the first run.
- **Which library the folder holds is read from the same listing**: the file that says so is downloaded only when it is not the one last seen.
- **Notes are uploaded together**: the 32 of a batch go in one request, or in a few when they are very long (8 MiB a request). Deletions travel the same way. A request that fails midway may have stored some of its notes; the next run finds them, sees they are its own, and sends only the rest.
- **Attachments are uploaded one in a request**, and the list of those the remote holds is asked for only when a note with an attachment is uploaded.
- **A download takes two requests a file**: pCloud first gives the address of a file's content and then the content. A new device therefore makes about two requests for every note and attachment it receives.
- **Before the metadata is uploaded, the folder is listed once more**, to see whether another device uploaded its own in the meantime.

With Google Drive:

- **A run begins with two requests more**: for a token, and to find the library's folder, which is known there by an identifier. A run with nothing to do therefore makes four.
- **A note is a request**, as with WebDAV. An attachment of up to 5 MiB is one request, a larger one two: it is announced, and then sent as a stream.
- **A listing gives a thousand files at a time**, so a library of ten thousand notes is listed in ten requests where pCloud needs one.
- **A download is one request a file.**
- Google counts requests against a budget per minute that all who use Bever share, and a larger one for each person. A request that is refused for it is made again after a pause, and counted. Nothing is charged for it.

With a WebDAV server the table holds but for two things, which are WebDAV's:

- **A note is a request**, where pCloud takes 32 in one. They are sent four at a time. A first run therefore makes about one request for every note and one for every attachment.
- **A download is one request a file**, where pCloud needs two.

The application also shows the current operation, elapsed time, network time, and bytes transferred. These describe activity; they are not a benchmark.

## When a run does not go smoothly

A first run of a large library is hours of work, usually with nobody watching. What can go wrong in that time is told apart, and said in words.

### When a file cannot be read

Uploading an attachment means reading its file, and the device may not allow that. Windows answers error 225, "the file contains a virus or potentially unwanted software", when its antivirus takes a file for harmful, and then moves the file to quarantine. This happened to a first run of 4,832 notes: one attachment was withheld seventeen minutes into the run. Up to 1.1.2 that ended the run, with the error and nothing else, and 5 GB of other attachments were not sent.

Such a file now costs its note and nothing more:

- The note is held back, together with any other note that has the same file. Everything else is synchronized.
- The run ends as complete and says what it held back: “_Title_” was not uploaded: the security software on this device (Windows Security or another antivirus) blocked its attachment “_name_” because it takes it for harmful. A file that is missing, or that another program holds, is said in the same place in its own words.
- Nothing is sent of a note that is held back, so that no other device receives a note whose attachment it cannot get.
- The next run tries again. If the file was allowed or restored meanwhile, the note goes.

A judgement of this kind is the security software's own. Bever does not ask for exceptions and does not work around it. A file that the software has removed from the library is missing from then on; importing the note again brings it back, and the software may judge it again.

### When the connection or the storage fails

A failure is named for what it is: no connection (with the system's reason, such as a name that cannot be found), no answer in time, a connection that broke off, the storage asking for fewer requests, the storage failing inside, a sign-in it no longer accepts, a full account. Addresses are never part of the words. Where the library has several storages, the storage is named first.

While a run goes, and when it ends, the application says how many requests had to be made again, and how many of those because the storage asked for fewer. A run that ends in spite of asking again says so with the last reason.

### When a storage does not give back what was sent

A request that ends well says that the storage took a file. It does not say that the storage will give that file back, and once it did not: one attachment of 7,799 sent to pCloud in a single run is given out by pCloud with a hundred thousand bytes of something else in it. Nothing told the device that had sent it, and a device that then received the library stopped at that attachment in every run.

Four things now stand against it.

- **What arrives is compared with its name**, as it always was: an attachment's name is what its content adds up to. One that is not that is fetched a second time. If it is still not the attachment, nothing is kept of it, and its note is left for later, with any other note that has it; everything else is received, and the run ends as complete and names the notes it left.
- **The attachment is asked for again.** The device writes its name into `wanted.json` in the library's folder. A device that has the attachment (and can tell that its own copy is whole) sends it over what the storage holds. While an attachment is asked for, the device that asked does not fetch the damaged file again.
- **What was sent again is fetched**, by the device that sent it, to see what the storage gives back. A storage may know content it already holds and keep one copy of it for every file that has it; pCloud does. When that copy is the damaged one, the attachment can be sent any number of times: the storage takes it, says rightly what it adds up to, and gives out the damaged copy. Such an attachment is kept a second time, as `salted/<sha256>`: sixteen bytes of chance, then the attachment. To the storage that is content it has never seen. It is fetched in its turn, and the attachment is struck from `wanted.json` only when one of the two came back whole; otherwise the run says that the storage gives it back in neither form, and it stays asked for.
- **What is sent is compared with what the storage says it holds.** pCloud and Google Drive answer an upload with what the content they took adds up to. A file that is not held as it was sent is removed and sent again, in the same run. This finds what changed on the way to the storage, not what the storage does with a file afterwards. A WebDAV server gives nothing to compare.

A device that is to receive an attachment takes it from `salted` when it is there, and from `blobs` otherwise. The file in `blobs` stays where it is: it is what versions before 1.8.2 look for. Those versions take no notice of `wanted.json` or of `salted`, and stop at a damaged attachment as they always did.

Neither costs anything where nothing is damaged. `wanted.json` is not there, or it is empty and known for that by its version in the listing every run makes. `salted` is not there, or it is listed only in a run that has attachments to receive.

### When the device goes to sleep

While a run goes, Windows is asked to keep the system awake; the screen turns off as usual. This is a request. Windows grants it on mains power, and on battery only for as long as its own rules for standby allow. A run that is cut off by sleep loses nothing: its requests are made again when the connection is back, and what a run does not finish, the next one does.

## Stopping a run

A run can be stopped at any moment, in Settings where it was started. It ends at once:

- A transfer that is under way is cut off at its next piece. pCloud keeps nothing of an upload that did not arrive whole; a WebDAV server is told the length of each file before it is sent, so that it can tell one that did not arrive whole, and no file is taken for sent that the server did not confirm.
- A request that hangs on a connection that carries nothing is not waited for. Every request runs apart from the run, which only waits for its answer and stops waiting when it is stopped.
- A pause between two attempts ends.

Stopping is not a failure. What was transferred stays on both sides, and the next run goes on from there. Where the library has several storages, stopping ends the run with the one that is being synchronized, and the ones after it are not begun.

## The record of runs

The library keeps a record of its latest twenty runs: which storage each was with, when it began and ended, how it ended (complete, stopped, failed and why), what it moved, how many notes it held back, and how many requests it made again. It is written when a run begins, every few seconds as it goes, and when it ends. A run that never got to say how it ended is therefore still in it, with the time it was last seen at work: the application was closed, or the device slept or went off, under it.

Settings shows the record under **Recent runs**, and opens it by itself when the latest run did not end well. The record stays on the device and is not synchronized.

## Worker lifetime and visibility

Only one synchronization worker can run in an application process. Its run ID and revision guard against duplicate launches and stale updates. The application shell, not Settings, owns the live status, and completed reports and errors remain available for that process; the record of runs outlives it.

On Windows, closing the main window while a run is in progress hides Bever to its tray, and the tray says that Bever is synchronizing. The worker continues; **Open Bever** restores the window and cancels the pending exit. **Quit**, which then reads **Stop synchronizing and quit**, stops the run and leaves: the run ends within moments, and after three seconds the application leaves whether it has or not. Quitting is never made to wait for a run to finish. There is no independent desktop daemon.

On Android, a small native `dataSync` foreground service keeps the Rust process alive while the Activity is in the background or swiped away. It shows a low-importance progress notification, updated at most once per second, and a final notification on completion or failure. Notification permission is requested only after an explicit **Sync now**; denial does not block synchronization, but notification visibility depends on Android and OEM policy. The service is `START_NOT_STICKY` and cannot silently start another run after the OS restarts the process. No boot recovery, microphone, camera, phone, or battery-exemption permission is used.

This is best-effort completion of a run you started, not scheduled synchronization. Force-stop, reboot, OS process termination, Android 14+ foreground `dataSync` limits, and OEM battery restrictions can interrupt it. An interrupted run must be started again by you.

## Current limitations

This is a simple revision-based format, not a CRDT or an end-to-end encrypted vault:

- A run happens only when requested; there is no scheduler or push notification.
- A run is not a multi-device transaction. Two devices may synchronize at the same moment: each files what it receives correctly and merges the other's notebook list, but what the other device uploads during the run arrives with the next run, so run both once more afterwards. If both edit the same note in that moment, one edit can be replaced by the other without a conflict copy.
- A conflict is resolved per note, not per paragraph: both versions are kept and you merge them.
- Remote JSON and attachments are not encrypted by the application. HTTPS protects transport, not access by the storage provider.
- Attachment files that no note uses any more are removed from the device but stay in the storage.
- Storages are made the same by devices, not by each other: a change that reached one storage reaches another when a device that uses both synchronizes.
- With Google Drive or a WebDAV server, a first run makes a request for every note and every attachment, and takes correspondingly longer than with pCloud.
- In Google Drive a library is where Bever put it: a folder made there by hand cannot be chosen, because Google does not show it to Bever.
- The same Evernote export imported separately on two devices is synchronized as two sets of notes.
- The earlier versions of a note that are kept before it is changed stay on the device that kept them.
- Synchronization is not a substitute for independent backups or ENEX exports.

## One engine, and what a storage service adds to it

Bever synchronizes with pCloud, with Google Drive and with WebDAV servers. What is not a service's own is kept apart from it, so that another service means writing what is that service's and nothing twice:

- **The engine** (`sync/mod.rs`, `notes.rs`, `metadata.rs`, `transfer.rs`, `history.rs`, `folder.rs`, `destination.rs`) knows a storage only as the `RemoteStore` trait: make a folder, list one, download a file, upload files. Revisions, conflicts, deletions, the order of a run, holding back a note whose file cannot be read, stopping, and the record of runs are all here. So is the folder a library is kept in (`folder.rs`): what is shown of a folder to whoever chooses one, what choosing does to the library, and how a run tells its library from another. A further service gets all of it by listing folders, which it must do anyway. That a library has several storages is the engine's too (`destination.rs`): what is known of each is kept under its name, a note is told changed for each by itself, and a deletion waits until each has been told.
- **The transport** (`sync/transport.rs`) is how any service is reached over HTTP: each request runs apart from the run so that stopping is immediate, a request that does not complete is made again after growing pauses, a local file that cannot be read is told apart from a lost connection, a download arrives in pieces, addresses are kept out of errors, and everything is counted.
- **An adapter** is what is one service's. `pcloud.rs`: pCloud's hosts, its methods, the form of an upload, what its result codes mean, where content may be fetched from; its sign-in (`pcloud_auth.rs` in the shell) is pCloud's too. `gdrive.rs`: Google's addresses, how a sign-in is asked for and completed and a token had, that files are known by identifiers and found by name, and the three ways a file is sent; its sign-in in the shell (`google_auth.rs`) is the opening of the browser and the waiting for the answer. `webdav.rs`: how a folder is listed and made and a file put and fetched, what an address may be, and how a listing is read as servers write it. An adapter says how many files it takes with one upload, and the engine sends them side by side where that is one.
- **The shell** knows which services there are in one place (`storage.rs`): it lists the library's storages, adds and removes one, and hands the engine a `RemoteStore` for each. The worker, its status, stopping, quitting, staying awake and choosing the folder (`sync_folder.rs`) do not know which service it is; the chooser in the interface (`SyncFolderDialog.tsx`) is told the storage's name and nothing else, and the list of storages (`SyncStorages.tsx`) has a form for each service's sign-in.

## Testing

The engine talks to storage through the `RemoteStore` trait. Tests run two libraries against an in-memory implementation with failure injection and cover push, pull, conflict copies, note and metadata deletion, name merges, an interrupted run that is resumed, a device that joins while another is still uploading, a notebook list changed by another device during a run, a deletion record uploaded once, a missing attachment, an attachment that cannot be read, a run that is stopped and finished by the next, the record of runs, a request cut off after some of its notes were stored, and the number of requests each kind of run makes. For the folder: two libraries in one account that never see each other's notes, a folder that is taken and cannot be taken again, a library from before folders were chosen that goes on where it was, a folder that was moved and is found again without a transfer, another library in the folder that is not taken for this one, and two libraries joined with nothing lost. For several storages: a library that is whole in each of two and idle in both afterwards, what one storage brings given to the other in both directions, a deletion that reaches every storage and a note that does not come back, a note changed on two devices kept twice and no more, a storage that fails while the other is whole and is caught up later, a storage that is removed and forgotten, and a library of 1.6.1 taken over as it was.

The transport is tested against a server on the same computer: an upload and a download that are stopped while nothing moves return within moments, a pause between attempts ends when the run is stopped, a request that is turned away is made again and counted, one that is refused is not, a download that breaks off is asked for again, a local file that cannot be read is not taken for a lost connection, and a full disk is not taken for one either. The pCloud adapter is tested against such a server answering as pCloud does: files go up and come down, content is fetched only from where the service is, and pCloud's own word for being asked too much is counted. The WebDAV adapter is tested against one answering as a WebDAV server does: folders are made and listed, files go up and come down under names with spaces and signs, what an upload is answered with is what a listing says, a server that says nothing of an uploaded file is believed to have changed it, a wrong password and a wrong address are said in words without the address, being asked too much is counted, two libraries are synchronized through it with a request for each note, and listings are read as servers write them (another prefix, addresses in full, weak tags, properties that were not found). What an address may be is tested by itself. The Google Drive adapter is tested against a server answering as Google Drive does: folders made and listed, more files than a page of a listing holds, a file put in the place of the one of its name and not beside it, a large file announced and sent as a stream, two things of one name of which one stands for both, a token had anew when Google says it is no longer good, a sign-in that is no longer accepted said in words, being asked too much, a full storage, a client that is stopped, and two libraries synchronized through it with nothing made twice. The sign-in is tested by itself: what is asked of Google, an answer that belongs to another sign-in turned away, one that was refused in the browser, and one that is given up.

`tests/native-sync.mjs` drives the built Windows application through a whole first synchronization against such a stand-in for pCloud, and then with one for a WebDAV server beside it; the test itself runs both:

```sh
npm run tauri -- build --no-bundle
cargo build --release -p bever-core --example import_enex
npm run test:sync
```

It chooses the folder of the library in the chooser, where the stand-in also has a folder of other things and the library of somebody else. It stops a run while it goes, holds a file so that it cannot be read, closes the window during a run, stops that run and sees the application leave, kills the application during a run, reads the record of runs after each restart, and at the end removes the library's folder and sees the run miss it in words, without making it again. In between it adds the WebDAV server as a second storage (an address that would send the password unprotected, and one where no folder is, are refused first), sees the whole library given to it and a run with nothing to do ask each storage for its two listings, a new note go to each once, the server refuse and the other storage be synchronized all the same, and the server removed and asked nothing more. The application is told where the stand-ins listen in `BEVER_PCLOUD_STAND_IN`, which must be `http://127.0.0.1:<port>`, and `BEVER_WEBDAV_STAND_IN`, an address at `http://127.0.0.1:<port>/`, and `BEVER_GDRIVE_STAND_IN`, again `http://127.0.0.1:<port>`, with which Google Drive is added without a sign-in and given the whole library; all are listened to only by a library that is itself named by `BEVER_DATA_DIR`. The installed application never does. While a stand-in is used no sign-in is read, saved, removed or sent (a stand-in is sent the word "stand-in" in place of a password), and nothing goes anywhere but to this computer. `BEVER_SYNC_ENEX` adds the notes of an export to the run.

`pcloud_selftest` runs the same engine against a real account, including a run that is cut off after its notes and joined by a second device, and two libraries side by side in folders of their own, one of which is removed; it checks the request counts in the table above against pCloud itself. It works only inside a folder it creates, `/Bever-selftest-<random>`, and removes that folder afterwards; it never reads or writes `/Bever`.

```sh
cargo run --release -p bever-core --example pcloud_selftest
```

It uses the token saved by the desktop application, or the one in `BEVER_PCLOUD_TOKEN`, and prints neither the token nor note content.

`webdav_selftest` does the like against a real WebDAV server, named in `BEVER_WEBDAV_ADDRESS`, `BEVER_WEBDAV_USER` and `BEVER_WEBDAV_PASSWORD`: a library in a folder whose name has a space, a sign and letters beyond the plain ones, a second device, runs with nothing to do, an edit and a deletion, one library in two folders as two storages, and a folder that is removed. It works only inside a folder it creates there, `Bever-selftest-<random>`, removes it afterwards, and prints neither the sign-in nor the address nor note content. It says whether the server tells what stands for a file it was sent.

```sh
cargo run --release -p bever-core --example webdav_selftest
```

`gdrive_selftest` runs the same checks against a real Google Drive. It opens the browser for the sign-in, as the application does and with the application's registration, keeps what stays of the sign-in in memory only, works inside a folder it creates at the top of the Drive, `Bever-selftest-<random>`, and removes it afterwards.

```sh
cargo run --release -p bever-core --example gdrive_selftest
```

Passing these tests is not a guarantee for every account, server, network, or device.
