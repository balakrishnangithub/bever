# Changelog

## 1.13.0 — 2026-12-25

An export shows how far it is and can be cancelled. Two fingers on a laptop's touchpad make a note larger. Very large photos are shown sharp, and a note with one is made larger without a halt.

### Added

- **An export shows how far it is, and can be cancelled.** It is shown below the notes, with the notes written, the share that is done, and **Cancel**; the library can be used meanwhile. An export that is cancelled or fails leaves no half a file, and a file that was there before stays as it was. Closing Bever during one asks first, and the computer does not go to sleep over it.
- Moving, copying, tagging, untagging, pinning, trashing, restoring and deleting many notes show that they are at work.

### Changed

- **A very large photo is drawn in its note by a smaller picture made of it**, of at most 4,096 pixels on its longer side. The photo itself is not touched: it is what is opened, saved, shared, exported and synchronized. While the picture is made, which takes seconds the first time, the note says so.
- **On Android, the notification of a synchronization carries Bever's own mark**, the pencil and the beaver's tail, where it had the two arrows many applications use. The status bar now shows that it is Bever that is at work.

### Fixed

- **Two fingers on a touchpad did not make a note larger** on Windows, nor a PDF, a sketch or the graph of linked notes. The wheel with Ctrl did.
- **A photo in HEIF of more than 100 megapixels was shown by the thumbnail inside it**, of 512 pixels, and looked blurred. It is now read whole.
- **Making a note with a very large photo larger halted, the first few times**, for up to two thirds of a second at a step.

### Compatibility

Nothing changes in a library or in the folder of a storage. The pictures that large photos are shown by are made anew once on each device, the first time a note with one is opened.

### What was verified

- The interface's tests (364), the core's (252, and 13 round trips) and the shell's (29), and the browser check.
- **The built Windows application**: 36 checks, among them two fingers on a touchpad as the browser simulates them, and 24 of synchronization.
- **Every action on a selection of 5,000 notes** with 1.5 GB of attachments, in the built Windows application (`npm run test:load`, new). Pinning took 0.9 s, tagging and untagging 2 s, moving 1.4 s, copying 4.5 s, and an export of 2 GB 7.4 s; the window went on drawing throughout. An export was cancelled, and another ended by closing Bever: nothing was left behind, and the file that was there before stayed.
- **On a phone** (Android, a test application beside the installed one): a HEIF and a JPEG photo of 200 megapixels shown and made larger, every action on 2,002 notes, an export cancelled and one made whole, and the new mark in the status bar.
- The reader of large HEIF photos was given some 4,900 files damaged at random, and none stopped it.

### Not verified

- Two fingers on a real touchpad.
- A photo of 200 megapixels on a phone with little memory. In JPEG it takes about 1.1 GB for a moment, the first time.

## 1.12.1 — 2026-12-25

Importing from Evernote again no longer takes away what it does not bring, and says each time which notes are still not whole. The headings of a note can be gone through with a mouse as with a finger.

### Changed

- **The headings of a note, with a mouse.** The faint marks at the edge of a note are now the tab a telephone has, beside the scroll bar. It moves along with the note. While it or the scroll bar is dragged, the note's headings are listed beside it and the one the note is at is marked; the list also opens under the pointer that rests on the tab, and by Enter. While the note is moved by the wheel or by keys, the tab names the heading the note is at and leaves the text free.

### Fixed

- **A note brought up to date by a later import lost its pin and the picture chosen for it.** The newer form from Evernote took the place of the whole note, and what is said about the note beside what is in it went with the old one. It was not brought again either, since each pin is offered once. Both now stay. A library in which this has happened gets them back, in their order, with the next import from Evernote on this computer, one time; what is taken down after that stays down.
- **The earlier versions kept of a note were lost when a newer form of it arrived**, from Evernote or from another device. They now stay, with the attachments they had, so that what was there before can be gone back to.
- Putting an earlier version of a note back no longer unpins it.
- **Highlighted text with a colour of its own was drawn in the note's ink** where it was bold as well, or a link. That came with 1.12.0, which made highlighted text readable on a dark screen. The note itself was not changed.
- **A note that came without attachments Evernote does not have on the computer was named only once.** Every later import passed it over in silence. It is now named each time, until it is whole.

### Compatibility

Nothing changes in a library or in the folder of a storage.

### What was verified

- The interface's tests (356), the core's (245, and 13 round trips) and the shell's (29), and the browser check, with a step for the headings under a mouse and one for the colour of highlighted text.
- **The built Windows application**: 35 checks, and 24 of synchronization.
- **Against Evernote's own data**, for a library of 4,845 notes: a copy of a library that had lost three pins and a thumbnail got them back, in their order, by importing again; and a new import has every note with its title, dates, notebook, tags, tasks and text, and 7,805 files of attachments that have the hash they are kept under. Five notes lack attachments that Evernote does not have on that computer, and are named. How the notes are drawn was held against their markup, letter by letter: of 4,600 without a clipping 4,135 lose nothing of their look, where it was 4,117 of 4,591 with 1.10.0.

### Not verified

- The Android package is built, and was not tried on a device. What is new in it is the core's part; the handle with the headings is as it was.

## 1.12.0 — 2026-12-25

Notes can be counted by when they were written, a note to link to can be looked for with everything the list of notes can be searched and filtered with, and photos in HEIF are shown. All notes of a long list can be selected at once. On a telephone, a note is made larger from edge to edge, and the handle it is scrolled by shows its headings.

### Added

- **Timeline: how many notes were written when.** A new screen beside **Linked notes** with a bar for each month of the year (January to December, all years together), each day of the week, each year, each month, or each day. The date counted by is that of creation or of the last change; the bars go from the newest, from the oldest, or from the most notes; and the same search and filters as in the list of notes narrow what is counted, with the notebook among them. A bar of a year, a month or a day lists its notes when it is pressed, and Back returns to the chart as it was left. A bar of a month of the year shows that month year by year, and one of a weekday its days. The library counts once, by day, and only the bars in view are drawn: five thousand notes over twelve years, which is some 3,500 days, are counted in about 20 ms.
- **The note to link to is looked for with search, filters and the whole library.** **Link to a note** listed the first twelve notes a word was found in. It now lists every note there is, or every one found, by what the search box of the list understands and by the same filters, with the notebook, the date and the place the words were found in; the arrow keys go through them and Enter chooses. Words that are selected in the note are what is looked for first.
- **Photos in HEIF (`.heic`, `.heif`)**, which telephones write when they are set to save space, are shown in a note, in the list, and large; text in them is recognized where that is supported. The file that was added stays the file that is kept, synchronized, exported and shared, to the last byte: a JPEG is made of it only to be shown, on the device, and is not part of the library. The decoder is `heif-oxide`, with `rust_h265` for the picture itself, both written in Rust. What it does not read (a sequence of pictures, pictures with 4:2:2 colour, more than 100 megapixels without a small picture inside) is an attachment as before.
- **The headings of a note at its edge.** In a note with headings, the handle it is scrolled by on a telephone is a tab with a few lines on it, one for each heading near by. While it is held, the note's headings are listed beside it, each set in by its size, and the one the note is at is marked as it moves. Pressed without being moved, the handle leaves the list open, and a heading pressed in it is gone to. With a mouse, small marks at the edge of the note stand for the headings, and the list opens over them.

### Changed

- **A note that is made larger is larger as a whole.** The text grew inside a frame that stayed: the margins at its sides, its title and its tags kept their size, and the text was cut off at the margins. Title, tags, margins and text now grow together, and the note moved sideways has the window from edge to edge. The buttons over the text keep their size and their place.
- The names offered while a tag is typed, and while a notebook is named on import, are a list of Bever's own.

### Fixed

- **Selecting all notes selected only those that were loaded**, a hundred or so of a list of thousands, and more as it was scrolled. It now selects every note listed, without loading them; a note can be taken out again, and a selection that is searched further is what is left of it. The buttons wait while thousands of notes are changed, and say so.
- **The handle of the list said “4,842 of 4,845” at the very end.** It counted the note at the top of the window, and the last ones are under it. It now says the first at the top and the last at the end.
- **On Android, the names offered for a tag were drawn wrongly from the second letter on.** They were the WebView's own list, over the keyboard's changes of the window.
- On a dark screen, text highlighted in one of Evernote's pale colours was light on light and could not be read.

- Two tools Bever is built and tested with, `vite` and `parse5`, are brought to versions without a known weakness. Neither is part of the application.

### Compatibility

Nothing changes in a library or in the folder of a storage. An earlier version shows a photo in HEIF as an attachment, as before.

### What was verified

- The interface's tests (356), the core's (242, and 13 round trips) and the shell's (29).
- **The browser check**, in windows of a computer's and of a telephone's size, with a step for each of the changes above.
- **The built Windows application**: 35 checks, among them a photo in HEIF that is shown in its colours and kept to the byte, and 24 of synchronization.
- **On a telephone (Galaxy S23 Ultra, Android 17)**, in a test application of its own with a made-up library of 4,842 notes: all of them selected 0.2 s after the press and pinned in 0.7 s; the handle of the list ends at the last note; the timeline drawn 0.6 s after the press and moved at 120 frames a second; a tag typed letter by letter on the telephone's own keyboard; three photos in HEIF of 1 to 12 megapixels shown; a note made larger from edge to edge; nine headings gone through by the handle; a note found and linked to. **Share…**, new in 1.11.0 and not tried on a device then, opens Android's sheet.

- **Damaged photos**: some 70,000 files made by damaging four photos in HEIF at random were given to the decoder. None made it fail in a way that would close the application, and none took longer than a tenth of a second.

### Not verified

- A photo taken by the telephone itself in its high efficiency setting: the photos tried were public samples of other telephones.
- The recognition of text in a photo in HEIF, beyond that such a photo is handed to it.
- A tablet.

## 1.11.0 — 2026-12-12

Three things that were asked for after 1.10.0: the heading of a section beside the notes stays at the top while the section is gone through, a long name goes on in the next line on a computer as it does on a telephone, and an attachment can be shared on Android.

### Added

- **An attachment can be shared on Android.** Its menu had **Open with system app** and **Save as…**; to send a file to someone it had to be saved first and looked for in another application. The menu now also has **Share…**, which opens Android's own sheet for it: a messenger, mail, a cloud, a printer, whatever takes a file there. The other application is given a copy under the attachment's own name, as when it is opened, and may read that one file once. A computer has no such sheet and is not offered it: there a file is saved or opened.

### Changed

- **The heading of Shortcuts, of Notebooks and of Tags stays at the top of the list beside the notes** while what is under it is gone through, and the next one takes its place when it comes. A section that was unfolded and gone far into had to be gone back up to be folded; it is now folded from where one is, and the list is then brought to the folded section, so that it is in sight and not somewhere above.
- **A name longer than its row goes on in the next line on a computer as well.** Since 1.8.3 it did so on a telephone and a tablet, and on a computer it was cut with three dots and shown whole to a pointer that rested on it. It is now whole in both: the names of notebooks, stacks, tags and shortcuts beside the notes, on their own screens, among the tags of the filter, in a menu, and as the heading of a list, which stays four lines at most. Under a note in the list the notebook and the title are one line each as before: the list is a preview.

### Fixed

- A pattern in `scripts/measure-quality.mjs` that could take very long on a file made for it (found by CodeQL; the script reads Bever's own source and is not part of the application).

### Compatibility

Nothing changes in a library or in the folder of a storage.

### What was verified

- The interface's tests (339), the core's (236, and 13 round trips) and the shell's (28).
- **In the browser check**, in a window with a mouse and in one of a telephone's size under a finger: the heading of the notebooks is held at the top of the list when the list is gone into them; folded from there, the section is in sight, and is unfolded again; a name of 54 letters is whole beside the notes and takes more than one line. A computer's menu of an attachment has no **Share…**.
- **The built Windows application**: 33 checks.
- **The Android package** is built with the sharing in it.

### Not verified

- **Sharing was not tried on a device.** No telephone or tablet was connected. It hands the file on by the same provider, with the same grant to read it once, as **Open with system app** does, which was tried on both.

## 1.10.0 — 2026-12-10

Text that Evernote encrypted can be read in its note with its passphrase. The picture of linked notes is coloured by how much each note is joined to, names the notes joined to most first, and has a switch for the names. The bar to find by in a note is at the top of the note. And every note of a library imported from Evernote was held against what Evernote wrote of it, which found four ways in which text lost its look: all four are put right, for notes that are already imported as well.

### Added

- **Text that Evernote encrypted can be read.** A note showed such text as a mark that said it was encrypted, and that was all. The mark now has **Show**: the passphrase is asked for, with the hint Evernote kept, and the text is shown in its place in the note until it is hidden again or the note is left. A passphrase that is not the right one is said to be so. Neither the passphrase nor the text is kept anywhere, and the note stays as it is, encrypted: it is not stored anew, its date does not move, and nothing of it is sent to a storage. It is the encryption Evernote has used since 2014 (AES with a key of 128 bits); text in the older form is kept as before and said to be one that is not opened.
- **A switch for the names in the picture of linked notes**, beside the buttons that size it, remembered on the device. With the names off, the note that is chosen or pointed at still has its name.
- **A key to the picture's colours**, in its corner.

### Changed

- **A note joined to more notes is deeper in colour, as well as larger.** The notes of the picture were all one colour. They are now in five steps of one hue, by how many notes each is joined to: one, two or three, four to seven, eight to fifteen, more; on a dark screen brighter the more. A note that much leads to or from is seen to be one before anything is read. The colours are told from the ground they are on as WCAG asks of what is not text, on a light screen and on a dark one. The drawing is no slower for it: a fill for each step where there was one.
- **From afar, the names are those of the notes joined to most.** The picture named as many notes as had room, the ones with most links first; where there was room, a note with one link was named beside one with twenty, and from afar the names said little. A note is now named only if it is among the first few in sight by how much it is joined to (sixteen in a wide window, eight on a telephone) or is drawn large enough, which a note with more links is sooner. Looking closer brings the names of the rest, the larger notes before the smaller. Among notes joined to as many, the one more notes lead to comes first.
- **The bar to find by in a note is at the top of the note and stays there.** It lay in the text, a little below the note's first line, over what was written there, and moved away with the note when the note was moved. It is now under the note's buttons, at the right, out of the text, in a note that is written in and in one that is read only, and the note moves under it.

### Fixed

Every note of a library of 4,836 that was imported from Evernote was held against what Evernote itself wrote of it: for each letter, how it looks as the note's own markup lays it out and as Bever draws it, and how many pictures, files, tables and boxes to tick there are on each side (`scripts/audit-rendering.mjs`). The letters are all drawn; four ways in which they were not drawn as they are in Evernote were found and are put right:

- **Highlights made before 2020 are highlights again.** Evernote marked a highlight differently then (`-evernote-highlight`), and notes of those years still have it so. Bever kept the mark and did not draw it: the text was there, without its colour behind it. 319 notes of that library have such highlights.
- **Text keeps the font, the size and the colour that the block it is in gives it.** Evernote writes a look on the letters; what was pasted from elsewhere often has it on the block around them: a piece of code copied from an editor is one block that names a font of one width and a size. Bever read a look from the letters only, and showed such text in the note's own font, size and colour. It now reads it from the block as well, and so also bold, slanted and underlined. A dark grey or black that a page names for its ordinary text is left to the note's own ink, which looks the same on a light screen and can be read on a dark one. Fixed-width text was shown in the note's font in 121 notes and is in 31; a size was not shown in 320 and is not in 149, most of them blocks of code, which Evernote draws smaller by a rule of its own.
- **`font` elements are read.** Pages written before styles were name a colour, a font and a size in a `font` element, and what was pasted from them still does; 212 notes have them. They were shown as plain text.
- **Text is centred, or set to the right, when the table, the cell or the block around it says so**, by a style, by `align`, or by `center`, and not only when its own line does. Centring was lost in 57 notes, of 12,500 letters, and is in 39, of 2,500.

Opening a note stores nothing, with these as before: all 4,836 notes were opened four times over by the comparison, and none was stored anew or given another date.

What is still not drawn as Evernote draws it, in that library, and is left as it is for now:

- Text set in from the left by a block around it, not by its own line: 43 notes.
- A colour behind a whole block, and behind a cell of a table: 60 and 29 notes. On a dark screen such a ground would leave the note's light text unreadable, and it is not drawn until that is answered.
- Code pasted with its colours in a `pre` is a block of code, in one colour: about a hundred notes.
- A list inside a list that was pasted from a web page with its own markup around the items is one list: 16 notes.
- A colour behind letters that is no highlight of Evernote's: 87 notes.
- Pictures that live on the web are shown on request, not at once: that is meant, since asking for them tells their server when the note was opened.

Not compared: how Evernote's own window draws a note. What Evernote draws by a rule of its own and not by a style in the note (the size of a heading, the ground of a block of code) is therefore not held against Bever here.

- Nothing a person sees, but the code was gone through for what is reported to go wrong in code written with an AI, and what was found is put right: five functions nothing called are removed, three pieces of code that stood twice are one each, a failure that was dropped in twenty-one places is accounted for in each, and the list of storages in Settings shows the answer that was asked for last. What was measured, and how to measure it again, is in [Reviews](docs/reviews.md#code-quality).
- The README said that every device must run the same version, which has not been so since 1.0.0; described the sign-in to pCloud as it is for someone who builds Bever, not for someone who uses it; and said that the Android build is not run on a device. All three are put right, and its pictures are taken again, with one of the picture of linked notes.

### Compatibility

Nothing changes in a library or in the folder of a storage.

## 1.9.0 — 2026-12-10

The notes that are joined by links can be seen as a picture, drawn for as many of them as a library has. A list of notes can be narrowed to more kinds of what the notes have in them: links to notes, links to the web, and the kinds of attached file by name. And three things that were asked for after 1.8.3: a link to a note is told from a link to the web, the tags in the heading of a list are joined by a word that is not taken for part of a name, and a heading stays a heading however much it names.

### Added

- **A picture of the notes that are joined by links.** **Linked notes**, under **All notes** in the sidebar, shows every note that leads to another or is led to as a dot, larger the more notes it is joined to, with a line for each link, so that what belongs together stands together and what everything leads to is in the middle of it. A finger or the mouse moves the picture; two fingers, the wheel or the buttons make it larger and smaller; the notes are named as far as there is room, the ones with most links first, and all of them once they are looked at closely, each with its notebook under its name. A note that is touched or clicked says its title and where it is kept, lists what it links to and what links to it, and is opened from there; each note in those lists is chosen in turn by a touch, which is also how the picture is gone through without seeing it. A note is found by its title in the field above. Back from a note that was opened returns to the picture as it was left. The trash is left out, and so are links to notes that are gone.
- **It is made for many notes.** The links are kept in a table of their own, which the database itself keeps note of changes for, so that asking for the picture reads the notes written since the last time and no others: in a library of 4,841 notes the first asking took 58 ms and every later one about 1 ms. The notes are arranged away from the page, which can be used meanwhile, and the picture is drawn on one surface and only as far as it is in sight. Five thousand linked notes are arranged in about five seconds and drawn in under two milliseconds on the computer this was measured on; fifty thousand are arranged in half a minute, with the picture to be used meanwhile, and drawn in seven.
- **More kinds of content to filter by.** **Contains** in the filter had images, audio, video, PDF, attachments, checklists, tables, code blocks and links. It now also has **Links to notes**, **Links to the web** and **Encrypted text** among what is written in a note, and among what is attached **Documents (Word)**, **Spreadsheets (Excel)**, **Presentations (PowerPoint)**, **Markdown files**, **Text files** and **Archives (zip)**, under two headings. A file is known by what it says it is or by the end of its name, since a file that came through another program often says only that it is a file; the formats of LibreOffice count with those of Office, and CSV with the spreadsheets. In the search box these are `contains:notelinks`, `weblinks`, `encrypted`, `word`, `excel`, `powerpoint`, `markdown`, `text` and `archive`.

### Changed

- **A link to another note is known from a link to the web.** The two looked the same. A link to a note of the library now has the outline of a note before its words, the same one as on **Open note**; a link to the web, or to a note of Evernote that was not imported, has none. The mark is drawn by Bever and is no part of the note: nothing changes in what is stored, synchronized or exported.
- **The tags in the heading of a list are joined by one kind of word, set apart from their names.** With several tags ticked the heading joined their names with "+" when all were asked for and with "or" when any was, in the letters of the names, so that either could be read as part of a name. It is now a word in both cases, "and" or "or", smaller and lighter than the names.
- **More than three tags are counted in the heading, not named.** With many tags ticked on a telephone the heading named every one and took the whole screen, over the search box and the list. It now says "Any of 36 tags" or "All of 36 tags"; the names are in the filter, where the ticked tags come first, and a pointer that rests on the heading is shown all of them.

### Fixed

- **The heading of a list is never more than four lines on a telephone or a tablet.** Since 1.8.3 a long name goes on in the next line there, without an end to it: a name of 255 letters, the longest there can be, pushed the search box out of its place. After four lines the name is cut with three dots; the drawer shows all of it.

### Compatibility

Nothing changes in the notes of a library or in the folder of a storage. The library's database gains two tables for the links between notes, which hold nothing that the notes do not, and three triggers in plain SQL that keep them; an earlier version opens the same library, does not read them, and keeps them in step while it writes.

The application now carries `d3-force` (ISC licence) for arranging the picture.

### What was verified

On a telephone (Android 17, a screen that is drawn 120 times a second), in a copy of the application installed beside the one in use under an id of its own, with a library of made-up notes and nothing else: the picture of linked notes with real touches and swipes, two fingers, the keyboard and Back; the new kinds of the filter, chosen in Android's own list, which shows the two headings; the heading of a list of tags; a long heading; and the mark of a link to a note. With 3,000 linked notes the links were read in about a second, the notes were at rest four seconds after the tap, and the screen drew every 8 ms throughout, as fast as it can. With 20,000 the reading took as long, the notes were at rest after twenty seconds, during which a note was found and chosen, and the screen still drew every 8 ms while the picture was moved, with all of it in sight and looked at closely.

On a computer: 236 tests of the Rust core, 13 of the round trip and 29 of the shell; 319 of the interface; the browser check, which now also opens the picture in a wide window and on a telephone's, goes through it by touch, mouse and keyboard, and draws five thousand notes; 32 checks of the Windows application, among them a link made while writing, the filter by it, and the picture; and 24 of its synchronization. `cargo audit`, `cargo deny`, `npm audit` with the signatures, `osv-scanner` and `gitleaks` found nothing new.

### Not verified

On a tablet. On the telephone with a library of one's own, which was not touched.

## 1.8.3 — 2026-12-09

Bever was tried in full on a tablet, upright and on its side, where it had only been on a telephone and a computer before. A tablet on its side has the wide layout of a computer under a finger, with a keyboard on the screen over half of it, and that had not been met. What it showed is put right here, together with three things that were asked for: choosing several tags in the filter without typing again, the box that ticks a note in the middle of the note, and names too long for their row shown whole.

### Changed

- **Several tags that were typed for can be chosen one after the other.** In the filter, a tag that was ticked ended the looking: what was typed was cleared and the keyboard went away, so that three tags with one word in their names were typed for three times. What was typed now stays, and so does the keyboard. A tag that is ticked stays where it was found, ticked, among the others that were found, so that nothing moves under the finger; with nothing typed the chosen tags come first, as before. The cross in the field clears what was typed and leaves the keyboard for the next word. Once the keyboard was put away with Back, a tick does not bring it up again.
- **The box that ticks a note is in the middle of the note's height.** It stood at the top, beside nothing in particular in a note of few lines, whose text is in the middle. The whole strip beside the note ticks it.
- **A name longer than its row is shown whole where there is no pointer to rest on it.** On a telephone and a tablet a long name of a notebook, a stack, a tag or a shortcut was cut with three dots in the drawer, on the screens of notebooks and of tags, among the tags of the filter, in a menu and as the heading of the list of its notes, and the only way to read all of it was to rename it. It now goes on in the next line in all of these. Under a note in the list the notebook is still cut to one line, and so is the note's title: the list is a preview, and the note shows both whole. On a computer the rows keep to one line, and the name is shown whole to a pointer that rests on it in more places than before: on notebooks, stacks, the heading of the list, the tags of the filter and the titles in the list.

### Fixed

- **A finished synchronization counts the notes that arrived.** A device that already has the library and is connected to a second storage that holds the same notes reads each of them once to see that it is the same, and the result then said "4841 downloaded" although nothing had changed. A note that was only compared is no longer counted.
- **On a tablet on its side, the note has its room above the keyboard.** The buttons over a note stood in three rows there, and with the keyboard up one line of the note was left to be seen under them. Under a finger they are now one row that is moved sideways, in a wide window as in a narrow one; more than two thirds of what the keyboard leaves is the note.
- **On a tablet on its side, what is pressed is as large as a finger needs.** The rows of the sidebar, their three dots, the small buttons of its headings, the buttons over a note, the choices of a menu, "Filters", the order of the screens of notebooks and tags, and "select all" were as small as a mouse needs: 22 to 30 high. They are 32 to 40 there now. The narrow layout had rules of its own for this and is as it was.
- **Turning a tablet leaves nothing open that cannot be seen.** A drawer that was open when the tablet was turned on its side stayed open in name, with the sidebar beside the list: Back then did nothing once, and the drawer lay over the note when the tablet was turned upright again. It is closed when the window becomes wide.
- **A keyboard that is plugged in works from the start on Android.** Ctrl+N or Ctrl+K pressed first thing after Bever was opened did nothing at times, until the screen was touched once. The page now has the keys from the start.
- **Closing "find in this note" under a finger does not bring the keyboard up.** The keyboard was given back to the note's text, which on a touch screen brought it up again right after Back had put it away.
- **The date under a note in the list stays on one line** beside a long name of a notebook, which pressed it into two.
- **Android calls Bever's notifications "Sync"**, not "pCloud sync": they are those of every storage. What was chosen for them in Android's settings stays as it was.
- **No keys to press together are shown where there are none**: "Ctrl K" in the search and "Ctrl N" in the empty pane are left out under a finger, as "Ctrl N" on the button already was.

### Compatibility

- **Nothing changes in a library or in the folder of a storage.** This version reads and writes both as 1.8.2 does, and synchronizes with every version since 1.0.0.

### What was verified

- **On a tablet** (11 inches, Android 13, its web view at Chrome 158), with a build of this version whose page can be driven from a computer, by touches, keys and turns made through Android's own input. Upright it is 753 wide and has the narrow layout, on its side 1204 by 681 and the wide one. A first start, the import of an export through the system's file picker, and then on its side and upright: the filter with all and any of the chosen tags and several tags typed for and ticked with the keyboard staying (31 checks each way); the settings with both themes and a help link, a dialog that asks for a name above the keyboard, a picture and its editor drawn on by a finger and by the tablet's pen, a PDF, a checklist, a table and a long note (29 each way); the screens of notebooks and tags, notes ticked and tagged together, the search, the information of a note and the note alone (22 and 20). On its side: a note written with the keyboard on the screen, with the caret in view after many lines and 272 of the 372 that the keyboard leaves given to the note; the sidebar, a menu and a long press (19). Turning it with a note, the drawer, the filter, the settings, the keyboard and a preview open (23). A sketch made and changed in both layouts; finding in a note, the lock, the trash, an export and an attachment through the system's screens, and the system's light theme (14); Ctrl+N and Ctrl+K first thing after a start (4); the system's font at 1.3; Bever in a window of its own, 1144 by 706; three cold starts, each drawn in under half a second.
- **Synchronization between the tablet and a computer**, over pCloud's WebDAV server in a folder of the test's own that was removed afterwards. The tablet began the library there; a computer with 1.8.2 joined it, changed a note, wrote one and put one in the trash; the tablet changed the same note, tagged another and wrote a third. After a run each the two libraries held the same, compared by a hash over every note with its text, notebook, tags, attachments and trash: 18 notes, with both forms of the note changed on both, and later 21 with 14 attachments. Android's question whether Bever may send notifications came with the first run; refused or allowed, the runs went on.
- **Long names** in a window 360 wide with a finger for a pointer, in the browser the applications are built on: a notebook, a tag and a note with names of 54 to 75 letters were cut in six places, and are whole in all but the two that are meant to stay previews, the title and the notebook under a note in the list. On the tablet the same names are whole in the drawer, as a heading, on the two screens and in the filter.
- **In the browser check**: a tablet's window on its side and upright (the sizes of what is pressed, the one row of buttons, no keys shown, the drawer through two turns, a long name in the drawer and as a heading), the box of a note in the middle of its height, and several tags ticked with what was typed staying, by a mouse and by a finger.
- Automated: 230 tests of the Rust core, 13 of the round trip and 29 of the shell; 297 of the interface; the browser check; 28 checks of the Windows application and 24 of its synchronization against stand-ins. `cargo audit`, `cargo deny`, `npm audit` with signatures and `osv-scanner` find nothing, and `gitleaks` no secret in the change.

### Not verified

- **On a telephone**, the changes were tried in a window of a telephone's width in the browser check and on the tablet held upright, which has the narrow layout at 753 wide; no telephone was connected for this version.
- **With a keyboard that is really plugged in**: the keys were sent by Android's own input as from a keyboard. With a screen reader the tablet was not tried.
- **pCloud and Google Drive as storages on the tablet**: their sign-in needs the account's owner. WebDAV was used there, against pCloud's WebDAV server.

## 1.8.2 — 2026-12-09

A storage is no longer taken at its word. One attachment of 7,799 that a computer had sent to pCloud is given out by pCloud with other bytes in part of it. A phone that synchronized with that folder could not receive it, and stopped there every time, with half the library still to come. An attachment that arrives damaged now costs its note and nothing more; it is asked for again of the devices that have it; and when the storage does not give it back even then, it is kept there in a second form that it does.

### Fixed

- **An attachment that arrives damaged no longer ends the run.** A device that receives an attachment has always compared it with its name, which is what its content adds up to, and stopped the whole run with "the attachment … arrived damaged" when it was not that: at the same attachment in every run, so that nothing after it ever came. It now fetches the attachment a second time, and when it is still not the attachment, leaves the note that has it for later and goes on with all the others. The run ends as complete and says which notes were left: “_Title_” was left for later: the storage holds an attachment of it damaged. Nothing is kept of the damaged file; before, it stayed on the device under a name of its own, belonging to no note.
- **A damaged attachment is asked for again, and sent again by a device that has it.** The device that could not receive it writes its name into a small file in the library's folder, `wanted.json`. Every device reads that file in a run when something is in it, and sends what it has of the attachments named over what the storage holds. The device that asked does not fetch the damaged file again in every run meanwhile.
- **What was sent again is fetched, to see what the storage gives back.** pCloud took the attachment a second time, said rightly what it adds up to, and went on giving out the damaged one: it knows content it already holds and keeps one copy of it. An attachment the storage does not give back is therefore kept there a second time, in a folder `salted` beside `blobs`, with sixteen bytes of chance in front of it, which makes it content the storage has never seen. That is fetched as well, and only what comes back whole is struck from `wanted.json`. A device that needs the attachment takes it from `salted` when it is there, and does not fetch the damaged file at all.
- **What is sent to pCloud and to Google Drive is compared with what they say they hold.** Both answer an upload with what the content they took adds up to (pCloud a SHA-256 or an MD5, Google Drive an MD5). Bever did not look at it: a request that ended well was a file stored. A file that is not held as it was sent is now taken away again and sent anew, in the same run, and counts among the requests that were made again. It costs no request more. This finds a file that changed on its way; it did not find the attachment above, which pCloud took whole and gives out damaged. A WebDAV server says nothing of the kind.
- **What a finished run lists is headed by what it is.** The list was headed "1 note was not uploaded" also when the note was one that could not be received. It is now headed "1 thing was left for a later run".

### Compatibility

- **The folder of a library is as it was**, with one small file more when an attachment is asked for, and one folder more when a storage did not give an attachment back. Versions 1.0.0 to 1.8.1 take no notice of either, and go on synchronizing with the folder as before.
- **A device with an earlier version still stops at a damaged attachment**, and does not know the second form: where a storage holds an attachment damaged, every device needs this version to receive its note.

### What was verified

- **In the storage where it happened.** The folder holds the library that the computer sent, 4,841 notes. The phone had stopped at the attachment in every run. With this version on both, the phone first received everything but the one note. The computer then sent the attachment again as it was: pCloud took it, and the phone still could not receive it, which is how the second form came to be. With that in place the phone asked once more, in a run of 6 seconds that fetched the 15 MB file twice; the computer sent the attachment, fetched it, found it damaged still, sent the second form and fetched that whole, in one run of 20 seconds; and the phone received the note and its attachment in a run of 5 seconds, with nothing left for later. The second form in the folder is the attachment behind its sixteen bytes, and nothing is asked for any more.
- **What pCloud does with that attachment**, by asking pCloud itself and not the drive it mounts: it says of the file a SHA-256 that is the attachment's; each of the two servers it names for the file gives it out with other bytes in part of it, and not the same part; the same content sent to another folder is given the same content number by pCloud and comes back with the same damage; the same content with one byte more, with one byte in front, or from the damaged part on, comes back whole. All 7,799 attachments in the folder were read and compared with their names: that one is damaged, no other.
- **With pCloud itself, in a folder of the test's own**, with that attachment in a note: a second library is left without the note and asks; the first sends the attachment again, finds that it does not come back, sends the second form and finds that it does; the second library then receives the note and the attachment whole, and a third, new to the folder, receives both in its first run without fetching the damaged file. Every file of a run is confirmed by its content when it is sent (17 of 17 in a first upload of twelve notes and three attachments), with as many requests as before, and a run with nothing to do still makes two.
- **In tests**: a storage that holds other bytes under an attachment's name costs the receiving device that one note, is asked for the attachment once and not fetched again, is given it anew by the device that has it, and the note then arrives whole; a storage that holds the attachment damaged whatever is sent is given the second form, from which the device that asked and a new one receive it; one that gives back neither form leaves the attachment asked for and says so; with nothing asked for, a run makes its two requests and no others. A file pCloud says it holds otherwise than it was sent is removed and sent again.
- Automated: 230 tests of the Rust core, 13 of the round trip and 29 of the shell; 294 of the interface; the browser check; 28 checks of the Windows application and 24 of its synchronization against stand-ins, where the stand-ins for pCloud and Google Drive now say what each file they take adds up to. `cargo audit`, `cargo deny`, `npm audit` with signatures and `osv-scanner` find nothing, after `serde`, whose version 1.0.229 its authors withdrew, was brought to 1.0.230.

### Not verified

- **How the attachment came to be damaged in pCloud is not known**, nor when. The computer sent it in a run that made no request twice, the file on the computer is whole, and pCloud's own checksum of the file is the right one, so what pCloud took was the attachment. What it gives out is not, and differs between its servers.
- **Google Drive's part was run against a stand-in only**, not against Google: the comparison uses the checksum Google has always sent with a stored file, which Bever already kept as the file's version.
- **The second form was run with pCloud and in tests.** With a WebDAV server and with Google Drive it is the same code, and was not needed there.

## 1.8.1 — 2026-12-09

Bever 1.8.0 was tried on a phone, which the reviews of 1.8.0 had left open: the published package itself, and a package of the same source that can be driven from a computer. Most of what was tried holds. Two things did not and are fixed here: a sketch looked coarse once it was saved, and several things a finger presses were smaller than they should be. One thing did not work and was not Bever's to fix: Google refused the sign-in from Android until custom URI schemes were switched on for Bever's Android client in the Google console. That was done the same day, and Google Drive was then added on the phone.

### Fixed

- **A sketch is sharp once it is saved.** Its picture was saved with one pixel for each one it was drawn with. A phone's screen has close to three where a sketch counts one, so the saved picture was stretched over them and looked coarse beside what had just been drawn: on the phone it was tried on, the picture had 0.36 pixels for each pixel of the screen under it. A sketch is now saved with three pixels for each one it is drawn with (two for a very large one, one where even that would be too large), and is shown as wide as it was drawn. A sketch made before looks as it did until it is opened and saved again, and is sharp from then on, at the size it had in the note.
- **What a finger presses is at least 24 by 24**, measured on a phone: the arrow that leads back from a note was 18 wide and is 44, the lists to choose an order and a notebook from were 15 high and are 32 on a touch screen, and "Clear filters", the help of the search box and "Include trash" in the filter panel are 24 high. The places to type a search and a tag in fill the boxes they are drawn in, where only the line of text in the middle took a press. A box to tick in a note is drawn as before and takes a press 5 further out on every side.
- On a touch screen the button for a new note no longer names keys to press together.

### Compatibility

- **Nothing changes in a library or in its folder at a storage.** Devices that run 1.0.0 to 1.8.0 go on synchronizing with the same folder beside devices that run this version.
- **A sketch saved by this version and then changed in an earlier one** is saved there with one pixel for each one drawn, as before, and is shown about a third as wide in the note. Its strokes are whole; it can be made wider again by hand. Opened and not changed, it is shown there as it is here.

### What was verified

On a Samsung Galaxy S23 Ultra with Android 17, by real taps, keys and Back sent from a computer, and read through the web view's debugging port:

- **The published package of 1.8.0** installs on a phone without Bever, is not debuggable there (the system refuses to act as it, and its web view offers no debugging), starts five times of five from nothing, and is the application the phone opens for both sign-in links.
- **An export chosen in the phone's own file picker** is imported: twelve notes, two attachments, three tags.
- **All of them, or any of them**: every count, the heading, the tag just ticked staying in view, Clear filters, Back (19 checks). `any:` in the search box, and the help of the search box.
- **Settings, dialogs and previews**: light and dark, the links to the guide and the privacy page opening in the browser and Back coming home, a dialog that asks for a name with its field above the keyboard, a picture marked and saved at the size it had, a PDF drawn sharp for the screen, a checklist, a wide table, a long note (27 checks). The earlier passes over writing, tags, sketches, the trash, notebooks, the screen turned on its side and Back were run again.
- **Synchronization between the phone and a computer** over a real WebDAV server (pCloud's), in a folder of the test's own: the library the phone started arrives at the computer; a note changed, one written and one put in the trash on the computer, and a note changed, one tagged and one written on the phone, arrive at the other; a note changed on both is kept twice; a run after that has nothing to do; and the two libraries then hold the same, note by note.
- **pCloud's own sign-in on Android**: the browser hands it back to Bever by its link, and the library is given to pCloud as a second storage beside the first.
- **Google Drive on Android**, once Google took the sign-in (see below): the browser hands it back to Bever by its link in a few seconds, a library is started in a folder of its own beside one that was in the Drive already, and a run gives it a note with its sketch.
- **With TalkBack** (17.1) switched on, what it says of five controls was read from its own display of speech: the search box ("Search notes. Edit box"), the menu of a notebook ("Actions for Inbox. menu pop-up button"), the choice of any tag ("Not ticked. In group, option 2 of 2. Any of them. Radio button"), a tag in the filter ("not ticked. ptred. Tick box"), and a note in the list, which is read by its title, its first words, its time and its notebook.
- **The two fixes**, in the package of 1.8.1 on the same phone: a sketch drawn there has three pixels of picture for each one it is drawn with and 1.07 for each pixel of the screen, where 1.8.0 had 0.36. A sketch drawn with 1.8.0 on that phone opens in 1.8.1 with its stroke, takes another, and is then as sharp, at the scale it had in the note; closing and saving it takes a second, as before. The sketches went on to the computer, and the two libraries hold the same. Nothing to press on the list, in the filters, in the navigation or in a note is smaller than 24 by 24, and the head of a note holds its arrow, the words of its state unshortened and its six buttons inside the window.
- Automated: 222 tests of the Rust core, 13 of the round trip and 29 of the shell; 294 of the interface; the browser check, which now holds a saved sketch to three pixels for one and the sizes named above; 28 checks of the Windows application and 24 of its synchronization against stand-ins. `cargo audit`, `cargo deny`, `npm audit` with signatures and `osv-scanner` find nothing.

### Not verified

- **Google Drive on Android was refused by Google at first**, with "Custom URI scheme is not enabled for your Android client" (error 400). That is a switch of the registration with Google (the Android client, under Advanced settings), not something in the application, and Google takes some minutes to act on it. With it set the sign-in works, as said above. What was not tried with Google Drive on the phone is the way back: notes arriving from it at another device, which was tried with WebDAV.
- **TalkBack was not driven by its gestures.** Touches sent from a computer go past it, so the focus was given to each control by program and TalkBack followed. Whether everything is reached in a sensible order by swiping was not tried.
- Adding a WebDAV storage took 28 seconds on the phone, against 10 on the computer, for the same server; where the time goes was not looked into.
- The Windows installers were built and not run, as before.

## 1.8.0 — 2026-12-08

Notes can be listed by any of several tags as well as by all of them. Bever was reviewed against four checklists that are not its own, for usability (Nielsen's heuristics), accessibility (WCAG 2.2 AA), architecture (ISO/IEC 25010) and security (OWASP MASVS), and scanned for known vulnerabilities, licences and secrets; what was found is fixed here or recorded as open in [docs/reviews.md](docs/reviews.md).

### Added

- **All of them, or any of them.** With several tags ticked in the filter panel, the list has the notes that have all of them, as before, or the notes that have any of them. With any of them a tag adds its notes, so the panel offers the tags of every note of the place and not only of those listed, each with how many notes it stands for. The title of the list joins the tags with "+" or with "or". **Clear filters** goes back to all of them.
- **What the search box understands** is in the filter panel, folded away until it is asked for: words and phrases, `any:`, `-`, `intitle:`, `tag:`, `notebook:`, `stack:`, dates, `contains:` and `todo:`.
- **Guide**, **Report a problem** and **Privacy** in Settings open the pages in the browser.
- Escape closes the filter panel, and leaves the keyboard on the button that opened it. While something is typed to find a tag, the first Escape clears that.

### Changed

- **Text is easier to read.** Dates, hints, the headings of the sidebar's boxes and other text that says less than the rest had too little contrast with what it is written on; all text now has 4.5 to 1 or more, on a light screen and on a dark one. On a dark screen the **New note** button and others of the accent colour are written in dark, where white could hardly be read.
- **Dialogs work with a keyboard.** A dialog takes the keyboard when it opens, Tab stays among its own controls, and when it closes the keyboard is back on what opened it. This is so for Settings, the import, the dialogs that ask and confirm, the previews, and the editors of pictures and sketches.
- **Small buttons are larger.** The arrows that fold a box, a stack or a tag in the sidebar, and the buttons for a new notebook and a new stack, are 24 pixels. A checklist's box is pressed in 24 pixels around it.
- For programs that read the screen: a note in the list is named by what it shows, its title first, where it was "Open note" and the title; and the sidebar, the list, the note's information and the screens of notebooks and tags are named regions.
- On a phone, a tag that is ticked after typing its name is to be seen at the top of the list, where the panel moved down by a row and hid it.

### Fixed

- **Google Drive could not be added on Android.** The package did not claim the link by which Google's sign-in comes back to Bever, so the sign-in ended in the browser. It does now. This was so in 1.7.0, where the sign-in on Android had not been tried.
- **A library that cannot be opened is said so**, on Windows, with the reason and where the library is: a disk that is full, a file another program holds, a database that is damaged. Before, Bever ended without a word.

### Security

- **A request is never followed from a protected address to an unprotected one.** A server that answered a request over `https` by sending it on to `http` at the same host and port was followed, with the password or token of the request. Such an answer is now a failure, said in words. Only the server that had the password already could give that answer.
- **The Android package is not debuggable.** The published package was a debug build, which lets a computer attached to an unlocked phone with USB debugging allowed read the application's own files. It is built without that, and `npm run release:package` refuses a package that has it. It is signed with the same key as before, so it installs over 1.7.0.
- `scraper` 0.29 in place of 0.24, which brought an unmaintained crate; a crate that was withdrawn by its authors is replaced.
- Scans that now run on GitHub: CodeQL on every change, and once a week `cargo deny` (advisories, licences, sources), `osv-scanner` and the signatures of the npm packages, beside `cargo audit` and `npm audit`. Dependabot proposes newer versions once a week.

### Compatibility

- **Nothing changes in a library's folder at a storage.** Devices that run 1.0.0 to 1.7.0 go on synchronizing with the same folder beside devices that run this version.
- **The database says which layout it has**, from the first time this version opens it. Earlier versions do not read that and open the library as before. A later version that changes the layout in a way an older one would read wrongly will raise the number, and this version will then refuse such a library in words instead of opening it; nothing raises it now.
- The Android package is signed with the same key and is named as before.
- For those who drive the interface by its names: a note in the list is a button named by its content, no longer "Open note …", and the screens of notebooks and tags are `main`, no longer a region.
- For those building on `bever-core`: `NoteFilter` has `tag_match` (`TagMatch::All`, the default, or `Any`); `BeverError` has `NewerLibrary`.

### What was verified

- **Import is unchanged by the newer HTML reader.** All 164 private sample exports (10.1 GB, 5,667 notes) were imported by the import program of 1.7.0 and by this one, and the two libraries compared: every note has the same title, text, stored page, attributes, tags and attachments.
- **Accessibility.** axe-core 4.14.1 finds one thing in 62 views of the demonstration (sixteen surfaces, wide and phone-sized, light and dark), where it found six kinds before: the box of a checklist, which is pressed by the label around it. By keyboard: Tab through the list and a note, Settings, the filters, the screen of notebooks and the import shows focus at every stop and none covered; Settings takes focus, keeps it through 80 presses of Tab, and gives it back; Escape closes the filter panel from in it and from its button. No surface is wider than a window of 320 pixels, or than the wide window at 200 %.
- **In the built Windows application,** with a library in a temporary folder: 28 checks with an empty library and 33 with a private export, among them a listing by one tag with any of them asked for; 24 and 23 checks of synchronization with stand-ins for pCloud, Google Drive and a WebDAV server. Started on a file that is not a database, it says "Bever could not open its library, so it cannot start", the reason and the folder, and ends when OK is pressed.
- **Against pCloud itself,** in folders made for the tests and removed after them: the WebDAV self-test passed (214 requests). The pCloud self-test passed in three runs of four; in the first, four checks failed that follow from one listing that pCloud gave as it was before a file was stored, which the run after it made good. It did not happen again.
- **The Android package** was built from the released source and read: version code 1008000, not debuggable, claiming the links `bever:` and `io.github.balakrishnangithub.bever:`, signed with the key 1.7.0 was signed with.
- Automated: 222 tests of the Rust core and 13 of its round trips through ENEX, 29 of the native shell, 289 of the interface, and the browser check. `cargo audit`, `cargo deny check`, `npm audit`, `npm audit signatures` and `osv-scanner` find nothing; `gitleaks` finds nothing in the history.
- **CodeQL** read the interface, the core and shell, and the workflows on GitHub. Of the 23 things its first run found, five were one flaw of the workflows, fixed here: two actions that are not GitHub's own are now named by commit. The other eighteen are in tests and in the stand-ins of the checks, or are not what they were taken for; each is closed with its reason ([docs/reviews.md](docs/reviews.md)). It found nothing in what is shipped.

### Not verified

- **On a phone.** Nothing of this was run on Android. That the package is not debuggable changes nothing in what it does, and it was not started. The sign-in to Google on Android now has the link it comes back by, and was still never made on a phone.
- **With a screen reader.** Neither NVDA nor TalkBack was used; the names, regions and focus were checked by program.
- **Google Drive itself** was not asked again for this version: its self-test needs a sign-in in the browser. The client it shares with pCloud and WebDAV, which is what changed, was run against those two.
- On Android a library that cannot be opened still ends the application without a message.
- The Windows installers were built, not run.

## 1.7.0 — 2026-12-08

A library can be synchronized with Google Drive and with a WebDAV server, such as Nextcloud, as well as with pCloud; and with several storages at once, each of which then holds all of it.

### Added

- **Google Drive.** **Settings & sync → Add Google Drive** opens Google's own page in the browser, where the account is chosen and Bever is allowed its permission; no page of Bever's asks for a Google password.
  - Bever asks for one permission: to see and change the files and folders that it made itself. Nothing else in the Drive is shown to it. The folder chooser therefore shows the folders Bever made, from this device or another that signed in to the same account, and a library is started in a folder Bever makes.
  - What stays of the sign-in is kept in the credential vault of the operating system. To take the permission back, remove Google Drive in Settings and remove Bever in the Google account, under third-party apps and services.
  - No library of Google's is in the application, on Windows or on Android: the sign-in is made in the browser, and the answer comes back to an address of the computer, or on Android by a link that opens Bever.
- **WebDAV.** A folder at a server that offers WebDAV is a storage like pCloud: Nextcloud, ownCloud, Koofr, a Synology or QNAP device, and many others. **Settings & sync → Add WebDAV** asks for the address of the folder, a user name and a password, and asks the server before it keeps anything: a wrong address, a wrong password, or an address at which there is no folder is said then, in words.
  - The address must begin with `https://`. `http://` is taken only for a device on the local network; over the internet it would send the password unprotected, and is refused.
  - The password is kept in the credential vault of the operating system, under a name of its own, and is sent only to that server, in a request header. Where the account signs in in two steps, use a password the server makes for programs (an "app password").
  - The folder of the library is chosen there as in pCloud: a new one, or the folder of a library that is there already.
- **Several storages for one library.** A storage can be added beside the one a library has: pCloud and Google Drive, a WebDAV server beside either, or two servers. Each holds the whole library, in the same form, and none is the first among them.
  - **Sync now** goes to each in turn. A storage that fails is named with the reason, and the others are synchronized all the same; what the failed one missed, it is given by the next run.
  - A device can use any of the storages, or several, and devices need not use the same ones. A device that uses two keeps them the same, and carries changes between devices that use only the one and devices that use only the other.
  - A note goes to each storage once. A note that one storage brought is recognised in the other, with no second copy, no conflict copy and no upload. A deletion is told to every storage, and is remembered until each has been told, so that a storage that could not be reached does not bring the note back.
  - **Remove**, beside a storage, makes the device forget it and its sign-in. Nothing is removed there, and no note on the device.
  - The record of runs says which storage each run was with.

### Changed

- **Settings lists the storages of the library**, each with the account, the folder the library is kept in there, and when it was last synchronized with. pCloud's **Disconnect** is now **Remove**, as for every storage; connecting again means adding pCloud again and choosing its folder as an existing library, which transfers nothing that both have.
- A note that was changed on this device keeps its revision when it is sent, where it was given the next one. Nothing changes in what other devices or earlier versions make of it: a revision at a storage still only grows.
- A deletion that reaches a device which no longer has the note is not counted among what was downloaded.
- With Google Drive or a WebDAV server a run makes a request for every note it sends, where pCloud takes 32 in one, and one request for a download, where pCloud needs two. A run with nothing to do makes two requests to pCloud or a WebDAV server, and four to Google Drive: two more for a token and to find the library's folder.

### Compatibility

- **Nothing changes in a library's folder at a storage, in pCloud or anywhere.** Devices that run 1.0.0 to 1.6.1 go on synchronizing with the same pCloud folder beside devices that run this version.
- **A library that is synchronized with pCloud goes on as it was.** It is asked nothing; what it knew of pCloud is taken over as it is, and its next run transfers nothing but what changed.
- **Going back to an earlier version on a device is not a way back to where it was.** This version keeps what a device knows of its storages in a new place, and takes what an earlier version kept out of the old one. An earlier version that opens the library afterwards finds one that was never synchronized: it asks for the folder, and joining the library that is there brings the two together without losing anything, at the cost of reading every note there once.
- **The Android package signs in to Google only as the one that is published here.** Google knows an Android application by its name and by the key it is signed with; a package built and signed by someone else needs a registration of its own with Google (`ANDROID_CLIENT_ID` in `gdrive.rs`).
- For those building on `bever-core`: `sync::SyncOptions` has `destination`; `sync::folder::look` and `choose`, and `Library::sync_folder`, take the destination; `sync::destination` is new (`Library::sync_destinations`, `add_sync_destination`, `remove_sync_destination`); `RemoteStore` has `files_per_upload`, with a default; `SyncRun` has `destination`; `webdav` and `gdrive` are new.

### What was verified

- **In tests of the Rust core, against storages in memory:** a library in two storages is whole in each, and a run with nothing to do asks each for its two listings afterwards; an edit goes to each once, and comes from each without the other being given it back or a conflict copy being made; what one storage brings is given to the other, in both directions, between devices that each use one of them; a deletion reaches every storage, from a device that uses both and from one that uses one, and the note does not come back; a note changed on two devices is kept twice, once; a storage that fails leaves the other whole and is caught up by the next run; a storage that is removed is forgotten, with nothing changed there; a library as 1.6.1 kept it is taken over with its one changed note still to send and nothing else to ask for.
- **Against Google Drive itself** (`gdrive_selftest`, signed in through the browser with the application's own registration, in a folder it makes and removes): all 17 checks of the self-test pass, in 184 requests. A library in a folder whose name has a space, an ampersand, an apostrophe and an umlaut; a second device that receives it, a 6 MiB attachment compared byte for byte; runs with nothing to do at two requests once the folders are known; an edit and a deletion; one library in two folders as two storages; a removed folder missed in words and not made again. Google says what stands for a file it was sent, so nothing is read twice. Completing a sign-in without what Google calls the client secret was tried, and is refused.
- **Against a WebDAV service** (`webdav_selftest` with pCloud's own WebDAV, in a folder it makes and removes): the same 17 checks pass. Two things were learned of that service. It does not say what stands for a file it was sent, so a device reads each note it uploaded once more with its next run. And it answers the removal of a folder with what became of each thing in it (HTTP 207), shows the folder for some seconds more, and once left part of it, which a second request removed; the self-test now asks until the folder is gone; synchronization removes nothing at a storage, and is not touched by this. A third: once, right after an upload, it said of a file it had just listed that it was not there. A run would have ended on that; a download from a WebDAV server that is refused so is now made again, as a request is that did not complete.
- **Against a WebDAV server that is not Bever's own writing** (the open-source `webdav-server` 2.6.3 for Node on the same computer): the self-test as it then was, 17 checks.
- **Against pCloud itself** (`pcloud_selftest`, inside a folder it makes and removes): the engine as it is now, with the numbers of requests in `docs/sync.md`. It made 38 checks and removed its folder.
- **The adapters, against servers on the same computer that answer as the services do.** WebDAV: folders made and listed, files up and down under names with spaces and signs, what an upload is answered with being what a listing says, a server that says nothing of an uploaded file, a wrong password and a wrong address said in words and without the address, being asked too much, a client that is stopped, two libraries synchronized through it, listings as servers write them, and what an address may be. Google Drive: folders made and listed, more files than a page of a listing holds, a file put in the place of the one of its name, a large file announced and sent as a stream, two things of one name, a token had anew, a sign-in that is no longer accepted, being asked too much, a full storage, two libraries synchronized through it with nothing made twice, and the sign-in: what is asked of Google, an answer that belongs to another sign-in turned away, one refused in the browser, one given up.
- **In the built Windows application** (`npm run test:sync`, against stand-ins for pCloud, for a WebDAV server and for Google Drive): the server is added as a second storage, after an address that would send the password unprotected and one where no folder is were refused; what was typed as password went nowhere; the whole library is given to it, with a request for each note; a run with nothing to do asks each storage for its two listings; a new note goes to each once; the server refusing is named with the reason while pCloud is synchronized, and is caught up by the next run; removed, it is asked nothing more and nothing is removed there. Google Drive is then added, its folder asked for at once with what Google shows of folders said, and given the whole library, each thing once, the large attachments announced and sent as streams; removed, it is asked nothing more. The synchronization check passed (24 checks with an empty library, 23 with an export), and so did the general check (`npm run test:native`: 28 and 33).
- **In the browser check,** wide and in a phone's window with touches: with no storage, the three that can be added are offered; a WebDAV server is refused for an unprotected address and for a password it does not take, with the form left as it was; added, it is asked for its folder at once, and what was typed is gone from the form; two storages are listed, each with its folder, and **Sync now** names both; removing asks first and says that nothing is removed there; Google Drive says what it asks of Google before the browser is opened, and what Google shows of folders where one is chosen.
- Automated: 218 tests of the Rust core and 13 of its round trips through ENEX, 28 of the native shell, 281 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability, after `serde_json`, `url` and `cookie`, and `cross-spawn` and `minimatch` among the tools, were brought to the versions that mend what was reported of them since 1.6.1.
- The Windows program and the Android package were built from the released source.

### Not verified

- **Google Drive on Android.** The sign-in there comes back by a link that opens Bever, which Google allows an Android application only where its registration says so; the registration does, and the application was compiled for it, but the sign-in was never made on a phone.
- **The sign-in to Google from within the application.** Against Google itself it was made by the self-test, with the same code and the same registration; in the application it was run against a stand-in, which needs no sign-in.
- **A real Nextcloud, ownCloud, Koofr, Synology or QNAP.** WebDAV was run against a stand-in, against one independent server program on the same computer, and against one service, pCloud's. Servers differ in what they say of a file that was just uploaded, in how they write a listing, and in what they do with an upload that is cut off; `webdav_selftest` is there to be run against another.
- **A certificate a program cannot check,** as a device on a local network often has: such a device is reached by `http://` on that network, which was tested with the servers above and not with such a device.
- **On a phone.** Nothing of this was run on Android. The storage list is the same interface as on Windows, checked in a window of a phone's size with touches; what Android adds is where a sign-in is kept (the Keystore, as pCloud's token is), which was compiled and not run.
- **Two storage services at once outside tests:** pCloud, Google Drive and a WebDAV server together were run in the built application against stand-ins, not against the services.
- The Windows installers were built, not run.

## 1.6.1 — 2026-11-21

Discarding the changes to a note takes off the pictures and files added since it was opened. Until now they stayed on the note, which was then synchronized although nothing in it had changed.

### Fixed

- **A sketch, a drawing on a picture, or a picture or file put into a note stayed on the note when the changes were discarded.** Each of these is stored as an attachment of the note the moment it is made, before the note is saved with it in its text. **Discard changes** put the text back, which no longer showed the attachment, but left the attachment on the note. The note was then not what it had been: the next synchronization sent it to the other devices, with the attachment's file, where discarding a change to the text sends nothing. Discarding now takes off every attachment the note did not have when it was opened, and a note discarded back to what was synchronized is not sent.
- **What was discarded is still kept, attachments included.** The note as it was before discarding is kept under **Note information**, as before; putting that version back puts its attachments on the note again. The same holds for every earlier version there: put back, the note has the attachments it had then, no more and no fewer.
- An attachment taken off a note stays on the device while one of the note's five earlier versions has it. When the last of those goes, it is removed, and its file with it unless another note has the same file.

### Compatibility

- Nothing changes in how notes are kept in pCloud or synchronized. On the device, the library gains two tables, for the attachments an earlier version had and for those taken off a note; versions of Bever before this one leave them alone.
- An earlier version kept by 1.6.0 or before does not say which attachments the note had. Putting it back leaves the note's attachments as they are, as until now.
- An attachment that an earlier discard left on a note stays on it: it has been synchronized as part of the note, and nothing tells it from an attachment that was meant to stay.

### Not changed

- A drawing that is saved, not discarded, still leaves the picture as it was before the drawing on the note, beside the drawn one, and so does a picture deleted from a note's text: an attachment is taken off a note only by putting an earlier version back.

### What was verified

- **In tests of the Rust core:** an attachment added after the note was kept is off the note when that version is put back, out of the search, with its file still on the device; putting the discarded version back puts it on again, as it was; a note discarded back to what was synchronized, after an attachment was added, is not sent, makes no request beyond the two listings, and uploads no file, where the same test fails on 1.6.0; put back again, note and attachment are sent and reach the other device; an attachment is removed with its file when the last version that had it goes, a file another note has stays, and a note deleted for good takes what was taken off it along; a version kept before this release leaves attachments alone.
- **In the built Windows application** (`npm run test:sync`): a picture is pasted into a note that was synchronized, the changes are discarded, and the next run sends no note and no file and makes two requests. The synchronization check passed (17 checks with an empty library, 16 with an export), and so did the general check (`npm run test:native`: 28 and 33).
- **In the browser check:** a picture pasted into a note before anything else is changed makes **Discard changes** appear; discarding takes it out of the note, and putting the discarded version back shows it again.
- Automated: 194 tests of the Rust core and 13 of its round trips through ENEX, 28 of the native shell, 275 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- The Windows program and the Android package were built from the released source.

### Not verified

- **On a phone.** The change is in the core and in the editor, which are the same on Android; it was not run there.
- **A sketch and a drawing on a picture themselves.** The checks put a picture in by pasting. All three reach the note by the same one step in the editor (`attachBlob`), which is what was changed.
- The Windows installers were built, not run.

## 1.6.0 — 2026-11-20

A library is kept in a pCloud folder you choose, so that one pCloud account can hold several libraries that never mix: yours and another person's, each in a folder of its own. A device either starts a new library or joins one that is there.

### Added

- **The folder a library is kept in is chosen.** Until now every library was synchronized with `/Bever`, so two people who shared a pCloud account had their notes merged into one library. After connecting pCloud, Bever now asks where the library is kept:
  - **Start a new library** makes a folder for it where you say, named `Bever` unless you name it otherwise; where that name is taken, `Bever 2` is offered. Every note of the device is uploaded to it. This is for the first device of a library, and for a library that is to stay apart from one already in the account.
  - **Join an existing library** is for another device of a library that is in pCloud already. The folders of the account are shown one level at a time, and a folder that holds a library says so when it is opened. A library at `/Bever` is looked for first and offered, since the device being set up is most often another device of that library.
- **A folder holds one library, and says which.** A folder that holds a library has a small file, `library.json`, that names it. A new library cannot be started in a folder that holds one, nor among other files: it needs a folder that is new or empty. The folder is marked the moment it is chosen, before anything is synchronized, so that a second device cannot start another library in it meanwhile.
- **Changing the folder.** **Change…**, beside the folder's name in Settings, keeps the library in another folder or joins another library. A device that has notes of its own is asked before it joins a library, because the two become one: the notes of each go to the other, a note that both have differently is kept twice (as a conflict copy), and a note the library had deleted that the device still has stays. Nothing is ever removed from the folder that is left.
- **A folder that was moved or renamed in pCloud is found again.** Chosen as an existing library, it is recognised as the library the device synchronizes with, and the next run goes on from where the last one ended: nothing is transferred again.

### Changed

- **A folder that is gone is said to be gone, and is not made again.** When the library's folder had been removed, moved or renamed in pCloud, a run made a new, empty `/Bever` and took it for the library, with all its notes already in it: nothing was uploaded, and nothing said so. A run now stops and says that the folder is not there any more, and what to choose in Settings. It also stops when the folder holds another library than the one the device synchronizes with, instead of merging the two. Nothing is changed on either side by a run that stops this way.
- **A device that is connected but has never synchronized is asked for the folder before its first run.** **Sync now** is unavailable until then.
- The first run in a folder makes one request more, to name the library; the first run of another device makes two more, to read the name. A run with nothing to do still makes two requests: which library the folder holds is read from the listing a run begins with.

### Fixed

- **Two fingers on a PDF could stop being followed in the middle of their movement.** A page of a PDF is drawn again, sharper, whenever its size has changed and the fingers rest for a moment, and the old drawing is taken away. The fingers had been put on that drawing, and a browser sends the rest of a finger's movement to what the finger was put on and nowhere else: so the page stopped growing, and was not told when the fingers lifted. Fingers are now on the page itself, which stays. It showed where drawing is slow and the fingers pause, and was found because the computer the checks run on was slow enough on the day of this release; 1.5.0 has it too.
- Fingers lifted from a PDF before the screen had drawn their last movement left the page at the size before that movement. The last movement is now shown as the fingers lift.

### Compatibility

- **A library that has been synchronized stays where it is.** It is kept in `/Bever`, is asked nothing, and its next run transfers nothing but what changed and one small file, `library.json`. Versions from 1.0.0 to 1.5.0 ignore that file, so a device that still runs one of them goes on synchronizing with the same folder.
- Nothing changes in how notes are kept on the device or in pCloud. The folder and the name of its library are settings of the device and are not synchronized.

### What was verified

- **Against pCloud itself** (`pcloud_selftest`, inside a folder it makes and removes): two libraries started side by side in folders of their own; a folder that is taken is refused to the second; neither library receives anything of the other, and each folder holds its own notes; a third device joins one of them and receives that library's notes and no others; a folder that is removed is missed in words, is not made again, and the notes on the device are as they were; started anew, the library is uploaded whole. It made 38 checks in all, the numbers of requests in `docs/sync.md` among them, and removed its folder.
- **In tests of the Rust core, against a storage in memory:** the same, and a library from before folders were chosen that goes on where it was, names its folder once, and is recognised by its other devices; a folder that was moved, missed, and found again without a transfer; another library put in the folder, which is not taken for this one; two libraries joined, with a note that both had differently kept twice, a note deleted in one kept, and the folder that was left unchanged.
- **In the built Windows application** (`npm run test:sync`, against a stand-in for pCloud that also holds a folder of other things and somebody else's library): a library that was never synchronized cannot be synchronized until a folder is chosen; the chooser refuses a folder that has other things in it and makes the one it is told; the folder in use is told from the folder of the other library, and looking at either changes nothing; at the end the library's folder is removed, the run says so and does not make it again, and the library, started anew, is uploaded whole. The synchronization check passed (16 checks with an empty library, 15 with an export), and so did the general check (`npm run test:native`: 28 and 33).
- **In the browser check,** wide and in a phone's window with touches: the chooser offers the library that is there; Escape, and Back on the phone, close the chooser and leave Settings open; a new library is offered beside the other under a name that is free; a folder further in that holds a library says so and nothing is started inside it; a folder with other things in it and a name with a slash are refused in words; the folder chosen is shown in Settings and can be changed, and joining another library is asked about first and can be declined.
- **The two fingers on a PDF,** in the browser check: the check of 1.5.0 failed on the unchanged source of 1.5.0 on the day of this release, the page having received the fingers' first movements and then nothing, not even their lifting. With the fingers on the page it passes, also with a rest in the middle of the movement long enough for the pages to be drawn again under them, which the check now has; and it checks that what is under a finger is the page and not a drawing. That the last movement is shown as the fingers lift is by reading the code: no check lifts them before a picture is drawn.
- Automated: 190 tests of the Rust core and 13 of its round trips through ENEX, 28 of the native shell, 273 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- The Windows program and the Android package were built from the released source.

### Not verified

- **On a phone.** The chooser was not run on a phone. It is the same interface as on Windows, in a window of a phone's size with touches; what the phone adds is its own Back, which closes the chooser by the same means as every other dialog.
- **Two real people.** The two libraries of the tests were two temporary libraries on one computer, in one pCloud account.
- The Windows installers were built, not run.

## 1.5.0 — 2026-11-19

Back goes back to where you were: out of a search to the notebook, out of the notebook to where it was chosen, and out of Bever only when there is nowhere left to go back to. A link that says nothing but the address of a note is shown by the note's title, as Evernote shows it. A stack or a tag found on the screens of notebooks and tags can be unfolded.

### Changed

- **Back goes back to where you were.** Android's Back knew only of what was open over the list: with a notebook chosen and a search typed in it, Back left Bever. Now it first closes what is open, as it did, and then goes back through the places you have been, one for each press: from a note to the list it was opened from, or to the note whose link led to it; from a search to the listing as it was before the search; from a notebook, a tag or the trash to where it was chosen, which is the screen of notebooks if that is where it was chosen; and from the first place, out of Bever. These are the places the arrows beside the name, Alt+Left and the side button of a mouse have always gone through, so that all of them, on a phone and on a computer, now go the same way.
- **A search is a step.** The first letter typed into the search of a list makes the step and the letters after it change it, so that Back from a search, however long, is the list whole again; clearing the search is the same step back. A filter chosen in the panel of filters is such a step as well, and so is a search on the screens of notebooks and of tags. Until now a search changed the place one was at, and going back from it went to wherever one had been before the notebook.
- **The arrow in a note leads to the list.** In a narrow window the arrow at the top of a note went back one layer. It now leads to the list the note was opened from in one step, also when links led through several notes on the way; Back goes through those one at a time.
- **A screen is found as it was left.** Going back to the screen of notebooks or of tags finds its search as it was and the same stacks and tags unfolded.
- **A note that is deleted leaves no empty step behind.** Going back from the list after deleting the note that was open took one press that showed nothing.
- In a wide window made narrow, the note that was open beside the list is in front of it.

### Added

- **A link that says only an address is shown by the title of its note.** Evernote writes some links to notes with the link's own address for their text (`evernote:///view/…`) and, when it shows the note, puts the title of the linked note there, which it looks up. Imported, such a link led to the right note and showed the address. It is now shown by the title the linked note has, looked up each time the note is opened, so that a note renamed since is shown by its new name. The note itself goes on saying the address: it is not stored anew for being shown, and when it is written in, the link is stored as it was. Changing the link's text by hand makes that text the link's own.
- **What a search of the notebooks or of the tags finds can be unfolded.** A stack that is found has its arrow, and unfolds to the notebooks in it; a tag that is found unfolds to the tags inside it, and those in their turn. What is found is listed as before, each with where it is.

### Fixed

- **A link to a note that has been deleted** answered with an error that named the note by its identifier. It now says that the note is no longer in the library.
- **An Evernote link that says only an address, to a note that was never imported,** searched the titles of all notes for the address and listed nothing. It now says that the note is not in the library, and stays where it is.

### Compatibility

- Nothing changes in how notes are kept or synchronized, and nothing that worked is taken away. A library of 1.0.0 or later is opened as it is.

### What was verified

- **The links of the library that was reported from,** by their kinds and numbers only: of 285 links between notes, 283 lead to their note, and 5 of those say only an address and are the ones now shown by a title; 2 are Evernote's links to notes that are not in the library. Their forms are the two that Evernote writes (`evernote:///view/…` and `https://www.evernote.com/shard/…/nl/…`).
- **Every kind of link, in a test of the Rust core** (`every_kind_of_link_to_a_note_finds_its_note_or_stays`): Evernote's two forms and the form of a shared note, an identifier in capitals, a link known only by the title it says, a short link, a link that says only its address, and links with nothing to go by, which stay as they are; none loses its text, and a second import changes none.
- **In the browser check,** wide and in a phone's window with touches, a note with nine links: to a note by words and by its address only, to itself, to a note in the trash, to a note that is gone, Evernote's links to notes never imported (by words, by an address, from the web), and to the web. Each is followed, by a touch in a note that is only read and by the bubble and Ctrl in one that is written in, and gone back from; the web view is never sent anywhere. The note written in keeps showing the title, and a linked note renamed is shown by its new name.
- **Going back, in the browser check, in a phone's window:** the walk that was reported (all notes, the screen of notebooks, a stack found and unfolded, a notebook in it, a search, a note) and back out of it step by step to all notes with nothing left behind; the same by the drawer; a search cleared by its button; notes ticked and one of them opened; a filter chosen in its panel; the arrow in a note after links through three notes. Everything that was checked of Back before is checked still.
- **In the built Windows application:** the note that was reported, opened on a copy of the database of its library: both of its links to notes are shown by titles and nothing in it says an address; it is stored as it was after being shown; a link followed opens the note whose title it showed, and Back returns from it. In the check with an export imported (`npm run test:native`), a note of the check's own whose link says only an address is shown by its note's title, is not stored anew for that, and written in is stored with the address as it was; and the side button of a mouse goes back one place, not two. The general check passed (28 checks with an empty library, 33 with an export that holds PDFs), and so did the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12).
- Automated: 185 tests of the Rust core and 13 of its round trips through ENEX, 28 of the native shell, 266 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- The Windows program and the Android package were built from the released source.

### Not verified

- **On a phone.** None of this was run on a phone, which was not at hand, and Back is what a phone has. The steps back are made the way the things Back closes have been made since 1.3.0, which was measured on a phone then: entries in the web view's history, made in answer to a touch. What is new is that there are more of them, and that some are made a moment after the touch, when the note has been read from the library; the measurements of 1.3.0 had such a case, and it was honoured. That is reasoning from them, not a trial of this release.
- The Windows installers were built, not run.

## 1.4.0 — 2026-11-19

Books, texts and archives are read where they are, as PDFs are. Scanned pages of a PDF are drawn with their pictures. A mark on a picture takes the size and the colour chosen while it is selected. A link to another note works in a note that is only read. A change that was discarded is not sent by the next synchronization.

### Added

- **An EPUB book is read in a preview.** _Read book_ on the attachment opens it over the window: a chapter at a time, in the order the book has them and under the names its table of contents gives them, with the pictures of the book. The chapters are chosen from a list or stepped through with the buttons, the arrow keys, or the button at a chapter's end; a link from one chapter to another goes there. The text is made larger and smaller with the buttons or + and −. A book is printed on white, whichever theme the application has. Only the chapter being read is unpacked, so a book of a hundred megabytes opens as fast as a small one.
- **A text written in Markdown is shown as it reads**, with its headings, lists, tables and code, and as it is written at the press of a button.
- **Plain texts and source code are read in a preview**: files that say they are text, and files that say nothing but have the name of one (`.py`, `.json`, `.css`, `.sql` and some ninety other endings). The first two megabytes of a longer one are shown.
- **A table of text (CSV, TSV) is shown as a table**, its first row as the headings; the divider is found from the file, and quoted values may hold commas and line breaks.
- **A ZIP archive lists what it holds**: the names and sizes of its files, without unpacking any.
- **A picture stored as a file of no particular kind is shown as a picture.** A picture saved from the web often says only that it is a file. With a picture's name (`.jpg`, `.png`, `.svg`, `.webp`, `.avif`, `.gif`) it is now drawn in the note, and the application tells the page what picture it is from how the file begins.

All of these are read on the device. A book, a Markdown text and an archive are as little trusted as a note: scripts and style sheets in them are left out, nothing they name on the web is fetched (pictures on the web only where the setting for them allows it), and an archive is believed in nothing it says about its own sizes.

### Changed

- **A selected mark on a picture takes the size and the colour chosen for it.** The slider and the colours of the picture editor were for what is drawn next, and a mark that was already there kept what it had, selected or not. Now, with a mark selected, the slider shows the size that mark has and changes it: a line or a shape is drawn thicker or thinner, an arrow gets the head and shaft of a thicker one between the same two ends, a text's letters are higher from the same corner, a stamp is larger about its middle. A colour chosen then is the mark's. Moving the slider is one step to undo, however far it went.
- **A stamp is as large as the slider says**, as everything else drawn on a picture is; at the slider's middle it is the size it always was.

### Fixed

- **Pages of a PDF drawn without their pictures.** Scanned documents are pictures in formats (JBIG2, JPEG 2000) whose decoders pdf.js fetches when a document needs them, as it fetches the fonts a PDF names without carrying them and the character maps of East Asian text. None of these came with the application, so such a page was drawn with what was left: often a blank sheet with a line or two. They come with it now, each with its licence, 3.7 megabytes in all.
- **A link to another note, touched in a note that is only read.** In a note open for reading a link is an ordinary link to the web view. Bever followed it at once, which took the note off the page while the touch was still under way, and the web view, left with a link that was in no page, went to its address: `bever://note/…`, which is no page. The link's own effect is now prevented, and the link followed when the touch is over. With a mouse, and in a note being written, links worked. It was found in a phone-sized browser window with touches, which is where a phone with notes set to open read-only would meet it.
- **A discarded change was sent by the next synchronization.** A note changed by mistake and put back with _Discard changes_ is, date and all, the note the other devices have; it was uploaded all the same, because it had been saved twice since. Such a note is now recognised by its content and not sent. Where the change itself was synchronized before it was discarded, what was put back is sent, as it must be.

### Compatibility

- Nothing changes in how notes are kept or synchronized, and nothing that worked is taken away. A library of 1.0.0 or later is opened as it is.

### What was verified

- **The PDF that was reported,** a scanned book of 267 pages: in a browser and in the built Windows application, pages 16 to 18 were about one hundredth drawn before (0.9 to 2.3% of the page not white) and are a fifth to a quarter drawn now (16 to 27%), and pdf.js, which had warned of every picture it left out, says nothing. Of the 234 PDFs of the library it came from, at least 9 hold pictures of these two kinds.
- **Nine real EPUB books,** of 15 to 812 chapters, in the built Windows application: each opened in 0.1 to 1.1 seconds; of the first eight chapters of each, every one was read and every picture drawn (72 chapters, 72 pictures); nothing was reported by the page.
- **In the built Windows application** (`npm run test:native`): a Markdown text pasted into a note is fetched from the attachment store by ranges and shown as it reads, with the script in it left out; a drawing pasted as an unknown file is served as `image/svg+xml` and drawn. The general check passed (28 checks with an empty library, 32 with an export that holds PDFs), and so did the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12).
- **In the browser check,** wide and in a phone's window with touches: the five previews (a Markdown text, a script, a table, a book with a picture and a link between its chapters, an archive), each closed by its button or by Back, with nothing asked of the web and no script of a file run; a link to another note followed from a note that is only read, without the web view being sent anywhere; a selected stroke made twice as thick and given another colour, each one step to undo; what pdf.js fetches being served.
- **Synchronization:** a test of two libraries through a stand-in (`a_change_that_was_discarded_is_not_sent`): a discarded change costs the two listings and no transfer; a later change goes both ways; a change synchronized before it was discarded is followed by what was put back.
- Automated: 185 tests of the Rust core and 12 of its round trips through ENEX, 28 of the native shell, 241 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- **That nothing else about PDFs changed,** in the built Windows application: every PDF of 33 Evernote exports, 140 documents of 1 to 178 pages, 2,593 pages in all, was opened, scrolled to its end and made larger. All were shown, none with a page that could not be drawn or an error in the page.
- The Windows program and the Android package were built from the released source.

### Not verified

- **On a phone.** None of this was run on a phone, which was not at hand: the previews, the link in a read-only note and the PDF decoders were tried in a phone-sized browser window with touches, and in the Windows application. On Android the decoders may run in their slower form if the web view refuses the fast one; the pages are drawn either way.
- **Office documents** (Word, Excel, PowerPoint, OpenDocument) have no preview: showing them as they look takes far more than this, and showing only their text was not asked for. Old binary formats, RAR and 7z archives have none either.
- The Windows installers were built, not run.

## 1.3.1 — 2026-11-18

A note opened from a search was sometimes stored anew, with today's date, though nothing had been written in it. Also a note opened for reading only. It no longer is.

### Fixed

- **A note opened from a search got a new date.** A note that ends in a list, a table, a rule or anything else that is not a line of text was stored anew when it was opened from a search: its date of change became the moment it was opened, _Discard changes_ was offered though nothing had been written, and the next synchronization sent the note to the other devices. Opened from its notebook, the same note was left alone. The cause: the editor wants an empty line after such an ending, to write in, and adds it the first time anything is asked of it. Opened from a search, the first thing asked is to mark what the search found, and that came before the editor had taken down what the note looked like as it was stored; with nothing to measure the empty line against, it was taken for writing. The note is now taken down before anything is asked of the editor. It has been so since 1.0.0.
- **A note open for reading only could be stored.** The padlock, and the setting that opens every note read-only, kept the writer from changing a note, and not the editor: the fault above stored such a note as well. Now nothing the editor does to a note that is only read is taken for a change of it.

### Compatibility

- Nothing changes in how notes are kept or synchronized. A library of 1.0.0 or later is opened as it is.
- Notes that got a new date this way keep it. Where the note was not written in since, _Note information_ lists the forms that were kept of it, the latest few, each with its date, and puts one back.

### What was verified

- The fault was reproduced in the browser check with the released 1.3.0 before it was repaired: a note that is a list to its end, opened from its notebook, stayed as it was; opened from a search that marks a word in it, from a search that found only its title, and read-only from a search, it was stored anew each time. With the repair, none of the four stores it, its date in the list stays, and nothing is offered to discard; a letter typed into it afterwards is stored as before. Those steps are part of the browser check now.
- A test of the editor by itself (`RichEditor.test.tsx`) fails on the code of 1.3.0 in three of its four cases and passes now.
- Automated: 184 tests of the Rust core and 12 of its round trips through ENEX, 27 of the native shell, 219 of the interface, and the browser check. `cargo audit` finds no vulnerability. `npm audit` finds none in what the application is made of (`npm audit --omit=dev`); among the tools that build and test it, it reports a fault published since 1.3.0 in `picomatch`, which matches file names for them, in every version there is: no repaired one exists yet, and nothing of it is in the application.
- In the built Windows application (`npm run test:native`), with a note that is a list to its end, read from the library's file before and after: opened from a search in 1.3.0, its page was rewritten, its revision went from 1 to 2 and its date from 2024 to the moment of opening; in 1.3.1 it is the same to the letter. That check is part of the run with an export from now on. The general check passed (27 checks with an empty library, 31 with an export that holds PDFs), and so did the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12).
- The Windows program and the Android package were built from the released source.

### Not verified

- On a phone. The fault is in the part of Bever that is the same on Windows and Android, and was reported on both; the repair was tried in a browser and in the built Windows application, not on a phone, which was not at hand.
- The Windows installers were built, not run.

## 1.3.0 — 2026-11-17

Going back closes what was opened last, and nothing else. Lists take a swipe whichever way it begins. The filter offers the tags of the notes listed and finds a tag as its name is typed. A PDF is read page under page and made larger where it is looked at, sharp at every size. Saving a marked picture on a phone takes half a second, where it took fourteen.

### Changed

- **The filter offers the tags of the notes listed.** With hundreds of tags, a list of all of them was of no use: a tag late in the alphabet was at the end of a long scroll. What is offered now is what the notes listed have, each tag with the number of those notes that have it, which is how many are left when it is chosen. The chosen tags stay at the top, and each one chosen shortens the rest to what its notes also have. The other tags are there when asked for (_Show all tags_); one that none of the listed notes has is shown faint, with a nought, since choosing it leaves nothing. The numbers are counted by the library over the whole listing, not over the part of it that is loaded.
- **A tag is found by typing some of its name**, without regard to capitals or accents. Names that begin with what was typed come first, then those in which a later word begins with it, then the rest. When tags of that name exist that none of the listed notes has, the panel says how many. The place to type in stays at the top of the panel while the tags move under it, and in a short window (a phone on its side, or with its keyboard up) the panel has the height there is.
- **A PDF is scrolled through, page under page.** It was one page at a time, with buttons to the next. Every page is as wide as the view, the upright ones and those on their side. The number of the page in view is shown, and a number typed there goes to that page. Only the pages in view and near it are drawn, and those left behind give their memory back, so a long document costs what a few of its pages do. The preview is as tall as the window allows, and on a phone it has the whole screen.
- **A PDF is made larger about the place looked at, and stays sharp.** Two fingers spread on it, Ctrl with the wheel (which is what a touchpad sends for two fingers), a double tap or double click, the buttons, or the keys + and −: from half the width of the view to eight times it. What is under the fingers, or under the pointer, stays there. One finger moves a larger page in every direction, and so does the mouse held down. A PDF is drawings and letters, not pixels, so a page made larger is drawn again at its new size once the fingers rest; where a whole page at that size would be more than a device has memory for, the part in view is drawn at the full size, over the page as it was.
- **Going back out of the editor of a picture or a sketch keeps what was drawn.** It is saved, as the button saves it, and the editor closes; nothing is asked. _Cancel_ still leaves without saving.

### Fixed

- **Back passed by what was open, on Android.** With a PDF preview open, Back went back in the application under the preview, and after a few more it closed the application with the preview still showing; with the filter open, it left the list of notes. Only the drawer, the open note, the settings and the screens of notebooks and tags knew of Back. Now everything that opens over something else does, and Back closes the thing opened last, one thing for one step: the filter, a selection of notes, a dialog and a question, a menu, the PDF preview, the note's information, find in the note, the colours and the table chooser, the bubble of a link, the editors of pictures and sketches and the menus in them, the import. With nothing open, Back leaves Bever, as it does everywhere. The same holds for whatever else goes back in the window's history, a mouse's button for it among them, also in a wide window, where the settings and the screens of notebooks and tags are now closed by it too.
- **Swipes that did nothing, on Android.** A swipe that began more sideways than upward, as a thumb's does, moved nothing, however straight it went on: not in the list of notes, a note, the lists of the drawer, the screens of notebooks and tags, the settings, or the filter. The phone layout gave sideways swipes to the drawer by a rule that the browser applies at the first movement of a touch, for the whole of the touch. Every one of these now takes a swipe whichever way it begins. In the filter there was a second cause: the list of tags scrolled by itself inside the panel, which scrolled too, so a swipe was taken for one or the other, and at the end of the list for neither; the panel is now the one thing that scrolls. And in the open drawer a swipe begun on a slant was taken for the beginning of closing it; when it goes on upward, the drawer now lets go and its list moves.
- **Saving a marked picture or a sketch took fourteen seconds on a phone.** Nearly all of it was the picture being written as a PNG file, which Android's web view does when it finds the time, and it found it late. The picture is now written the direct way: half a second for a picture of four million pixels, seven tenths for one of six.
- **The keyboard stayed up under a sketch.** A sketch, the editor of a picture or the PDF preview opened while a field of the note was being typed into left the keyboard up, over half of what was opened, and the first Back went to the keyboard. What opens over the whole window now puts the keyboard away.
- **Two fingers on a PDF preview made the note larger.** The preview was drawn inside the note it was opened from, so the note took the fingers for its own, and it grew from its corner with the preview in it. The preview now lies over the window, and what happens in it is its own.
- **An error in the page's record for every link clicked with a target.** A part of the application that is not allowed to open links asked to, was refused, and reported it; the link was opened, or not, by the part that is. The asking is gone.

### Compatibility

- Nothing changes in how notes are kept or synchronized, and nothing that worked is taken away. A library of 1.0.0 or later is opened as it is.

### What was verified

- **On a phone** (a Samsung phone with Android 17, with a library of several thousand notes and some six hundred tags on it), with real taps, the real Back key, and touches made by the phone's own input; what the page then showed was read through the web view's debugging port.
  - _Swipes._ Before the change, a swipe that began 55 degrees off upright moved the list of notes by nothing, where a straight one moved it by 342 pixels: the cause, seen where it was reported. After it, such a swipe moved the list of notes, a long note, the settings, the screen of all tags, the filter (to either side, and at 65 degrees) and the drawer's list by 320 pixels or more each. A sideways swipe in the middle of the list opened nothing; from the edge of the screen it opened the drawer, and one that stayed sideways closed it. A sideways flick on the pages of a PDF, which have no guard against it, did not swallow the tap after it, three times of three.
  - _Back._ 36 steps of opening and going back, all as expected: the drawer; the filter; a note, and over it the PDF preview, the note's information, find, and a menu, each closed by itself with the note left open; the preview and then the note by two Backs; a selection of notes with a dialog over it; a menu in the drawer with the drawer left open; the settings; the screen of all tags; and with nothing open, out of Bever. Which entries of the window's history Android's Back honours was measured first, in nine cases: those a page makes in answer to a touch, also several for one touch; one made after Back with no touch in between makes Back leave the application, which is why Bever makes none then.
  - _The rest of what Bever does,_ 54 steps, all as expected (four that the first pass asked for in the wrong place were asked again, properly): a note written with a title, text, a tag and a checklist; added to the shortcuts and pinned; made larger by two fingers and put back; a sketch drawn, saved by Back, opened again; a picture marked, cancelled, marked and saved by Back, and the mark removed; the keyboard shortening the window with the field typed into in view, and gone when a sketch opens; search for the note, another order of the list; the note to the trash, restored, and deleted for good; a notebook made, renamed and deleted; the phone on its side and upright again; the settings; the import, which opens the phone's file picker. The library had as many notes afterwards as before.
  - _PDFs,_ eight documents of the library, of 1 to 34 pages: the first page there within half a second; two fingers spread made a page 3.4 times as wide with the point between them staying within a pixel, the note under it keeping its size; sharp again a fifth of a second later; one finger then moved it sideways, a double tap put it back to the width of the screen; the last page of each reached and drawn.
  - _Saving a marked picture,_ timed in the page from the press on Save to the editor closing: 13.9 seconds before for a picture of 4 million pixels and 14.1 for one of 6, of which 13.2 was the writing of the PNG; after, 0.5 and 0.64 to 0.71 seconds.
  - _One synchronization with pCloud,_ started on the phone: 26 seconds, 2 notes and 3 attachments sent, nothing received, no trouble; the phone's service for it ran and stopped. Started from nothing twelve times, this version ran twelve times.
- **In windows of every size,** in the browser check: a small phone, a phone upright, on its side and with its keyboard up, a tablet upright and on its side, a small window, a laptop and a large monitor, from 360 by 640 to 2560 by 1440. In each the filter and the PDF preview are inside the window, their buttons in reach, a tag's name typed is answered with tags in view, and nothing is wider than its place.
- **In the browser check besides:** going back through everything named above, the editor of a picture with a menu, a text being written and a mark made among it; the filter among 600 tags with emulated fingers; a PDF of forty pages, every fifth on its side, scrolled through, gone to by number, made larger by wheel, mouse and two fingers, with no drawing of more pixels than it may have.
- **The PDF preview in the built Windows application, with real documents,** on an earlier build of this version: every PDF of 34 Evernote exports, 145 documents of 1 to 178 pages, 2,645 pages in all, nine of them with pages of more than one shape. All were shown and none refused; the first page was there after 0.8 seconds for the middle one and 5.2 for the slowest; made 3.3 times larger, each was sharp again after 0.3 seconds for the middle one and 2.7 for the slowest; the last page of each was reached and drawn.
- Automated: 184 tests of the Rust core and 12 of its round trips through ENEX, 27 of the native shell, 215 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- The built Windows application passed its general check (`npm run test:native`: 27 checks with an empty library, 30 with an export that holds PDFs) and the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12). Counting the tags of a listing took about a hundredth of a second on a real library of several thousand notes and some six hundred tags.
- The Windows program and the Android package were built from the released source.

### Not verified

- **Two fingers of a hand.** On the phone, one finger was the phone's own input; two were made in its web view, by the debugger, since the phone's input makes only one. The phone's owner tried the preview by hand and found the fault with Back that is fixed here.
- One phone. No tablet and no other phone was used: the other sizes are windows in a browser on a computer. Bever is not built for iOS, macOS or Linux; nothing in this version is particular to Android or Windows, but none of it was run on those.
- pCloud itself was reached by the one run on the phone, not from Windows. The Windows installers were built, not run.

## 1.2.1 — 2026-11-17

On Android, Bever sometimes closed a moment after it was opened, most often the first time after the device had been restarted, and Android said nothing about it. It no longer does.

### Fixed

- **Bever closing as it starts, on Android.** The window is made before the library is opened, and on Android its page loads meanwhile, on other threads. When the page was ready first, its first request found no library to ask, and that ended the application: two or three seconds after it was opened, with the loading screen showing. Android says nothing about an application that ends this way once. It happened when opening the library took longest, which is after the device was restarted, and now and then otherwise. A request that comes early now waits for the library, some tenths of a second, and is answered. Windows was not affected: there the page cannot load before the library is open.

### Compatibility

- Nothing changes in how notes are kept or synchronized. A library of 1.0.0 or later is opened as it is.

### What was verified

- **On the phone where it happened** (a Samsung phone with Android 17, with a library on it). Android's own record of 1.2.0 ending had the same reason each of five times, two to three seconds after the start: the state was asked for before it was there. Started from nothing twelve times, 1.2.0 ended once. The corrected program stayed in 30 of 30 such starts, and this version as released in 15 of 15. The first start after the phone was restarted is the one that counts: a request came 434 ms before the library was open, waited, and was answered, and Bever stayed open. No report of a crash was added in any of these.
- Automated: 183 tests of the Rust core and 12 of its round trips through ENEX, 27 of the native shell, two of them for a request that comes before set-up is done, 180 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- The built Windows application passed its general check (`npm run test:native`: 26 checks with an empty library, 30 with an export of 171 notes) and the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12).
- The Windows program and the Android package were built from the released source.

### Not verified

- One phone. No other Android device and no emulator was tried.
- pCloud itself was not reached with this version; nothing in how Bever synchronizes was changed.

## 1.2.0 — 2026-11-16

A note was stored anew, and given a new date, when no more was done to it than placing the cursor in it. A note is now stored only when what can be seen of it has changed. Besides that, a note can be made larger to look at, pinned to the top of its notebook, and shown in lists without a picture; and an import from Evernote brings the pins and the thumbnail choices Evernote has.

### Fixed

- **A note that is only touched is not changed.** The editor used to store a note whenever it said that something had happened to its document, and it says so for reasons that are not the writer's: a keyboard on a screen takes up the word under the cursor and puts it back, sometimes with a space after it; an empty line is added at the end of a note so that there is somewhere to write. The note was then written anew in the editor's own markup, got the present as its date, moved up in the list, and was sent to the other devices. Three things now each prevent that:
  - The editor compares what can be seen. For as long as its document shows nothing that the stored note does not, the note is the stored note. Spaces at the end of a line and empty lines at the end of the note cannot be seen and are no change; a letter typed and taken away again is none either.
  - What is unsaved is worked out, not remembered. A title typed again as it was, a tag added and removed, a move to another notebook and back leave nothing to save.
  - The library does not store a note that is given to it as it already has it.
- **An imported note stays as Evernote wrote it until it is changed.** Its markup is kept to the letter while it is only read, which is also what makes it comparable with Evernote afterwards.
- **Choosing a thumbnail does not change the note's date.** It is said about the note, not written in it.

### Added

- **Zoom.** A note is made larger to look at with two fingers spread on it, or with Ctrl and the wheel, which is also what a touchpad sends for the same gesture. It is the zoom of a page of a PDF: the lines stay as they are, nothing is wrapped anew, and what does not fit is reached by moving the note. What was under the fingers stays under them. The title, the toolbar and the rest of the window keep their size. A small label says how large the note is and brings it back to its own size; the next note opens at its own size.
- **Pin to notebook.** A note is pinned to the top of its notebook from its header, from its information, or, for several notes at once, from the list. The one pinned last stands first. A pinned note carries a pin wherever it is listed. Moved to another notebook it is not pinned there. Pinning is not an edit: the note keeps its date.
- **No thumbnail.** In a note's information, the picture that stands for it in the list of notes can be taken away, and brought back. A picture's own menu still chooses that picture.
- **Evernote's pins and thumbnail choices are imported.** An import from Evernote on this computer pins the notes that are pinned to their notebooks there, and gives each note the thumbnail it has there: the one chosen, or none where it was removed. The summary says how many. An export carries the thumbnail choice too, as `<thumbnail>` among a note's attributes, and the list of notes now goes by it; an export has no pins.
- `audit_evernote_local` compares the thumbnail chosen for each note and the notes pinned with Evernote.

### Compatibility

- **To get the pins and thumbnail choices into a library that was imported before, import again from Evernote on this computer.** Nothing is added. A note that was changed in Bever gets them like any other, and keeps what was written in it.
- A library of 1.0.0 or later is opened as it is. Nothing changes in how notes are kept or synchronized: a pin and a thumbnail choice are among the note's details, under `application-data`, and travel with the note. A device with an earlier version keeps them, shows a pinned note where its date puts it, and shows a note whose thumbnail was taken away by its largest picture.
- Each of Evernote's pins and thumbnail choices is offered once. One that is changed or taken away in Bever afterwards is not brought back by importing again.
- For those building on `bever-core`: `Library::set_thumbnail` (`models::ThumbnailChoice`), `Library::set_pinned` and `Library::offer_marks` (`marks::ForeignMarks`) are new; `NoteSummary` has `pinned`; `LocalImportReport` has `thumbnails_brought` and `pins_brought`; `Library::save_note` returns the stored note unchanged, with its revision, when it is given the note as it is stored; a note's import key no longer includes its marks.

### What was verified

- Automated: 183 tests of the Rust core and 12 of its round trips through ENEX, 25 of the native shell, 180 of the interface, and the browser check. `cargo audit` and `npm audit` find no vulnerability.
- **A note that is only touched.** In the built Windows application, a note imported from files in Evernote's form was opened, the cursor was placed and moved in it, a letter was typed and taken away, and a space was typed at the end of a line: its stored page was the same to the letter afterwards, with the same date and revision. A letter that stayed was stored. In the browser check the same was done with a count of how often the note was stored, which stayed at nothing, also for a title typed again as it was. Unit tests cover a word written over itself, as a keyboard does it, a space put after it at the end of its line, an empty line added at the end of a note that ends in a rule, and everything that can be seen being taken for a change.
- **Zoom.** In the browser check, on a screen of a phone's size that takes touches, two fingers moved from 60 to 180 pixels apart made the note three times as large. A paragraph's box grew by that much in both directions, so no line was wrapped anew; the note could be moved sideways; what was between the fingers stayed between them to 4 pixels; the title and the window kept their size. The label brought the note back to its own size, and fingers brought together did not make it smaller than that. Ctrl and the wheel did the same on a desktop.
- **Pins and thumbnails.** Core tests: a pinned note is first in its notebook and where its date puts it elsewhere, keeps its date, is not pinned in a notebook it is moved to, and reaches a second device pinned; a thumbnail can be a chosen picture, none, or the one found, and an export that says which is believed and writes it back. In the browser check and in the built application a note was pinned from its header, from its information and from a selection, and a thumbnail was taken away and brought back.
- **The import, against one account.** A copy of a library of 4,834 notes as 1.1.3 had imported it differed from Evernote in 10 pins and 4 thumbnail choices. Imported again with this version: no note added, 2 brought up to what Evernote has now, 10 pinned, 4 given their choice (three removed, one chosen); after that the audit differed from Evernote only in 4 notes whose attachments Evernote itself does not have on the computer. The whole account imported anew: 4,829 notes with 7,805 attachments, 140 tasks, 10 pins and 4 thumbnail choices; the audit, with all 7,751 files read and hashed (6.6 GB), found nothing that differs but the 5 notes Evernote does not have whole, which the import names.
- The 160 exports of the same account (8.6 GB) were read for what they say: `<thumbnail>` is in 4 notes, empty in 3 of them; nothing in any export says that a note is pinned.
- The built Windows application passed its general check (`npm run test:native`: 26 checks with an empty library, 30 with an export of 171 notes) and the synchronization check against a stand-in for pCloud (`npm run test:sync`: 13 and 12).
- The Windows program and the Android package were built from the released source.

### Not verified

- **What set the editor off in the reported case was not found.** The note's kept earlier versions showed what had happened: its page written anew with the same text, twice with a space after a link at the end of a line. The same note, in a copy of that library and in the application, was touched in 27 ways (clicks in every line, the keys, a selection, taps, a word taken up as text being composed) without 1.1.3 changing it. The fix does not depend on the cause: whatever makes the editor change its document without anything to be seen changing is no longer a change of the note.
- **Zoom was tried with touches made by a program, in the engine of a desktop browser.** It was not tried with fingers on an Android device or on a touch screen under Windows, and how smoothly a very long note follows the fingers was not measured.
- Nothing in this release was run on an Android device; the Android package was built.
- Which picture Evernote shows for a note where none is chosen was not compared with the one Bever finds.
- pCloud itself was not reached with this version. That a pin and a thumbnail choice reach a second device is tested with the stand-in the core's tests use.

## 1.1.3 — 2026-11-15

A first synchronization of 4,832 notes ended seventeen minutes in, on one file that Windows would not let be read, with nothing to say what had happened but "os error 225". Started again, it could not be stopped, and Bever could not be quit while it ran. A run now goes on past such a file and names it, can be stopped at any moment, and leaves a record of itself; and quitting quits.

### What had happened

Windows' own antivirus took one attachment for harmful as Bever read it to upload it, and withheld it: that is error 225. It was a judgement of the moment, from its online service: the same file was read and sent again later without objection. Bever treated the one unreadable file as the end of the run. Neither pCloud nor the computer going to sleep had a part in it: pCloud had taken 1.2 GB in those seventeen minutes at a steady pace, and took more as soon as the run was started again; and the run had gone on for eleven minutes after the screen turned off.

### Fixed

- **One file that cannot be read no longer ends a run.** Its note is held back, with any other note that has the same file, and everything else is synchronized. The run ends as complete and says which note and which attachment it held back, and why: the security software of the device withheld the file, the file is missing, or another program holds it. Nothing of a held-back note is sent, so no other device receives a note whose attachment it cannot get. The next run tries again.
- **A run can be stopped.** While a run goes, Settings has **Stop** beside it. The run ends at once: a transfer under way is cut off at its next piece, a request that hangs on a dead connection is not waited for, and a pause between attempts ends. What was transferred stays, and the next run goes on from there.
- **Quit quits.** With a run going, **Quit** in the tray hid the window and waited for the run to finish, which could be hours, and said nothing. It now reads **Stop synchronizing and quit**, stops the run and leaves; after three seconds Bever leaves whether the run has ended or not. Closing the window still keeps a run going in the tray, which now says that Bever is synchronizing.
- **A failure says what it is.** An error of the system that has a plain meaning is given it: security software withheld a file, the disk is full, another program holds a file. A failed request says whether there was no connection (with the system's reason), no answer in time, or a connection that broke off, where it said "error sending request" before. pCloud asking for fewer requests, and pCloud failing inside, are told apart.
- **A lost connection is waited out.** A request that does not complete is made again after 1, 3, 9, 27 and 60 seconds, a minute and a half in all, where it was given up after four seconds. A connection whose other end is gone is found out by probing it after 30 quiet seconds. Storing a download on a full disk is no longer taken for a lost connection and asked for again.

### Added

- **Recent runs.** The library keeps a record of its latest twenty runs: when each began and ended, how it ended and why, what it moved, how many notes it held back, and how many requests had to be made again. It is written as a run goes, so a run that never got to say how it ended is in it too, with the time it was last seen at work: Bever was closed, or the device slept or went off, under it. Settings shows the record, and opens it by itself when the latest run did not end well.
- **How many requests were made again** is shown while a run goes and when it ends, and how many of them because the storage service asked for fewer. A service that limits a run is seen to do so.
- **Windows is asked to stay awake while a run goes.** The screen turns off as usual. Windows grants this on mains power, and on battery for as long as its rules for standby allow.
- `npm run test:sync` drives the built Windows application through a whole first synchronization against a stand-in for pCloud that the test runs on the same computer.

### Changed

- What is the same for every storage service is no longer part of the pCloud adapter. Making a request, stopping it, making it again, counting, and telling an unreadable file from a lost connection are in `sync/transport.rs`; `pcloud.rs` holds what is pCloud's. The shell chooses the storage in one place. `docs/sync.md` says what a further service would have to bring.

### Compatibility

- 1.1.3 works on the library of 1.0.0 and later as it is, and synchronizes with 1.1.0, 1.1.1 and 1.1.2: nothing changes in what is kept in pCloud. The record of runs is a setting of its own in the library, which earlier versions leave alone.
- For those building on `bever-core`: `BeverError` has `Cancelled`, and its text for an error of the system begins with what the error means where that is known (`FileTrouble`); `SyncOptions` has `cancel` (`sync::Cancel`); `PCloudClient` has `stopped_by` and `stand_in`; `TransferMetrics`, `SyncReport` and `SyncProgress` count requests made again; `Library::sync_runs` gives the record (`sync::SyncRun`); `RemoteStore::upload_file` fails with `BeverError::Io` when it is the local file that cannot be read.

### What was verified

- Automated: 175 tests of the Rust core and 12 of its round trips through ENEX, 25 of the native shell, 166 of the interface, and the browser check, which now starts a run that only pretends, stops it, and reads the record of runs, on a desktop and at a phone's size. `cargo audit` and `npm audit` find no vulnerability.
- New among the core's tests: an attachment that cannot be read holds back its note and the note that shares it, and nothing else, and both go once it can be read; a run stopped as its notes go up ends as stopped, and the next one sends the rest and nothing twice; a run stopped before it began asks nothing of the remote; every run leaves its record, whether it completed, failed with its reason, or never got to end; what Windows answers when its antivirus withholds a file (error 225) is said in words.
- The transport, against a server on the same computer: an upload of 32 MB that the server does not take, and a download that stops arriving, each return within three seconds of being stopped; a pause between attempts ends when the run is stopped; a request that is turned away (HTTP 429, 503) is made again and counted, and one that is refused is not; a download cut short is asked for again; a file that fails while it is read is an error of the file and is not asked for again, and neither is a full disk.
- The built Windows application was driven through a first synchronization of 120 notes with 86 MB of attachments against a stand-in for pCloud (`npm run test:sync`, 13 checks). Stop ended a run 0.13 seconds after it was clicked, with four transfers cut off and nothing arriving afterwards. A file held open by another program held back its one note while the other 119 were synchronized, and the note went with the next run. A run that was refused because the account was full said so. With the window closed during a run the application stayed, and stopping that run ended the application 0.1 seconds later. The record of runs was there after a restart. The application killed in the middle of a run left "Did not finish" in the record, and the next run finished what was left.
- The same with the 171 notes and 390 attachments (134 MB) of a real export in the library too, among them the file that Windows had withheld on the night this began. This time Windows let it be read, and it was sent.
- The request to stay awake reaches Windows: while it is held, Windows reports the system as required (`CallNtPowerInformation`).
- The general check of the built application (`npm run test:native`) passes as before: 23 checks with an empty library, 27 with an imported one of 171 notes.
- The Windows program and the Android package were built from the released source.

### Not verified

- **pCloud itself was not reached with this version.** No sign-in was saved on the development machine. The stand-in answers as pCloud answered 1.1.2 and as its documentation says. The requests are made as 1.1.2 made them; what changed is how they are waited for, stopped and made again.
- **The antivirus could not be made to withhold the file again.** Windows read the same file without objection on every later attempt. What Bever does when a file is withheld was tested with a file held open by another program (error 32), and in the core's tests with the code Windows gave that night (225).
- **Quit in the tray was not clicked by a test.** What it does, stopping the run and then leaving, was tested through the window's close button followed by stopping the run. The three seconds after which Bever leaves regardless were not exercised.
- That Windows keeps a computer awake through a night was not waited for. The request is made and Windows knows of it; what it grants on battery is its own decision.
- A connection lost in the middle of a run was not tried in the built application. The transport's tests cover a server that stops taking or sending, and a connection that breaks off.
- Nothing in this release was run on an Android device; the Android package was built. Stop is in Settings there as well; the notification has no Stop of its own.

## 1.1.2 — 2026-11-15

An import from the Evernote application gave some notes another title than Evernote shows, and left tasks out without saying so. Both are put right, in a library that was imported before as well: import again, and the notes that are there are corrected where they stand.

### Fixed

- **A note without a title has the title Evernote shows.** Evernote shows a note that was given no title under words of its text. Bever called every such note “Untitled Note”, as an Evernote export does. In one account of 4,832 notes that was the wrong name for 123 notes, and two of them were among the shortcuts.
- **Tasks come with their notes.** Evernote keeps tasks apart from a note's text, and a note that had tasks showed an empty box in their place: 140 tasks in 12 notes of that account. Each group of tasks is now a checklist where it stood, in Evernote's order, finished tasks ticked, with the day or time each is due and when it reminds. The same is done with the tasks of an ENEX file.
- **Importing again from Evernote corrects what is here, and adds nothing twice.** A note that was not changed in Bever is brought to what Evernote has now, in place, also where Evernote changed it without making it later: a tag put on a note used to bring a second copy of the note.
- **Tags that no note has** come when every notebook is imported: 23 were left behind in that account.
- A shortcut to a note follows the note's title when an import changes it.

### Added

- **The import's summary says what it did not bring**: how many notes lie in Evernote's trash, how many of Evernote's shortcuts lead to something it has no more, and which notes name an attachment that Evernote itself has lost. It also says how many tasks came as checklists.
- **Shortcuts, notebooks and tags are three boxes in the sidebar that fold alike.** Each has an arrow that folds it away and says how many it holds; the shortcuts could not be folded before. What is in a stack or in a tag stands further in, under the name of what holds it, where before it began under its picture.
- `cargo run --release -p bever-core --example audit_evernote_local -- <library folder>` compares a library with what Evernote has on the computer, note by note, without going through the importer, and prints what differs.

### How the import was checked

A library of 4,832 notes, imported from Evernote 11 with this version, was compared with Evernote's own data by that program:

- every note is there once, with the title Evernote shows, its times, notebook, stack, tags, author and source;
- all 7,840 attachments agree in hash, size, type, name and order, and each of their 7,786 files in the library (6.7 GB) was read and has the hash it is kept under;
- the text of every note is, letter for letter, the text Evernote keeps for its own search, which is another reading of the note than Bever's: 3,477 notes with 3.3 million characters, and 1,343 notes that have no text in either;
- all 140 tasks are in their notes, and all 602 tags are there, nested as in Evernote;
- tables, rows, cells, lists, links, headings and rules are as many in the page Bever keeps of each note as in the note's markup.

The same library as 1.1.1 had imported it, imported again with this version: 135 notes brought up to what Evernote has, none added, and the same result, but for one note that had been changed in Bever.

### Compatibility

- **Import again to correct a library that 1.1.1 or earlier imported from Evernote.** Notes you changed in Bever keep what you wrote; of those only a title that is still “Untitled Note” is put right.
- **A note with tasks is no longer what its export holds**: it has checklists where its tasks were, and is exported so. Who a task is assigned to, its flag, priority and recurrence, and muted reminders are not brought.
- 1.1.2, 1.1.1 and 1.1.0 work on the same library and synchronize with each other.
- For those building on `bever-core`: `EnexNote` has `earlier` and `tasks`; `Library::import_local_note` is how a note from Evernote's files is imported; `Library::add_shortcuts_as` returns two counts; `LocalImportReport` and `ImportReport` have more counts.

### Not verified

- Nothing in this release was run on an Android device; the Android package was built, and the sidebar was looked at in a browser of a phone's size.
- Tasks in an ENEX file are read as Evernote's published format has them (`evernote-export4.dtd`). No export with tasks was at hand to try it on.
- How tasks look in Evernote was not compared by eye: their words, order, state and times are taken from Evernote's data.
- The check against Evernote was made on one account, with Evernote 11 on Windows.
- Synchronization was not run against pCloud, since no sign-in was saved on the development machine. Its tests against a stand-in for pCloud pass.

## 1.1.1 — 2026-11-14

Two of the libraries Bever is built from are brought up to versions with no known vulnerability. Nothing else changes.

### Security

The Rust dependencies were checked against the RustSec advisory database (`cargo audit`), which 1.1.0 had not been able to do. The check named three advisories, and now names none.

- **SQLite 3.54.1** in place of 3.50.2. SQLite before 3.54.0 can give back stale memory of the program when it opens a database together with a write-ahead log made for the purpose (CVE-2026-119375, RUSTSEC-2026-0459). Bever opens its own library and, for an import from Evernote on the same computer, Evernote's files. Both are in the user's own folders, so making use of this took access that already gave more.
- **The XML reader `quick-xml` 0.42** in place of 0.38. Two advisories stand against the older version (RUSTSEC-2026-0194, RUSTSEC-2026-0195): a start tag with very many attributes or namespace declarations could take a long time or much memory. Bever's reading of ENEX did not get to either. It does not resolve namespaces, and 1.1.0 reads an export that has 300,000 attributes on one tag in a tenth of a second.

The check still warns of six crates as unmaintained or unsound, none with a known vulnerability. Five belong to the Linux desktop and are not in the Windows or the Android application. The sixth, `fxhash`, is used by the HTML parser.

### Compatibility

- **1.1.1 and 1.1.0 work on the same library and synchronize with each other.** The library, the synchronized folder and the settings are as 1.1.0 left them; nothing is converted.
- **Exports are read as before,** also one with bytes that are not UTF-8, which is imported with "�" where they were. The newer XML reader stops at such bytes, so they are replaced before it reads them.
- For those building on `bever-core`: it depends on `quick-xml` 0.42 and `rusqlite` 0.42, and `BeverError::Xml` carries the error of the newer `quick-xml`.

### Not verified

- Nothing in this release was run on an Android device; the Android package was built.
- Synchronization was not run against pCloud this time, since no sign-in was saved on the development machine. Its tests against a stand-in for pCloud pass.
- The comparisons of speed are from one computer.

## 1.1.0 — 2026-11-14

### Added

- **Back and forward** among the notes and the lists you have been at, as in a browser: the arrows beside the name in the sidebar, Alt+Left and Alt+Right, or the side buttons of a mouse. A search that is typed counts as one place, and the screens of notebooks and of tags are places too.
- **A guard against changing a note by mistake.** Notes still save by themselves. The padlock in a note's header makes it read-only until it is unlocked. Once a note has been changed, **Discard changes** puts it back as it was when you opened it: its text, title, tags, details, and the date it was last changed. Before the first change of each visit Bever keeps the note as it was; the last five such versions are listed under **Note information** and any of them can be put back. Under **Settings & sync**, notes can be made to open read-only. The versions stay on the device and are not synchronized.
- **A search can be a shortcut.** The star in the search field keeps the words typed among the shortcuts, which also show what each one leads to: a note, a notebook, a stack, a tag, or a search.
- **Shortcuts come along from Evernote.** Importing from Evernote on this computer adds its shortcuts to notes, notebooks, stacks, tags, and saved searches, in its order, where what they point to is in the library. One that was removed here is not brought back.

### Changed

- **What a search found is ordered by where the words are:** in the title first, then in the notebook's name, then in the tags, then in the text. Within each, notes that have every word whole come before those in which a word only begins so, and then the words in the order typed and close together come first: “my apple” finds “my apple” before “my friend's apple” before “apple of my eye”. The name of a notebook now answers a search for the notes in it.
- **The order chosen for a list is remembered on the device:** of the list of notes, through a search and in every notebook, and of the notebooks and the tags on their screens.
- **A note that is put out of sight stops playing.** A video or a recording went on playing after going back to the list on a phone, or behind the screens of notebooks and tags, with nothing to stop it by.
- **Changing a note costs the same however many notes there are.** The search index was read from end to end to find a note's entry, so saving grew slower with the library and an import slower with every note it had brought. On a library of 4,833 notes the index is made anew in 1.4 seconds instead of 33.
- **A library made by 1.0.0 is opened as it is.** What is new is kept in tables of its own, and the search index is made anew from the notes the first time, which takes a moment.

### Fixed

- **One Bever runs for one library.** Started a second time, for instance while a synchronization kept it running without its window, it opened a second window on the same notes, each saving over what the other wrote. The one that is running now comes to the front.
- **A note that cannot be drawn says so** and leaves the lists to go on from, instead of an empty window.
- **A failure inside one operation no longer stops the library** until the application is started again.

### Compatibility

- **Every device that synchronizes a library should run 1.1.0.** A search kept as a shortcut reaches the other devices with the other shortcuts; 1.0.0 does not know what it is and shows it as a tag that has no notes.
- **Going back to 1.0.0 is not supported.** It was not tried. A library that 1.0.0 has changed in between has its search index made anew when 1.1.0 opens it again.
- **A search finds more than it did,** since the name of a notebook answers it, and what it finds is in another order.
- **Alt+Left and Alt+Right** now go back and forward in every part of the window.
- **Importing from Evernote again adds its shortcuts** to a library that was imported before.
- For those building on `bever-core`: the search index has a `notebook` column and its columns are in another order; `Library::toggle_shortcut` takes `"search"`; `LocalImportReport` has `shortcuts_added`.

### Not verified

- Nothing in this release was run on an Android device: the padlock, discarding changes, and media stopping on going back were tried in a phone-sized browser and in the Windows application.
- The Rust dependencies were not checked for known vulnerabilities on the development machine, where the tool for it is not installed; a weekly check on GitHub is added for both the Rust and the JavaScript dependencies. The JavaScript ones were checked: none known.
- The figures for speed are from a copy of one library's database on one computer.

## 1.0.0 — 2026-11-14

The first release of Bever, for Windows and Android.

### Library

- Notes, notebooks, notebook stacks, tags, shortcuts, and a trash that can be restored from or emptied. Several notes can be moved, copied, tagged, trashed, restored, deleted, and exported at once.
- Tags nest inside tags, as deep as you like, and a notebook belongs to a stack. Names are listed with their numbers read as numbers: `note-2` before `note-10`.
- **Notebooks** and **Tags** each have a screen of their own, reached from their heading in the sidebar: find one by name, see how many notes it has, order them by name or by number of notes, and rename, move, export, or delete one.
- The list of notes has a place for every note from the start, so its scroll bar is that of the whole list, and only what is looked at is loaded. On a phone a handle at its edge can be dragged to any part of it.
- The list shows each note by its largest picture, or by the one chosen for it from a picture's menu.
- Everything is kept on the device: the notes, their attachments, and the search index. There is no account and no application server.

### Editing

- Rich text, tables, checklists, code blocks, links between notes, and attachments from a file picker, the clipboard, or drag and drop. Pictures, audio, video, and PDF pages are shown in the note.
- Pictures can be sized, aligned, and annotated with arrows, shapes, text, stamps, pen, and highlighter; the marks stay separate things that can be changed later.
- Sketches open stroke by stroke: pen, highlighter, eraser, shapes snapped from hand-drawn lines, and a selection that can be moved, resized by a corner, and given another colour or pen size.
- Web clippings, and laid-out HTML pasted into a note, are shown with their own layout and can be made editable.
- Notes save by themselves. A note that changed underneath an open editor is kept beside yours as a conflict copy.

### Search

- Offline full-text search over titles, text, tags, notebooks, attachment names, and the text recognised in pictures, with operators such as `tag:`, `notebook:`, `created:`, and `intitle:`.
- What was typed is looked for in titles first: a note named so comes before notes that only mention the words. The passage that answers the search is shown under the title.
- A search that finds nothing as typed is made again with the words of the library that are spelt nearly so (a letter missing, too many, or wrong, or two letters swapped), and says which spelling it took.
- A note opened from a search shows what the search found, in its text and in its pictures, and the marks can be switched off. Find in a note steps through its text and the text of its pictures.
- Text in PNG, JPEG, and WebP pictures can be recognised on the device, in the background, with the place of every word.

### Bringing notes along

- ENEX files are imported several at once, each into a notebook you choose, and exported again without loss: the original markup, metadata, attachments, and recognised text are kept. A note that came from an Evernote export and was not changed is exported as the same text, byte for byte.
- On Windows, notes can be read straight from the files the Evernote application keeps on the same computer, every notebook at once, with its stacks and the nesting of its tags. Nothing is signed in to and nothing is sent anywhere.
- A note of which Evernote does not hold every attachment is named, with what is missing of it, and can be imported without it.
- Importing again brings notes up to date instead of adding them a second time.

### Synchronization

- Optional synchronization through your own pCloud storage, started by you: revisions, conflict copies, and deletions that reach your other devices. The remote copy is not end-to-end encrypted.
- A run asks pCloud for as little as it can: two requests when nothing has changed, three to send one edited note. The count is shown after each run.

### Not in this release

- End-to-end encryption of the remote copy, scheduled synchronization, and other storage services than pCloud.
- Linux, macOS, and iOS builds; signed installers.
- The Android build is compiled and packaged, but was not run on a device as part of the release checks.
