<p align="center"><img src="public/bever.svg" width="96" height="96" alt="Bever"></p>

# Bever

Bever is a free, open-source, local-first note application. Notes, attachments, metadata, and the full-text search index live on your device, and there is no application server. It reads and writes the ENEX format, so a library kept in Evernote can be brought along. Optional synchronization is started by you and uses storage of your own: pCloud, Google Drive, or a WebDAV server.

It runs on Windows and Android today. Changes are listed in the [changelog](CHANGELOG.md).

Bever is an independent project. It is not affiliated with, endorsed by, or sponsored by Evernote, pCloud or Google; see [Trademarks and other software](#trademarks-and-other-software).

![The library, the list of notes with their pictures, and a note](docs/screenshots/library.png)

![The notes that are joined by links, as a picture, with one of them chosen](docs/screenshots/linked.png)

| What a search found, in text and in pictures                                                                      | A sketch, stroke by stroke                                              | On a phone                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| ![A note opened from a search, with the matches marked in its text and in a picture](docs/screenshots/search.png) | ![The sketch editor with a selected shape](docs/screenshots/sketch.png) | ![The list of notes on a phone](docs/screenshots/phone.png) |

## What is implemented

**Library**

- Notes, notebooks, notebook stacks, tags, shortcuts, and a trash that can be restored from or emptied.
- Create, rename, and delete notebooks, stacks, and tags. Deleting a notebook moves its notes to the trash.
- Move, copy, tag, untag, trash, restore, delete, and export several notes at once, or all of a list, however long it is.
- Shortcuts to notes, notebooks, stacks, tags, and searches; note counts in the sidebar.
- In the sidebar the shortcuts, the notebooks, and the tags are three boxes, each of which folds away and says how many it holds; what is in a stack or in a tag stands further in, under its name. The heading of a box stays at the top while the box is gone through, and a name longer than its row goes on in the next line.
- Back and forward among the places you have been, as in a browser: a notebook, a search in it, a note, the screen of notebooks. The arrows beside the name, Alt+Left and Alt+Right, the side buttons of a mouse, and Android's Back all go the same way.
- The order you choose for the list of notes, and for the notebooks and the tags on their screens, is remembered on the device.
- The list of notes shows each note by its largest picture, by the one you choose from a picture's menu (**Use as note thumbnail**), or by none: the thumbnail is taken away, and brought back, in the note's information.
- A note is pinned to the top of its notebook from its header, from its information, or for several notes at once from the list. The one pinned last stands first.
- Tags nest inside tags, as deep as you like, and a notebook belongs to a stack; both are shown as they are, and names are listed with their numbers read as numbers (`note-2` before `note-10`).
- **Linked notes** is a picture of the notes that are joined by links: a dot for each note and a line for each link. A note joined to more notes is larger and deeper in colour, so that the notes everything leads to are seen at a glance; from afar only those are named, and looking closer brings the names of the rest, which can also be switched off. It is moved with a finger or the mouse and made larger with two fingers, the wheel or its buttons; a note that is chosen says where it is kept, lists what it links to and what links to it, and is opened from there. It is drawn for as many linked notes as a library has: thousands are arranged in a few seconds, in the background.
- **Timeline** counts the notes by when they were created or last changed: a bar for each month of the year, day of the week, year, month, or day. It is searched and filtered as the list of notes is. A bar of a year, a month, or a day lists its notes; one of a month of the year or of a weekday shows the years or days it is made of.
- **Notebooks** and **Tags** each have a screen of their own, reached from their heading in the sidebar: find one by name, unfold a stack or a tag that was found to what is in it, see how many notes each has, and rename, move, or delete it.

**Editing**

- Rich text: headings, font family, size and color, bold, italic, underline, strikethrough, highlight, inline code, lists, checklists, alignment, indentation, quotes, code blocks, horizontal lines, subscript and superscript, links, and links between notes.
- A note to link to is looked for in the whole library, by the same search and filters as the list of notes.
- Tables inserted at a chosen size, with named row, column, and header tools and columns that can be dragged wider.
- Attachments inserted at the cursor from a file picker, the clipboard, or drag and drop. Images, audio, and video are shown in the note; any attachment can be opened in another application or saved to a file, and on Android shared through the system's own sheet. A picture that was stored as a file of no particular kind is shown as the picture it is. A photo in HEIF (`.heic`), as telephones write them, is shown as well: the file stays as it is, and a JPEG is made of it on the device only to be looked at. A photo larger than 4,096 pixels each way is drawn by such a JPEG too, so that a note with it can be made larger without a halt; what is opened, saved, exported and synchronized is the photo itself.
- Attachments that can be read are read where they are, in a preview over the window: PDFs, EPUB books chapter by chapter, texts written in Markdown, plain texts and source code, tables of text (CSV), and the list of what a ZIP archive holds. They are read on the device; scripts in them do not run, and nothing they name on the web is fetched.
- Pictures at the size and alignment Evernote recorded; a selected picture can be dragged to any width, aligned left, centre, or right, or made to fill the width.
- Sketches are begun from a note's toolbar, and those drawn in Evernote open stroke by stroke: draw with a pen or highlighter, erase, snap hand-drawn shapes, change the paper, and save in the form Evernote reads. A pen that reports its pressure draws thin and thick lines. Selected strokes can be moved, resized by a corner, and given another colour or pen size.
- Annotations on pictures: arrows, shapes, text, stamps, pen, and highlighter. Annotations made in Evernote open as separate marks that can be moved, reworded, and removed, and new ones are stored the same way.
- A note can be expanded to the whole window (Ctrl+\\), putting the notebooks and the list of notes away.
- A note is made larger to look at with two fingers spread on it, or with Ctrl and the wheel, as a page of a PDF is: its title, its margins, and its text grow together, its lines stay as they are, and what does not fit is reached by moving the note.
- The headings of a note are listed at its edge while the handle it is scrolled by is held, or, with a mouse, while the scroll bar is dragged or the pointer rests on the tab beside it; the one the note is at is marked, and a heading pressed is gone to.
- A PDF opens over the window as its pages one under another, to scroll through. Two fingers, Ctrl with the wheel, a double tap or click, or the buttons make it larger and smaller about the place looked at, up to eight times the width of the view, and a page made larger is drawn again at its new size, as sharp as before. One finger, or the mouse held down, moves it. Scanned pages, fonts a PDF names without carrying them, and East Asian text are drawn with what pdf.js has for them, which comes with the application.
- Going back (Android's Back, a mouse's button for it) closes what was opened last, one thing for one step: a menu, a dialog, a panel, a preview, the editor of a picture, the drawer. With nothing open it goes back to where you were: from a note to its list, from a search to the notebook whole, from the notebook to where it was chosen. From the first place it leaves the application.
- A note is stored anew only when it was changed. Placing and moving the cursor, a letter typed and taken away again, or a keyboard that takes up a word and puts it back leave the note as it is, to its date.
- Automatic saving. If a note changes underneath an open editor, your version is kept beside it as a conflict copy.
- A guard against changing a note by mistake: the padlock makes a note read-only; **Discard changes** puts it back as it was when you opened it, without the pictures and files added since; and the last five earlier versions of a note are kept on the device, under **Note information**, to be put back. Notes can be made to open read-only.
- A click on a link while writing offers to open, edit, copy, or remove it; Ctrl+click opens it at once.
- Editable created and updated dates, source URL, and author.

**Evernote compatibility**

- ENEX import of several files at once, each into a notebook you choose, with progress, cancellation, and a summary of anything skipped.
- ENEX export of notes, selections, and notebooks, which shows how far it is and can be cancelled. The library can be used meanwhile.
- Original ENML, metadata, attachments, alternate resource data, and recognition text are kept. A note that has not been edited is exported with the ENML it was imported with.
- Checklists, highlights, code blocks, encrypted text, and links between notes are understood.
- Text that Evernote encrypted is shown when its passphrase is given, in its place in the note, until it is hidden again or the note is left. Neither the passphrase nor the text is kept, and the note stays encrypted and unchanged. It is the encryption Evernote has used since 2014 (AES); the older one is kept as it is and not opened.
- Web clippings, and laid-out HTML pasted into a note such as rendered mathematics, are shown with their own layout and can be made editable.
- Importing the same file twice does not create duplicates.
- Importing from the Evernote application on the same computer also brings its stacks, the nesting of its tags, and its shortcuts, and gives a note that has no title the one Evernote shows for it.
- Evernote's tasks come as checklists in their notes, with when each is due.
- An import ends by saying what it left in Evernote: notes in its trash, shortcuts that lead nowhere, attachments Evernote itself has lost.

**Search**

- Offline full-text search over titles, text, tags, notebooks, attachment names, and text recognised in images. What was found is ordered by where the words are: in the title first, then in the notebook's name, then in the tags, then in the text; and within each, notes that have the words in the order typed and close together come first (“my apple” before “my friend's apple” before “apple of my eye”). The passage that answers the search is shown. A search that finds nothing as typed is made again with the words of the library that are spelt nearly so (a letter missing, too many, or wrong, or two letters swapped), and says which it took.
- A note opened from a search shows what the search found: in its text, and in its pictures, where the words are marked in their places. The marks can be switched off in the note's header.
- Find in a note (Ctrl+F, or the button in the note's header) steps through its text and the text recognised in its pictures. Its bar stays at the top of the note while the note moves under it.
- Evernote-style operators and a filter panel for tags, dates, and content types. The panel offers the tags of the notes listed, each with the number of those notes that have it, and finds a tag as its name is typed; the other tags are there when asked for. What was typed stays while tags are ticked, with the keyboard, so that several tags it found are chosen one after the other.
- Several tags chosen in the panel list the notes that have **all of them** or, when that is asked for, the notes that have **any of them**. With any of them a tag adds its notes to the list, so the panel then offers the tags of every note of the place, with how many notes each stands for.
- The panel also says what the search box understands, for those who do not have it by heart.

**Synchronization and privacy**

- Optional synchronization with storage of your own, with revisions, conflict copies, and deletions that reach your other devices: pCloud, Google Drive, or a server that offers WebDAV, such as Nextcloud, ownCloud, Koofr, or a Synology or QNAP device.
- A library can be kept in several storages at once. Each holds all of it, so that one that is lost or unreachable takes nothing with it; a device synchronizes with any of them, or with several.
- A library is kept in a folder you choose, so one account can hold several libraries that never mix: yours and another person's, each in its own folder. A device either starts a new library or joins one that is there.
- Optional on-device text recognition for PNG, JPEG, and WebP images, done in the background.
- No account, telemetry, advertising, AI service, or server-side application compute.

## Technology

- **Shell:** Tauri 2
- **Native core:** Rust, SQLite, `rusqlite`, `quick-xml`
- **UI:** React, TypeScript, TipTap, Zustand; `d3-force` arranges the picture of linked notes
- **Storage adapters:** pCloud's official HTTPS API, Google Drive's, and WebDAV; access tokens and passwords are kept in the operating system credential vault

The Rust core does not depend on React or Tauri and can be reused by future Linux, macOS, and iOS shells.

## Run locally

Prerequisites:

- Node.js 22 or newer and npm
- Stable Rust with Cargo
- Tauri's [platform prerequisites](https://v2.tauri.app/start/prerequisites/)
- Windows: Microsoft C++ Build Tools and WebView2

```sh
npm ci
npm run tauri -- dev
```

The ordinary web command, `npm run dev`, opens a **non-persistent browser demonstration** with sample notes. Files, ENEX, real attachments, credential storage, and synchronization require the Tauri application.

Useful commands:

```sh
npm test                 # interface and editor unit tests
npm run test:core        # Rust tests, including synchronization round trips
npm run test:ui          # builds the interface and drives it in a browser
npm run test:native      # drives the built Windows application (see below)
npm run test:sync        # synchronizes it with stand-ins for pCloud, Google Drive and a WebDAV server on this computer
npm run test:load        # every action on a selection of 5,000 notes, in the built application
npm run lint             # TypeScript and Rust lint
npm run format:check     # formatting checks
npm run build            # production interface
npm run tauri -- build   # native desktop release and installers
```

`npm run test:native`, `npm run test:sync` and `npm run test:load` start `target/release/bever.exe` with a temporary library, so they never touch the library of an installed Bever, its sign-ins, or any storage of yours. Build the executable first with `npm run tauri -- build --no-bundle`; the second and the third also need `cargo build --release -p bever-core --example import_enex`. The third writes some 4 GB to the temporary folder and removes them.

### Android

Install JDK 17+, Android SDK, an NDK, and the Rust Android targets. Set `JAVA_HOME`, `ANDROID_HOME`, and `ANDROID_NDK_HOME` for your installation, then run:

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm run android:init
npm run android:build
```

`android:init` is only needed once. A generated debug APK is for testing, not a signed store release. Device interaction must be verified separately from compilation. A package that is given to other people is built with `-PbeverPublished` (below), which leaves out the mark that opens it to a debugger.

On Windows without symbolic-link privileges, the Tauri CLI can compile the Rust library and then stop before Gradle packaging. Do not enable elevated privileges just for packaging: after the native library has been built, copy it into the generated JNI directory and package that ABI directly. From the repository root (use the equivalent paths in PowerShell):

```sh
mkdir -p src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a
cp target/aarch64-linux-android/release/libbever_lib.so \
  src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a/libbever_lib.so
cd src-tauri/gen/android
./gradlew.bat :app:assembleArm64Debug -PbeverPublished -x :app:rustBuildArm64Debug
```

The resulting APK is `app/build/outputs/apk/arm64/debug/app-arm64-debug.apk`. With `-PbeverPublished` it is not debuggable; `npm run release:package` refuses one that is. The exclusion skips only the already-completed native build/symlink step. It is not a substitute for rebuilding after Rust or frontend changes; run the normal Android build again first so the native library embeds the current frontend.

### Releasing

```sh
npm run release:version -- 1.0.0   # sets the version in every file that records it
npm run tauri -- build             # Windows installers
npm run android:build              # APK
npm run release:package            # release/ with a source archive and SHA256SUMS.txt
```

Every icon is generated from `public/bever.svg`: the desktop icons into `src-tauri/icons`, the Android launcher icons into the Android overlay. Run this after changing the icon:

```sh
node scripts/icons.mjs
```

The pictures in this file and in the Android listing are taken from the browser demonstration by `npm run build && node scripts/screenshots.mjs`. What a store listing needs for Android is in `fastlane/metadata/android`; what is still open for F-Droid is in [Publishing on F-Droid](docs/fdroid.md).

## Importing from Evernote

Choose **Import notes** in the sidebar. There are two ways, and both give the same notes.

**Evernote on this computer** reads your notes straight from the files the Evernote application keeps of them on your computer: every notebook at once, each in its stack, with nothing to export. Evernote has to be installed on the same computer, signed in, and synchronized; nothing is signed in to by Bever, no Evernote service is contacted, nothing is sent anywhere, and Evernote's files are only read. The account's notebooks are listed by stack and any of them can be left out. This is on Windows. A note of which Evernote does not have everything on the computer is named before the import and left out; open that note in Evernote while online and import again, or have it imported without the attachments that are missing. How this works, and how it was checked against exports, is in [Importing from the Evernote application](docs/evernote-local.md).

**ENEX files** takes one or more `.enex` files exported from Evernote. Each file goes into a notebook you can name, or into one you already have; the suggested name is the file name without Evernote's “(171 notes)” suffix.

Either import can be cancelled, and ends with a summary that says what it had to skip.

Importing again brings notes up to date, whichever way they came. A note that has not changed is passed over. A note that has changed in Evernote since takes the place of the one that is here, as the same note in the same notebook, provided you have not changed it here; if you have, both versions are kept, yours and Evernote's. The note keeps its pin, the picture chosen for it, and the earlier versions of it in Bever. A note deleted in Evernote stays, and a note in the trash here stays in the trash. A note from an export is known again by its title and time of creation, a note from the Evernote application by its identifier, so a note retitled in Evernote is brought up to date only when it comes from the application.

Attachments are streamed from the export into the library, so the memory an import needs does not grow with the size of an attachment. A 921 MiB export imports in about 7 seconds with a peak of 14 MiB on the development machine.

Links between notes are connected after the import. Notes from the Evernote application carry their identifiers, and their links are connected by them. Current Evernote exports do not contain note identifiers, so a link is matched by the title it shows, and only when exactly one note has that title. A link to a note you import later is connected when that note arrives. A link that cannot be matched searches for its text when clicked. A link that says nothing but the address of its note, as Evernote writes some, is shown by the title that note has now, as Evernote shows it; the note itself is left saying the address. A link to a note of the library has the outline of a note before its words, by which it is known from a link to the web.

Images that live on other websites are not fetched until you ask for them in the note, or always if you turn on **Settings & sync → Images from the web**.

A page clipped with Evernote's web clipper is shown as it was clipped, as one block in the note that is not edited in place. You can select and copy its text, follow its links, and write above and below it. **Make editable** turns it into ordinary note content, which keeps the text, links, images, lists, and tables but not the page's layout.

The same is done for laid-out HTML that was pasted into a note without being clipped, which Evernote shows as “HTML content”. A formula copied from a web page is the usual case.

Encrypted Evernote `en-crypt` blocks are preserved and displayed as encrypted blocks, but Bever does **not** decrypt them. See [ENEX compatibility](docs/enex.md) for details.

## Search

```text
project roadmap              both words, each matched from its beginning
"exact phrase"
intitle:meeting
tag:receipt  -tag:paid
notebook:Personal  stack:Work
created:2026-01-01..2026-12-31
updated:week                 changed since the start of this week
created:day-1                created since yesterday
resource:image/*
contains:checklist           what is written in the note; also table, code, links, notelinks,
                             weblinks, encrypted
contains:excel               what is attached; also files, images, audio, video, pdf, word,
                             powerpoint, markdown, text, archive
todo:false                   has an unticked checkbox
any: alpha beta              either word
```

Supported operators are `intitle:`, `tag:`, `notebook:`, `stack:`, `created:`, `updated:`, `resource:`, `contains:`, `source:`, `todo:`, `encryption:`, a leading `-` to exclude, and a leading `any:` to match any term instead of all. An unquoted word also finds words that begin with it; put it in quotes for an exact match. Dates may be written `2026-01-31` or `20260131`, or as `day`, `week`, `month`, or `year` with an optional `-N`. Text containing a colon, such as `10:30`, is searched as written.

`any:` is about the words in the search box. Whether a note must have all of the tags ticked in the filter panel or any of them is chosen in the panel, and the two are independent: `any: alpha beta` with two tags ticked and **All of them** finds the notes that have both tags and either word.

The filter panel offers the same kinds under **Contains**. An attached file is known by what it says it is or by the end of its name: `contains:excel` finds `.xlsx`, `.xls`, `.ods` and `.csv`, `contains:word` finds `.docx`, `.doc`, `.odt` and `.rtf`, `contains:powerpoint` finds `.pptx`, `.ppt` and `.odp`, and `contains:archive` finds `.zip`, `.7z`, `.rar`, `.gz` and `.tar`. `contains:notelinks` finds notes with a link to another note, `contains:weblinks` those with a link to the web.

Search runs entirely against the local SQLite index.

## Text recognition in images

Text that Evernote already recognised is imported and searchable, with the place of each word in the picture. Bever can also read PNG, JPEG, and WebP images on the device, and keeps the words it finds with their places in the same form, so that a search can mark them in the picture. A picture recognised before that was kept is marked as a whole. This happens in the background after an import, an attachment, or a synchronization; it continues after a restart and can be paused under **Settings & sync → Offline image text recognition**. It is on by default on Windows and off by default on Android, where text recognised on another device still arrives through synchronization. The bundled Ocrs models make no network requests and are best suited to printed Latin-alphabet text.

## Optional synchronization

Synchronization is with storage of your own, which you add under **Settings & sync**: pCloud, Google Drive, a WebDAV server, or several of them.

### Google Drive

1. Open **Settings & sync → Add Google Drive → Connect Google Drive**. Your browser opens Google's page; choose the account and allow Bever.
2. Bever asks Google for one permission: to see and change the files and folders that Bever itself makes in your Drive. It cannot see anything else there.
3. Choose where the library is kept, and **Sync now**, as below. Google shows Bever only the folders Bever made, so a library is started in a folder Bever makes, and is found again from another device that signs in to the same account.

To take the permission back, remove Google Drive in Settings, and remove Bever under **Third-party apps & services** in your Google account.

### WebDAV (Nextcloud, ownCloud, Koofr, Synology, QNAP and others)

1. Open **Settings & sync → Add WebDAV**.
2. Enter the address of your storage folder at the server, as the server's own instructions for WebDAV give it (for Nextcloud: `https://<server>/remote.php/dav/files/<user>/`), your user name, and your password. Where the account signs in in two steps, make a password for programs at the server (an "app password") and use that.
3. **Add storage** asks the server, and says at once what is wrong with the address or the password. The address must begin with `https://`; `http://` is taken only for a device on your own network.
4. Choose where the library is kept, and **Sync now**, as below.

### pCloud

1. Open **Settings & sync → Add pCloud → Connect with browser**. Your browser opens pCloud's page; sign in and allow Bever. A sign-in you have abandoned can be cancelled. An access token can also be entered by hand, with the Global or Europe region it belongs to.
2. Choose where the library is kept. Adding a storage asks for it, and **Choose folder…** asks again later:
   - **Start a new library** makes a folder for this library where you say, named `Bever` unless you name it otherwise. Take this for the first device of a library, and for a library that is to stay apart from one already in the account, such as another person's.
   - **Join an existing library** is for another device of a library that is in the storage already: open its folder, which says that it holds a library. A library found at `/Bever` is offered first.
3. Choose **Sync now**. Bever creates `items`, `blobs`, `metadata.json` and `library.json` in that folder. The current operation, elapsed and network time, request count, and transferred bytes are visible while it runs.

Bever as it is published signs in with a pCloud application that is registered for it, and nothing has to be set up. Whoever builds Bever with a client identifier of their own registers a pCloud OAuth application for it, with the redirect URIs `http://127.0.0.1:53682/` (Windows and other desktops) and `bever://oauth/pcloud` (Android) and the implicit grant (token flow) allowed; no client secret is needed.

### Several storages

A library can be kept in more than one storage, by adding another under **Settings & sync**. Each then holds the whole library, and **Sync now** goes to each in turn. A storage that fails is named with the reason, and the others are synchronized all the same. A device can use any of the storages, or several; devices that use two keep them the same and carry changes between devices that use only one. **Remove**, beside a storage, makes the device forget it and its sign-in; nothing is removed there. See [docs/sync.md](docs/sync.md#several-storages).

### Sharing an account

Two people who share one pCloud account each start a library of their own, in two folders (`/Bever` and `/Bever 2`, or any names and places they like), and each connects their other devices to their own folder. Nothing of one library is ever read or written by the devices of the other. **Change…**, beside the folder's name in Settings, moves a device to another folder; a library whose folder was moved or renamed in pCloud is found again by choosing the folder as an existing library, and goes on from where it was. See [docs/sync.md](docs/sync.md#where-a-library-is-kept).

Tokens and passwords are kept in the OS credential vault, not the notes database; Android uses Keystore-backed encrypted preferences. They are sent in a request header, never in an address. The remote copy is **not end-to-end encrypted**; whoever runs the storage can access the uploaded content.

Synchronization is started by you, never scheduled. One native worker runs app-wide; its progress remains visible outside Settings. Closing the Windows window during a run hides Bever to the tray until the worker finishes, and Android uses a data-sync foreground service with notification progress when permission allows. Background completion is best-effort: force-stop, reboot, OS process termination, Android 14+ data-sync time limits, and OEM battery policies can interrupt it. An interrupted run leaves both sides consistent, and the next run continues from there.

What a run does:

- Notes changed on one side are copied to the other. A note changed on both sides is kept twice: the remote version, and yours as a “conflict copy”.
- A deleted note, notebook, stack, tag, or shortcut is deleted on your other devices. A note you edited since the last run is kept even if another device deleted it.
- Notebooks, stacks, and tags that have the same name on two devices are merged into one.
- Attachments are transferred four at a time, streamed, and verified by SHA-256.

Devices need not run the same version: every version from 1.0.0 on reads and writes the same folder, and leaves alone what it does not know. Do not use synchronization as your only backup. See [the synchronization format](docs/sync.md) for the details and limits.

## Uninstalling

An uninstaller removes the program. Your notes are kept, so that installing again finds them. For a clean uninstall, with nothing left on the device:

- **Windows, either installer:** open **Settings** and choose **Remove all data from this device**, then uninstall. It removes the notes and attachments, the sign-ins to your storages, and the interface's preferences, and closes Bever. Nothing is changed in the storages; notes that were never synchronized or exported are gone for good, which is why the word ERASE has to be typed.
- **Windows, `setup.exe` installer:** its uninstaller has a box, **Delete the application data**. Ticked, it removes the same things, and the folders that held them.
- **Windows, MSI installer:** it cannot ask, and leaves the data. Remove the data in Settings first.
- **Android:** uninstalling removes everything. Backup of the application's data to a Google account is switched off, so a reinstall starts empty.

What is where on Windows: the library in `%APPDATA%\io.github.balakrishnangithub.bever`, the WebView's files in `%LOCALAPPDATA%\io.github.balakrishnangithub.bever`, and the sign-ins in Credential Manager: pCloud's as `pcloud.io.github.balakrishnangithub.bever`, Google's as `gdrive.io.github.balakrishnangithub.bever`, and the password of each WebDAV storage as `webdav-<letters>.io.github.balakrishnangithub.bever`. After **Remove all data from this device** only the WebView's folder is left, with no notes in it; the `setup.exe` uninstaller removes it when its box is ticked, and it can be deleted by hand.

## Data and portability

The native app stores its SQLite database and attachment blob store in the operating system's application-data directory for `io.github.balakrishnangithub.bever`. Keep ENEX exports or a separate backup of that directory. Content hashes are verified during attachment import and download. Deleting notes for good removes attachment files that no other note uses.

## Verification

Automated tests cover the following. None of them needs a network connection or an account.

- **Rust core:** ENEX reading and writing (entities, CDATA, nested elements, damaged attachments, streamed attachment hashes), ENML conversion in both directions, links between notes, duplicate detection, search ranking, operators and dates, library management with deletion records, attachment storage and cleanup, background text recognition, and synchronization round trips between two libraries through an in-memory remote: push, pull, conflict copies, deletions, name merges, interrupted runs, a device joining while another is still uploading, and retries.
- **Native shell:** attachment file names, byte ranges for media, link schemes, OAuth callbacks, and the worker's state.
- **Interface:** saving drafts, stale responses, editor parsing and serialization, web clippings and what is removed from them, search snippets, import and export progress, the filter panel, the keyboard in a dialog, the picture of linked notes (what is named, the arranging), and the opening of encrypted text.
- **Browser check:** dialogs, menus, bulk actions, filters, the tags of a listing among six hundred and swipes on them from emulated fingers, a PDF of forty pages scrolled through and made larger by wheel, mouse and two fingers, going back out of everything that opens, the filter and the PDF preview in windows from a small phone to a large monitor, paging, tables, links, pictures and their annotations, sketches, web clippings and HTML content, the screens of notebooks and of tags, a list of 1,500 notes with its scroll bar, the expanded note, search marks and find in text and pictures, a note opened from a search left as it was stored, every kind of link to another note followed and gone back from, a link that says only an address shown by its note's title, the way back out of a notebook, a search and a note on a phone, a stack and a tag unfolded where a search found them, a selected mark on a picture made thicker and given another colour, the previews of a Markdown text, a script, a table, an EPUB book and an archive in a wide window and on a phone, note thumbnails, importing from the Evernote application, removing all data, and mobile navigation in light and dark themes; it also fails if anything is requested from the web, if a colour of text has a contrast of less than 4.5 to 1 on a surface it is written on, or if the box of a checklist cannot be pressed in 24 pixels.

Bever was also reviewed against checklists that are not its own, for usability, accessibility, architecture and security; what held, what was fixed and what is open is in [Reviews](docs/reviews.md), with the scans that were run and how to run them again.

Before a release these are also checked on Windows:

- Every note of a library imported from Evernote is opened in the built application and held, letter by letter, against its own markup as Evernote wrote it: that all of it is drawn, and looks as it says (`scripts/audit-rendering.mjs`; what it found is in [Reviews](docs/reviews.md#what-is-drawn-against-what-evernote-wrote)).
- Private exports (of 2 to 705 notes and up to 922 MiB) are imported, exported, and imported again; note text, metadata, tags, and attachment hashes must match. The files are not added to source control.
- Libraries are synchronized with two storages at once in tests of the core, and in the built Windows application with stand-ins for pCloud, Google Drive and a WebDAV server.
- Temporary libraries are synchronized through a real pCloud account in a folder made for the test, including a run that is cut off halfway and joined by a second device, and two libraries kept side by side in folders of their own.
- The built Windows application is driven through its own window, with an empty library and with an imported one.
- In that application every action on a selection is done to 5,000 notes at once, with an export that is cancelled and one that is not, and the window has to go on drawing meanwhile.

The Android build is compiled and packaged for each release. On a phone and on a tablet it is tried by hand and by scripts that drive it over USB, for the releases whose changes concern them; the changelog says for each release what was tried on a device and what was not. Those runs are not among the automated checks above.

`test-results/` and `test-data/` hold local-only test artifacts and are ignored by Git.

## Project documentation

- [Changelog](CHANGELOG.md)
- [Architecture](docs/architecture.md)
- [ENEX and ENML compatibility](docs/enex.md)
- [Importing from the Evernote application](docs/evernote-local.md)
- [Synchronization format and limitations](docs/sync.md)
- [Publishing on F-Droid](docs/fdroid.md)
- [Reviews: usability, accessibility, architecture, security, code quality](docs/reviews.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## Trademarks and other software

Bever is an independent, non-commercial open-source project. It is not affiliated with, endorsed by, sponsored by, or connected to Evernote Corporation, Bending Spoons, pCloud AG, or Google LLC.

“Evernote” and “Skitch” are trademarks of their owner, “pCloud” is a trademark of pCloud AG, and “Google Drive” is a trademark of Google LLC. They are named here only to say what Bever can read, write, and connect to. Bever's name, icon, and appearance are its own, and none of Evernote's logos, artwork, or program code is part of it.

Reading Evernote's files is done for interoperability: so that people can take the notes they wrote to another program. ENEX is the export format Evernote documents and offers for that purpose. The import from the Evernote application reads, on your own computer, the copy of your own notes that the application keeps there; it does not sign in to Evernote, use its service or its keys, or get around any protection, and it changes nothing. How the files are read was worked out by looking at such files, not at Evernote's program. Whether you may use it is between you and the terms you accepted from Evernote; if in doubt, use the ENEX export.

## License

GPL-3.0-or-later; see [LICENSE](LICENSE). The bundled text-recognition models have their own licence, given in [crates/bever-core/models/README.md](crates/bever-core/models/README.md). The application also carries what pdf.js reads while it draws a PDF (picture decoders, fonts, character maps, a colour profile), copied from the `pdfjs-dist` package when the interface is built, each folder with the licence of what is in it.
