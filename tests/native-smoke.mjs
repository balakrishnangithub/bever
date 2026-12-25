// Drives the real Windows application, not the browser demonstration.
//
//   npm run tauri -- build --no-bundle
//   node tests/native-smoke.mjs
//   BEVER_SMOKE_ENEX=C:\path\notes.enex node tests/native-smoke.mjs
//
// The application is started with its own temporary library
// (BEVER_DATA_DIR) and its own WebView2 profile, so the installed
// application and the user's notes are never touched; this is checked at the
// end. Playwright attaches to the WebView2 window over its debugging port
// and exercises what only the native side can do: the Rust commands, the
// bever: attachment protocol, raw-byte attachments, and file cleanup.
//
// With BEVER_SMOKE_ENEX set, that export is imported first (through the
// import_enex example, since the import dialog is a native file picker) and
// the checks run against a real library.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium, expect } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const executable = join(root, 'target/release/bever.exe');
const importer = join(root, 'target/release/examples/import_enex.exe');
const exportFile = process.env.BEVER_SMOKE_ENEX;
const port = 9333;

if (!existsSync(executable)) {
  throw new Error(`Build the application first: ${executable} does not exist.`);
}

const work = mkdtempSync(join(tmpdir(), 'bever-smoke-'));
const dataDirectory = join(work, 'library');
const profile = join(work, 'webview');
const userLibrary = join(process.env.APPDATA ?? '', 'io.github.balakrishnangithub.bever', 'bever.db');
const userLibraryBefore = existsSync(userLibrary) ? statSync(userLibrary).mtimeMs : null;

/** Attachment files in the temporary library. */
const blobFiles = () =>
  existsSync(join(dataDirectory, 'blobs'))
    ? readdirSync(join(dataDirectory, 'blobs'), { recursive: true, withFileTypes: true }).filter(
        (entry) => entry.isFile() && !entry.name.startsWith('.'),
      ).length
    : 0;

/** A note of the test's own that another links to, by nothing but this address. */
const linkedGuid = 'aaaaaaaa-0000-4000-8000-000000000001';
const linkedAddress = `evernote:///view/123456/s12/${linkedGuid}/${linkedGuid}`;

let imported = null;
if (exportFile) {
  if (!existsSync(importer)) {
    throw new Error('Build the importer first: cargo build --release -p bever-core --example import_enex');
  }
  const summary = execFileSync(importer, [exportFile, dataDirectory], { encoding: 'utf8' });
  const match = /Imported (\d+) notes, (\d+) attachments/.exec(summary);
  imported = { notes: Number(match?.[1]), attachments: Number(match?.[2]) };
  // And a note of the test's own that is a list to its very end, which is
  // where the editor adds a line of its own; see the check that opens it.
  const listExport = join(work, 'Grains.enex');
  writeFileSync(
    listExport,
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">' +
      '<en-export export-date="20261118T000000Z" application="Evernote" version="10.0">' +
      '<note><title>Grains to try</title>' +
      '<created>20240111T192505Z</created><updated>20240130T141156Z</updated>' +
      '<content><![CDATA[<?xml version="1.0" encoding="UTF-8" standalone="no"?>' +
      '<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">' +
      '<en-note><ul><li><div>Oats</div></li><li><div>Maltbarley</div></li></ul>' +
      '<div><br/></div><hr/><div><br/></div>' +
      '<ul><li><div>Rye</div></li><li><div>Millet</div></li></ul></en-note>]]></content></note></en-export>',
  );
  execFileSync(importer, [listExport, dataDirectory], { encoding: 'utf8' });
  imported.notes += 1;
  // And two notes of the test's own, one with a link to the other that
  // says nothing but the other's address, as Evernote writes a link it
  // shows by the title it looks up; see the check that opens it.
  const linksExport = join(work, 'Links.enex');
  const enexNote = (title, guid, body) =>
    `<note><title>${title}</title><guid>${guid}</guid>` +
    '<created>20240111T192505Z</created><updated>20240130T141156Z</updated>' +
    '<content><![CDATA[<?xml version="1.0" encoding="UTF-8" standalone="no"?>' +
    '<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">' +
    `<en-note>${body}</en-note>]]></content></note>`;
  writeFileSync(
    linksExport,
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">' +
      '<en-export export-date="20261119T000000Z" application="Evernote" version="10.0">' +
      enexNote('Linked to by an address', linkedGuid, '<div>The note the link leads to.</div>') +
      enexNote(
        'Says only an address',
        'aaaaaaaa-0000-4000-8000-000000000002',
        `<div>See <a href="${linkedAddress}/" rev="{&quot;isCached&quot;:false}">${linkedAddress}</a> first.</div><div>The end.</div>`,
      ) +
      '</en-export>',
  );
  execFileSync(importer, [linksExport, dataDirectory], { encoding: 'utf8' });
  imported.notes += 2;
  console.log(`Imported ${imported.notes} notes and ${imported.attachments} attachments for the run.`);
}

// A folder in the form the Evernote application keeps its data in: one
// notebook in a stack, with one note that has an attachment. The note's
// body is a Yjs document, made with that library.
const evernote = join(work, 'Evernote');
{
  const site = 'https%3A%2F%2Fwww.evernote.com';
  const note = '11111111-2222-3333-4444-555555555555';
  const hash = '72adfd72c0caeec500581c85d0f5ce67';
  mkdirSync(join(evernote, 'conduit-storage', site), { recursive: true });
  const database = new DatabaseSync(join(evernote, 'conduit-storage', site, 'UDB-User42+RemoteGraph.sql'));
  database.exec(`
    CREATE TABLE Nodes_Notebook(id TEXT, label TEXT, personal_Stack_id TEXT);
    CREATE TABLE Nodes_Note(id TEXT, label TEXT, isUntitled BOOLEAN, created INTEGER, updated INTEGER,
      deleted INTEGER, parent_Notebook_id TEXT, editor_author TEXT, source TEXT, source_URL TEXT,
      source_application TEXT);
    CREATE TABLE Nodes_Tag(id TEXT, label TEXT);
    CREATE TABLE NoteTag(id TEXT, Note_id TEXT, Tag_id TEXT);
    CREATE TABLE Attachment(id TEXT, filename TEXT, mime TEXT, width INTEGER, height INTEGER,
      isActive BOOLEAN, dataHash TEXT, dataSize INTEGER, applicationDataKeys TEXT,
      applicationData TEXT, shardId TEXT, parent_Note_id TEXT);
    INSERT INTO Nodes_Notebook VALUES ('nb-1', 'Smoke travel', 'Stack:Smoke stack');
    INSERT INTO Nodes_Note VALUES ('${note}', 'First note', 0, 1700000000789, 1700000100123, NULL, 'nb-1', 'Ada', NULL, NULL, NULL);
    INSERT INTO Nodes_Tag VALUES ('tag-1', 'smoke-tag');
    INSERT INTO NoteTag VALUES ('1', '${note}', 'tag-1');
    INSERT INTO Attachment VALUES ('att-1', 'notes.txt', 'text/plain', 0, 0, 1, '${hash}', 16, '[]', NULL, 's1', '${note}');
    CREATE TABLE Nodes_SavedSearch(id TEXT, query TEXT, label TEXT);
    CREATE TABLE Nodes_Shortcut(id TEXT, sortOrder TEXT, source_Stack_id TEXT, source_Note_id TEXT,
      source_Notebook_id TEXT, source_Tag_id TEXT, source_SavedSearch_id TEXT, label TEXT);
    INSERT INTO Nodes_Shortcut VALUES
      ('s-1', 'V', NULL, '${note}', NULL, NULL, NULL, ''),
      ('s-2', 'M', NULL, NULL, 'nb-1', NULL, NULL, ''),
      ('s-3', 'X', 'Stack:A stack that is gone', NULL, NULL, NULL, NULL, '');
    -- A task of the note, which Evernote keeps apart from the note's text,
    -- and a note that lies in Evernote's trash.
    CREATE TABLE Nodes_Task(id TEXT, label TEXT, status TEXT, sortWeight TEXT, taskGroupNoteLevelID TEXT,
      created INTEGER, dueDate INTEGER, dueDateUIOption TEXT, deleted INTEGER, parent_Note_id TEXT);
    INSERT INTO Nodes_Task VALUES ('task-1', 'Pack the smoke bag', 'completed', 'B', 'group-1', 1700000000000, NULL, NULL, NULL, '${note}');
    INSERT INTO Nodes_Note VALUES ('99999999-2222-3333-4444-555555555555', 'Thrown away', 0, 1, 1, 1700000000000, 'nb-1', NULL, NULL, NULL, NULL);
    -- What Evernote says about a note beside what is in it: the first note
    -- has its thumbnail removed, and is pinned to its notebook.
    ALTER TABLE Nodes_Note ADD COLUMN selectedThumbnailHash TEXT;
    UPDATE Nodes_Note SET selectedThumbnailHash = '' WHERE id = '${note}';
    CREATE TABLE Nodes_Preferences(id TEXT, clientInfo TEXT);
  `);
  database
    .prepare('INSERT INTO Nodes_Preferences VALUES (?, ?)')
    .run('preferences', JSON.stringify({ PINNED_NOTES_IN_NOTEBOOK: JSON.stringify({ 'nb-1': [note] }) }));
  database.close();
  const body = join(evernote, 'conduit-fs', site, 'someone', 'rte', 'Note', 'internal_rteDoc', '111', '555');
  mkdirSync(body, { recursive: true });
  writeFileSync(
    join(body, `${note}.dat`),
    Buffer.from(
      'AQwVAAcBB2NvbnRlbnQDB2VuLW5vdGUHABUAAwNkaXYHABUBBgQAFQIPSGVsbG8gJiBnb29kYnllhxUBAwNkaXYHABUSAwhlbi1tZWRpYSgAFRMEaGFzaAF3IDcyYWRmZDcyYzBjYWVlYzUwMDU4MWM4NWQwZjVjZTY3KAAVEwR0eXBlAXcKdGV4dC9wbGFpbocVEgMDZGl2BwAVFgMCYnIEAQV0aXRsZQpGaXJzdCBub3RlKAEQY3VzdG9tTm90ZVN0eWxlcw1oZWFkaW5nU3R5bGVzAXYBB2lzRW1wdHl4AA==',
      'base64',
    ),
  );
  mkdirSync(join(evernote, 'resource-cache', '7', note), { recursive: true });
  writeFileSync(join(evernote, 'resource-cache', '7', note, hash), 'attachment bytes');
}

const start = () =>
  spawn(executable, [], {
    cwd: root,
    env: {
      ...process.env,
      BEVER_DATA_DIR: dataDirectory,
      // The installed Evernote and its notes are never read by this test.
      BEVER_EVERNOTE_DIR: evernote,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    stdio: 'ignore',
  });
/** Waits for the WebView of `process` to accept a debugger, and attaches. */
const attach = async (process) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      // What answers may be the application that was just left, on its way
      // out: connecting to it fails, and is tried again with the one that
      // was started.
      if (response.ok) return await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      // Not listening yet.
    }
    if (process.exitCode !== null) throw new Error(`Bever exited with code ${process.exitCode}`);
    if (attempt > 120) throw new Error('The application window did not appear within 60 seconds.');
    await new Promise((done) => setTimeout(done, 500));
  }
};
/** Entries of Windows Credential Manager that belong to Bever. */
const savedLogins = () =>
  execFileSync('cmdkey', ['/list'], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => /bever/i.test(line)).length;
const savedLoginsBefore = savedLogins();
let application = start();

const passed = [];
const check = (description) => {
  passed.push(description);
  console.log(`  ok: ${description}`);
};

let browser;
try {
  browser = await attach(application);
  const page = browser.contexts()[0].pages()[0];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // What the content security policy refuses is reported on the console.
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text())) errors.push(message.text());
  });
  // Requests that would leave the device. The test names a host that cannot exist.
  const webRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) webRequests.push(request.url());
  });
  await page.locator('.loading-screen').waitFor({ state: 'detached', timeout: 60000 });
  await expect(page.locator('.primary-nav').getByRole('button', { name: /All notes/ })).toBeVisible();
  check('the window opens on its own temporary library');

  const total = async () =>
    Number((await page.locator('.notes-header h1 span').innerText()).replace(/\D/g, ''));

  /** A note as the library has it, read from its file. */
  const stored = (title) => {
    const database = new DatabaseSync(join(dataDirectory, 'bever.db'), { readOnly: true });
    const row = database
      .prepare(
        'SELECT revision, updated_at AS updated, content_html AS html, attributes_json AS attributes FROM notes WHERE title = ?',
      )
      .get(title);
    database.close();
    return { ...row };
  };

  /** Presses a button a mouse has for going back or forward. */
  const pointer = await page.context().newCDPSession(page);
  const mouseButton = async (button) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await pointer.send('Input.dispatchMouseEvent', {
        type,
        x: 700,
        y: 500,
        button,
        buttons: type === 'mousePressed' ? (button === 'back' ? 8 : 16) : 0,
        clickCount: 1,
      });
    }
  };

  if (imported) {
    await expect(page.locator('.primary-nav .row-count')).toHaveText(imported.notes.toLocaleString());
    expect(await total()).toBe(imported.notes);
    check(`the list reports all ${imported.notes} imported notes`);

    // Scrolling reaches the last note, however many there are.
    let loaded = 0;
    for (let pass = 0; pass < 400; pass += 1) {
      loaded = await page.evaluate(async () => {
        const list = document.querySelector('.note-list');
        list.scrollTop = list.scrollHeight;
        await new Promise((done) => setTimeout(done, 60));
        return Math.round(list.scrollHeight / 138);
      });
      if (loaded >= imported.notes) break;
    }
    expect(loaded).toBeGreaterThanOrEqual(imported.notes);
    check('scrolling loads every note, page by page');
    await page.locator('.note-list').evaluate((list) => (list.scrollTop = 0));

    // Opening a note from a search is not writing in it. The note is a list
    // to its end: the search's marks make the editor add its empty line
    // there, which is not the writer's and must not store the note anew.
    const listed = stored('Grains to try');
    expect(listed.html.trimEnd().endsWith('</ul>')).toBe(true);
    for (const [search, marks] of [
      ['maltbarley', 1],
      ['intitle:"Grains to try" grains', 0],
    ]) {
      await page.getByLabel('Search notes').fill(search);
      await page.getByRole('heading', { name: 'Grains to try', exact: true }).click();
      await expect(page.locator('.note-prose li')).toHaveCount(4);
      await expect(page.locator('.note-prose .note-find-match')).toHaveCount(marks);
      await new Promise((done) => setTimeout(done, 2000));
      expect(stored('Grains to try')).toEqual(listed);
      await expect(page.locator('.discard-changes')).toHaveCount(0);
      await page.getByLabel('Clear search').click();
    }
    check('a note opened from a search is not stored anew, and keeps its date');

    // A link that says only the address of its note is shown by the note's
    // title, as Evernote shows it. The note goes on saying the address: it
    // is not stored anew for being shown, and written in, it is stored
    // with the link as it was.
    const linking = stored('Says only an address');
    expect(linking.html).toContain('href="bever://note/');
    expect(linking.html).toContain(`>${linkedAddress}</a>`);
    await page.getByLabel('Search notes').fill('intitle:"Says only an address"');
    await page.getByRole('heading', { name: 'Says only an address', exact: true }).click();
    const noteLink = page.locator('.note-prose a');
    await expect(noteLink).toHaveText('Linked to by an address');
    await expect(page.locator('.note-prose')).not.toContainText('evernote:');
    await new Promise((done) => setTimeout(done, 1500));
    expect(stored('Says only an address')).toEqual(linking);
    await expect(page.locator('.discard-changes')).toHaveCount(0);
    await page.locator('.note-prose').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Written here.');
    await expect
      .poll(() => stored('Says only an address').revision, { timeout: 15000 })
      .toBe(linking.revision + 1);
    const linkingWritten = stored('Says only an address');
    expect(linkingWritten.html).toContain('Written here.');
    expect(linkingWritten.html).toContain(`>${linkedAddress}</a>`);
    expect(linkingWritten.html).not.toContain('data-note');
    expect(linkingWritten.html).not.toContain('Linked to by an address');
    await expect(noteLink).toHaveText('Linked to by an address');
    // Followed with Ctrl, and gone back from by the button a mouse has for
    // it: one place back, and no further.
    await noteLink.click({ modifiers: ['Control'] });
    await expect(page.getByLabel('Note title')).toHaveValue('Linked to by an address');
    await mouseButton('back');
    await expect(page.getByLabel('Note title')).toHaveValue('Says only an address');
    await new Promise((done) => setTimeout(done, 600));
    await expect(page.getByLabel('Note title')).toHaveValue('Says only an address');
    await expect(page.getByLabel('Search notes')).toHaveValue('intitle:"Says only an address"');
    await mouseButton('forward');
    await expect(page.getByLabel('Note title')).toHaveValue('Linked to by an address');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByLabel('Note title')).toHaveValue('Says only an address');
    await page.getByLabel('Clear search').click();
    check(
      'a link that says only an address is shown by its note’s title and stored as it was; a mouse’s button goes back one place',
    );

    // An imported image attachment is served by the bever: protocol.
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.locator('.filter-panel select').first().selectOption('images');
    await page.getByLabel('Close filters').click();
    if ((await total()) > 0) {
      await page.locator('.note-card .note-open').first().click();
      const image = page.locator('.note-prose .attachment-image img').first();
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((element) => element.complete && element.naturalWidth > 0), {
          timeout: 20000,
        })
        .toBe(true);
      check('an imported image is displayed from the attachment store');
      await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
      check('opening an imported note does not modify it');
    }
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();

    // An imported PDF is read from the attachment store a part at a time,
    // shown as its pages one under another, and drawn again when made larger.
    await page.locator('.filter-panel select').first().selectOption('pdf');
    await page.getByLabel('Close filters').click();
    if ((await total()) > 0) {
      await page.locator('.note-card .note-open').first().click();
      await page.getByRole('button', { name: 'Preview PDF', exact: true }).first().click();
      const firstPage = page.locator('.pdf-sheet[data-page="1"]');
      await expect(firstPage.locator('canvas.pdf-whole')).toBeVisible({ timeout: 60000 });
      await expect(page.getByLabel('Loading PDF')).toHaveCount(0);
      const sheets = await page.locator('.pdf-sheet').count();
      await expect(page.locator('.pdf-controls')).toContainText(`/ ${sheets}`);
      const drawnAt = () => firstPage.evaluate((element) => Number(element.dataset.drawn));
      const fitted = await drawnAt();
      const box = await firstPage.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
      await page.keyboard.down('Control');
      for (let turn = 0; turn < 3; turn += 1) {
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(30);
      }
      await page.keyboard.up('Control');
      expect((await firstPage.boundingBox()).width / box.width).toBeGreaterThan(2);
      // Drawn again for its new size: the whole page finer than before, or,
      // where that would be more than a drawing may have, the part in view.
      await expect
        .poll(
          async () =>
            (await drawnAt()) > fitted * 1.3 || (await firstPage.locator('canvas.pdf-part').count()) > 0,
          { timeout: 30000 },
        )
        .toBe(true);
      await page.getByLabel('Close PDF preview').click();
      await expect(page.locator('.pdf-backdrop')).toHaveCount(0);
      check(
        `an imported PDF of ${sheets} ${sheets === 1 ? 'page' : 'pages'} is shown and drawn again when made larger`,
      );
      await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
    }
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await page.getByLabel('Close filters').click();
  }

  // A new note, saved through the Rust core.
  const before = await total();
  // The window is in front, so that the key goes to it: with a library that
  // has nothing to click on, nothing has yet brought it there.
  await page.bringToFront();
  // A key sent in the first moments, before the window has the keyboard and
  // has drawn, reaches nothing: about one start in ten.
  await page.waitForFunction(() => document.hasFocus());
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))));
  await page.keyboard.press('Control+n');
  await page.getByLabel('Note title').fill('Native smoke note');
  await page.locator('.note-prose').click();
  await page.locator('.note-prose').pressSequentially('Zebrafinch observations stay on this device.');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  await expect.poll(total).toBe(before + 1);
  check('a note is created and saved');

  // The filter offers the tags of the notes listed, counted by the library
  // over the whole listing, and a tag chosen there narrows the list.
  await page.getByLabel('Add a tag').fill('filter-check-tag');
  await page.getByLabel('Add a tag').press('Enter');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByLabel('Find a tag').fill('filter-check');
  const checkTag = page.locator('.filter-tags-list .checkbox-label').filter({ hasText: 'filter-check-tag' });
  await expect(checkTag.locator('small')).toHaveText('1', { timeout: 15000 });
  await checkTag.locator('input').check();
  await expect.poll(total).toBe(1);
  await expect(page.locator('.filter-tags-list .checkbox-label')).toHaveCount(1);
  // Any of the chosen tags instead of all: with one tag the same note, and
  // the tags offered are those of every note here.
  await page.getByRole('radio', { name: 'Any of them', exact: true }).check();
  await expect.poll(total).toBe(1);
  await expect(checkTag.locator('input')).toBeChecked();
  await expect(page.getByLabel('Find a tag')).toHaveAttribute('placeholder', 'Find a tag of the notes here…');
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'All of them', exact: true })).toBeChecked();
  await expect.poll(total).toBe(before + 1);
  await page.getByLabel('Close filters').click();
  check('the filter offers the tags of the notes listed, and a tag narrows the list');

  // Pasted bytes travel as a raw IPC body and come back over bever:.
  const blobsBefore = blobFiles();
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const pixelSize = Buffer.from(pixel, 'base64').length;
  await page.locator('.note-prose').evaluate((element, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'smoke-pixel.png', { type: 'image/png' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  }, pixel);
  const pasted = page.locator('.note-prose .attachment-image img');
  await expect(pasted).toHaveCount(1, { timeout: 15000 });
  await expect
    .poll(() => pasted.evaluate((element) => element.complete && element.naturalWidth === 1), {
      timeout: 15000,
    })
    .toBe(true);
  expect(blobFiles()).toBe(blobsBefore + 1);
  check('a pasted image is stored as an attachment and displayed');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });

  // The attachment protocol honours byte ranges and refuses anything else.
  const source = await pasted.getAttribute('src');
  const range = await page.evaluate(async (url) => {
    const part = await fetch(url, { headers: { Range: 'bytes=0-7' } });
    const whole = await fetch(url);
    const unknown = await fetch(url.replace(/[^/]+$/, 'not-an-attachment'));
    return {
      status: part.status,
      contentRange: part.headers.get('content-range'),
      signature: [...new Uint8Array(await part.arrayBuffer())],
      wholeStatus: whole.status,
      wholeLength: (await whole.arrayBuffer()).byteLength,
      type: whole.headers.get('content-type'),
      unknownStatus: unknown.status,
    };
  }, source);
  expect(range.status).toBe(206);
  expect(range.contentRange).toBe(`bytes 0-7/${pixelSize}`);
  expect(range.signature).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(range.wholeStatus).toBe(200);
  expect(range.wholeLength).toBe(pixelSize);
  expect(range.type).toBe('image/png');
  expect(range.unknownStatus).toBe(404);
  check('the attachment protocol serves byte ranges and only known attachments');

  // A file that can be read is read where it is: a text written in Markdown
  // is fetched from the attachment store and shown as it reads, with what
  // it would run left out. A drawing stored as a file of no particular kind
  // is served as the picture it is, and shown.
  await page.locator('.note-prose').evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(
        ['# Smoke heading\n\nRead **where it is**.\n\n<script>document.title = "ran"</script>\n'],
        'smoke-notes.md',
        { type: 'text/markdown' },
      ),
    );
    transfer.items.add(
      new File(
        [
          '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"><rect width="24" height="12"/></svg>',
        ],
        'smoke-drawing.svg',
        { type: 'application/octet-stream' },
      ),
    );
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  });
  const readable = page.locator('.attachment-preview-button');
  await expect(readable).toHaveText(['Preview'], { timeout: 15000 });
  await expect(pasted).toHaveCount(2, { timeout: 15000 });
  await expect
    .poll(() => pasted.nth(1).evaluate((element) => element.complete && element.naturalWidth), {
      timeout: 15000,
    })
    .toBe(24);
  const drawingType = await page.evaluate(
    async (url) => (await fetch(url)).headers.get('content-type'),
    await pasted.nth(1).getAttribute('src'),
  );
  expect(drawingType).toBe('image/svg+xml');
  await readable.click();
  const reading = page.getByRole('dialog', { name: 'Preview smoke-notes.md' });
  await expect(reading.locator('.preview-scroll[aria-busy="false"]')).toBeVisible({ timeout: 15000 });
  const inPreview = (selector) =>
    page.evaluate(
      (wanted) =>
        [...(document.querySelector('.preview-page')?.shadowRoot?.querySelectorAll(wanted) ?? [])].map(
          (found) => found.textContent,
        ),
      selector,
    );
  expect(await inPreview('h1')).toEqual(['Smoke heading']);
  expect(await inPreview('strong')).toEqual(['where it is']);
  expect(await inPreview('script')).toEqual([]);
  expect(await page.title()).not.toBe('ran');
  await reading.getByRole('button', { name: 'Close preview' }).click();
  await expect(reading).toHaveCount(0);
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  check('a Markdown attachment is read in a preview, and a drawing stored as an unknown file is shown');

  // A small picture of an attachment, for the list of notes, and none of
  // anything that is not an attachment.
  const small = await page.evaluate(async (url) => {
    const made = await fetch(url.replace(/(shown\/)?([^/]+)$/, 'thumb/$2'));
    const unknown = await fetch(url.replace(/(shown\/)?[^/]+$/, 'thumb/not-an-attachment'));
    return {
      status: made.status,
      type: made.headers.get('content-type'),
      signature: [...new Uint8Array(await made.arrayBuffer()).slice(0, 2)],
      unknownStatus: unknown.status,
    };
  }, source);
  expect(small.status).toBe(200);
  expect(small.type).toBe('image/jpeg');
  expect(small.signature).toEqual([0xff, 0xd8]);
  expect(small.unknownStatus).toBe(404);
  // A picture this small does not stand for its note until it is chosen to.
  const ownCard = page.locator('.note-card.selected');
  await expect(ownCard.locator('.note-thumbnail')).toHaveCount(0);
  await pasted.first().click({ button: 'right' });
  await page
    .getByRole('menu', { name: /^Actions for/ })
    .getByRole('menuitem', { name: 'Use as note thumbnail' })
    .click();
  await expect
    .poll(
      () =>
        ownCard
          .locator('.note-thumbnail')
          .evaluate((image) => image.complete && image.naturalWidth === 1)
          .catch(() => false),
      { timeout: 15000 },
    )
    .toBe(true);
  check('a thumbnail is made of an attachment, and a picture chosen for a note is shown in the list');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });

  // Typing right before opening another note is kept.
  await page.getByLabel('Note title').fill('Native smoke note, renamed in a hurry');
  await page.keyboard.press('Control+n');
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Native smoke note, renamed in a hurry' })).toBeVisible();
  check('an edit made just before leaving a note is saved');

  // Changes made by mistake are taken back, although they were saved.
  await page.getByRole('heading', { name: 'Native smoke note, renamed in a hurry' }).click();
  await expect(page.getByLabel('Note title')).toHaveValue('Native smoke note, renamed in a hurry');
  const asItWas = await page.locator('.note-prose').innerText();
  await page.getByLabel('Note title').fill('Spoilt by mistake');
  await expect(page.getByRole('heading', { name: 'Spoilt by mistake' })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await page
    .getByRole('dialog', { name: 'Discard the changes?' })
    .getByRole('button', { name: 'Discard changes' })
    .click();
  await expect(page.getByLabel('Note title')).toHaveValue('Native smoke note, renamed in a hurry');
  await expect(page.getByRole('heading', { name: 'Native smoke note, renamed in a hurry' })).toBeVisible();
  expect(await page.locator('.note-prose').innerText()).toBe(asItWas);
  // What was discarded is kept, with the note as it was before.
  await page.getByRole('button', { name: 'Note information' }).click();
  await expect(page.getByRole('region', { name: 'Earlier versions' }).locator('li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Close note information' }).click();
  // Locked, the note takes nothing that is typed.
  await page.getByRole('button', { name: 'Lock this note' }).click();
  await page.locator('.note-prose').click();
  await page.keyboard.type('typed by mistake');
  expect(await page.locator('.note-prose').innerText()).toBe(asItWas);
  await page.getByRole('button', { name: 'Unlock this note' }).click();
  check('changes made by mistake are discarded and kept, and a locked note takes none');

  // Back and forward among the places one has been.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await page.getByRole('button', { name: 'Forward', exact: true }).click();
  await expect(page.getByLabel('Note title')).toHaveValue('Native smoke note, renamed in a hurry');
  // And by the buttons of a mouse: a place for a press, not two.
  await mouseButton('back');
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await new Promise((done) => setTimeout(done, 600));
  await expect(page.getByRole('button', { name: 'Forward', exact: true })).toBeEnabled();
  await mouseButton('forward');
  await expect(page.getByLabel('Note title')).toHaveValue('Native smoke note, renamed in a hurry');
  await new Promise((done) => setTimeout(done, 600));
  await expect(page.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled();
  check('back and forward return to the notes that were open, by the buttons and by a mouse');
  // What follows is written in the new, empty note.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Note title')).toHaveValue('');

  // Full-text search with prefix matching and a marked match.
  await page.getByLabel('Search notes').fill('zebraf observ');
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(page.locator('.note-card mark').first()).toHaveText(/zebrafinch/i);
  await page.getByLabel('Clear search').click();
  check('search finds word beginnings and marks the match');

  // A misspelt word finds what the right spelling would, and says so.
  await page.getByLabel('Search notes').fill('zebrafnich');
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(page.locator('.search-corrected')).toContainText('Showing notes for zebrafinch');
  await expect(page.locator('.note-card mark').first()).toHaveText(/zebrafinch/i);
  await page.getByLabel('Search notes').fill('zebrafinch');
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(page.locator('.search-corrected')).toHaveCount(0);
  await page.getByLabel('Clear search').click();
  check('a misspelt search is answered by the nearest spelling, and says so');

  // A web clipping keeps its own layout. It is drawn in a frame, which the
  // application's content security policy has to permit; only the real
  // application applies that policy, so it is checked here.
  const clipping =
    '<div style="--en-clipped-content:article; --en-clipped-source-url:https://example.invalid/story;">' +
    '<ul style="display:flex;list-style:none;margin:0px;padding:0px;"><li style="padding:6px 12px;">One</li><li style="padding:6px 12px;">Two</li></ul>' +
    '<h1 style="font-family:Georgia, serif;color:rgb(24, 49, 83);">Clipped heading</h1>' +
    `<img src="data:image/png;base64,${pixel}" width="12" height="12">` +
    '<img src="https://example.invalid/figure.png" width="40" height="40">' +
    '<p style="font-size:18px;">Clipped paragraph.</p></div>';
  await page.getByLabel('Note title').fill('Clipped page');
  await page.locator('.note-prose').click();
  await page.locator('.note-prose').evaluate((element, markup) => {
    const transfer = new DataTransfer();
    transfer.setData('text/html', markup);
    transfer.setData('text/plain', 'Clipped heading');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  }, clipping);
  const clipFrame = page.frameLocator('iframe.web-clip-frame');
  const clipIsShown = async () => {
    await expect(page.locator('.web-clip')).toHaveCount(1);
    await expect(clipFrame.getByRole('heading', { name: 'Clipped heading' })).toBeVisible();
    expect(await clipFrame.locator('ul').evaluate((list) => getComputedStyle(list).display)).toBe('flex');
    expect(await clipFrame.locator('h1').evaluate((heading) => getComputedStyle(heading).color)).toBe(
      'rgb(24, 49, 83)',
    );
    await expect
      .poll(() =>
        clipFrame
          .locator('img')
          .first()
          .evaluate((image) => image.naturalWidth),
      )
      .toBe(1);
    await expect(clipFrame.locator('img')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Load 1 web image/ })).toBeVisible();
  };
  await clipIsShown();
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  // Stored by the Rust core and read back: the clipping is still a clipping.
  await page.getByRole('heading', { name: 'Native smoke note, renamed in a hurry' }).click();
  await expect(page.locator('.web-clip')).toHaveCount(0);
  await page.getByRole('heading', { name: 'Clipped page' }).click();
  await clipIsShown();
  expect(webRequests).toEqual([]);
  check('a web clipping is stored, shown with its own layout, and requests nothing from the web');

  // Notebook management.
  await page.getByTitle('New notebook').click();
  await page.getByRole('dialog', { name: 'New notebook' }).getByLabel('Notebook name').fill('Smoke');
  await page.getByRole('dialog', { name: 'New notebook' }).getByRole('button', { name: 'Create' }).click();
  await page.locator('.notebook-row', { hasText: 'Smoke' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  await page.getByRole('dialog', { name: 'Rename notebook' }).getByLabel('Notebook name').fill('Smoke test');
  await page.getByRole('dialog', { name: 'Rename notebook' }).getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('.notebook-row', { hasText: 'Smoke test' })).toBeVisible();
  await page.locator('.notebook-row', { hasText: 'Smoke test' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page
    .getByRole('dialog', { name: /Delete “Smoke test”/ })
    .getByRole('button', { name: 'Delete notebook' })
    .click();
  await expect(page.locator('.notebook-row', { hasText: 'Smoke test' })).toHaveCount(0);
  check('a notebook is created, renamed, and deleted');

  // Deleting for good frees the attachment file.
  await page.getByLabel('Select Native smoke note, renamed in a hurry', { exact: true }).check();
  await page.locator('.bulk-toolbar').getByRole('button', { name: 'Trash', exact: true }).click();
  await page.locator('.sidebar-footer').getByRole('button', { name: /Trash/ }).click();
  await page.getByRole('button', { name: 'Empty Trash' }).click();
  await page
    .getByRole('dialog', { name: 'Empty Trash?' })
    .getByRole('button', { name: 'Empty Trash' })
    .click();
  await expect(page.locator('.empty-list')).toContainText('Trash is empty');
  await expect.poll(blobFiles).toBe(blobsBefore);
  check('emptying the trash removes the attachment file from disk');

  // Settings show the version, and sync is offered only when connected.
  await page.getByRole('button', { name: 'Settings & sync' }).click();
  await expect(page.locator('.settings-version')).toContainText(/Bever \d+\.\d+\.\d+/);
  await expect(page.getByRole('button', { name: 'Sync now', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Close settings' }).click();
  check('settings show the version and the sync action');

  // Importing from the Evernote application: here, from a folder made for
  // this test in the form Evernote keeps its data.
  await page.getByRole('button', { name: 'Import notes' }).click();
  await page
    .getByRole('dialog', { name: 'Import notes', exact: true })
    .getByRole('button', { name: /Evernote on this computer/ })
    .click();
  const fromEvernote = page.getByRole('dialog', { name: 'Import from Evernote on this computer' });
  await expect(fromEvernote.getByRole('checkbox', { name: 'Smoke stack', exact: true })).toBeChecked();
  await expect(fromEvernote.getByRole('checkbox', { name: /^Smoke travel/ })).toBeChecked();
  await fromEvernote.getByRole('button', { name: 'Import 1 notebook' }).click();
  const finished = page.getByRole('dialog', { name: 'Import finished' });
  await expect(finished).toContainText('1 note and 1 attachment imported from 1 notebook', {
    timeout: 30000,
  });
  // What came as something else, and what was left in Evernote, is said.
  await expect(finished).toContainText('1 task in 1 note brought as checklists');
  await expect(finished).toContainText('1 note pinned to notebooks as in Evernote');
  await expect(finished).toContainText('1 thumbnail chosen or removed as in Evernote');
  await expect(finished.locator('.import-left')).toHaveText(
    'Not brought: 1 note in Evernote’s trash; 1 shortcut that leads to something Evernote has no more, or that is not in the library.',
  );
  await finished.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.locator('.sidebar-section').nth(1).locator('.notebook-row', { hasText: 'Smoke travel' }),
  ).toBeVisible();
  await expect(page.locator('.sidebar').getByText('Smoke stack', { exact: true })).toBeVisible();
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await expect(page.getByRole('heading', { name: 'First note', exact: true })).toHaveCount(1);
  await page.getByRole('heading', { name: 'First note', exact: true }).click();
  await expect(page.locator('.note-prose')).toContainText('Hello & goodbye');
  await expect(page.locator('.note-prose')).toContainText('notes.txt');
  // The note's task is an item of a checklist in it, ticked as it was done.
  await expect(page.locator('.note-prose li[data-checked="true"]')).toContainText('Pack the smoke bag');
  await expect(page.getByRole('heading', { name: 'Thrown away', exact: true })).toHaveCount(0);
  check(
    'a notebook is imported from the Evernote application’s files, with its stack, note, attachment, and task',
  );
  // The shortcuts Evernote has came along, in its order.
  const shortcutNames = page.locator('.sidebar-section').first().locator('.tree-row span');
  await expect(shortcutNames).toHaveText(['Smoke travel', 'First note']);
  // The notebook's name answers a search, and such a note comes after one
  // whose title has the word.
  await page.getByLabel('Search notes').fill('smoke travel');
  await expect(page.getByRole('heading', { name: 'First note', exact: true })).toHaveCount(1);
  await page.getByLabel('Clear search').click();
  check('shortcuts come from Evernote, and a notebook’s name answers a search');
  // Once more: nothing is imported twice.
  await page.getByRole('button', { name: 'Import notes' }).click();
  await page
    .getByRole('dialog', { name: 'Import notes', exact: true })
    .getByRole('button', { name: /Evernote on this computer/ })
    .click();
  await fromEvernote.getByRole('button', { name: 'Import 1 notebook' }).click();
  await expect(finished).toContainText('1 note already present', { timeout: 30000 });
  await finished.getByRole('button', { name: 'Done' }).click();
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await expect(page.getByRole('heading', { name: 'First note', exact: true })).toHaveCount(1);
  check('importing from Evernote again adds nothing');

  // An imported note is stored as Evernote wrote it. Placing and moving the
  // cursor in it, a letter typed and taken away again, and a space at the
  // end of a line leave it so: to the letter, to its date, to its revision.
  const asImported = stored('First note');
  expect(asImported.html).toContain('<div>Hello &amp; goodbye</div>');
  await page.getByRole('heading', { name: 'First note', exact: true }).click();
  await expect(page.locator('.note-prose')).toContainText('Hello & goodbye');
  await page.locator('.note-prose p').first().click();
  for (const key of ['End', 'Home', 'ArrowRight', 'Shift+ArrowRight', 'ArrowDown', 'Control+End']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End');
  await page.keyboard.type('x');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' ');
  await new Promise((done) => setTimeout(done, 2000));
  expect(stored('First note')).toEqual(asImported);
  check(
    'placing and moving the cursor, and a letter typed and taken away, leave an imported note as it was stored',
  );
  // A letter that stays is a change, and is stored.
  await page.keyboard.type('!');
  await expect.poll(() => stored('First note').revision, { timeout: 10000 }).toBe(asImported.revision + 1);
  const written = stored('First note');
  expect(written.html).toContain('Hello &amp; goodbye !');
  expect(written.updated).toBeGreaterThan(asImported.updated);
  check('and what is written in it is stored');

  // The note came pinned to its notebook and without a thumbnail, as it is
  // in Evernote. Taking it down here is not an edit: its date stays.
  const marks = JSON.parse(asImported.attributes)['application-data'];
  expect(marks['bever.thumbnail']).toBe('none');
  expect(marks['bever.pinned']).toMatch(/^[0-9a-f-]{36} \d+$/);
  await expect(page.locator('.note-card', { hasText: 'First note' }).locator('.pinned-mark')).toBeVisible();
  await page.getByRole('button', { name: 'Unpin from notebook' }).click();
  await expect(page.locator('.note-card.pinned')).toHaveCount(0);
  const takenDown = stored('First note');
  expect(JSON.parse(takenDown.attributes)['application-data']['bever.pinned']).toBeUndefined();
  expect(takenDown.updated).toBe(written.updated);
  expect(takenDown.html).toBe(written.html);
  await page.getByRole('button', { name: 'Pin to notebook' }).click();
  await expect(page.locator('.note-card.pinned')).toHaveCount(1);
  expect(stored('First note').updated).toBe(written.updated);
  check('a note pinned in Evernote comes pinned; pinning and taking down here do not move its date');

  // A note of which Evernote does not have everything: its picture was
  // never fetched. Its text is the first note's, with a picture where that
  // has a text file, which is the same number of letters in the document.
  {
    const site = 'https%3A%2F%2Fwww.evernote.com';
    const first = '11111111-2222-3333-4444-555555555555';
    const second = '22222222-3333-4444-5555-666666666666';
    const bodies = join(evernote, 'conduit-fs', site, 'someone', 'rte', 'Note', 'internal_rteDoc');
    const body = readFileSync(join(bodies, '111', '555', `${first}.dat`));
    const at = body.indexOf('text/plain');
    if (at < 0) throw new Error('The first note is not in the form this test expects.');
    body.write('image/jpeg', at, 'latin1');
    mkdirSync(join(bodies, '222', '666'), { recursive: true });
    writeFileSync(join(bodies, '222', '666', `${second}.dat`), body);
    const database = new DatabaseSync(join(evernote, 'conduit-storage', site, 'UDB-User42+RemoteGraph.sql'));
    database.exec(`
      INSERT INTO Nodes_Note VALUES ('${second}', 'Second note', 0, 1700000200000, 1700000300000, NULL, 'nb-1', 'Ada', NULL, NULL, NULL, NULL);
      INSERT INTO Attachment VALUES ('att-2', NULL, 'image/jpeg', 400, 300, 1, '72adfd72c0caeec500581c85d0f5ce67', 16, '[]', NULL, 's1', '${second}');
    `);
    database.close();
  }
  await page.getByRole('button', { name: 'Import notes' }).click();
  await page
    .getByRole('dialog', { name: 'Import notes', exact: true })
    .getByRole('button', { name: /Evernote on this computer/ })
    .click();
  // It is named before anything is imported, with what is missing of it.
  await expect(fromEvernote).toContainText('1 note cannot be imported whole');
  await expect(
    fromEvernote.getByRole('list', { name: 'Notes Evernote does not have whole' }).getByRole('listitem'),
  ).toHaveText([/^Second note in Smoke travel.*1 of 1 attachment missing$/]);
  await expect(fromEvernote.getByRole('button', { name: 'Import 1 notebook' })).toBeInViewport({ ratio: 1 });
  // Left as it is, the import leaves the note out and says which it was.
  await fromEvernote.getByRole('button', { name: 'Import 1 notebook' }).click();
  await expect(finished).toContainText(
    '1 note was not imported because Evernote does not have all of it on this computer: “Second note” in “Smoke travel”',
    { timeout: 30000 },
  );
  await finished.getByRole('button', { name: 'Done' }).click();
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Second note', exact: true })).toHaveCount(0);
  check('a note Evernote does not have whole is named, and left out');
  // Asked to, the import takes it without the picture, and the note says
  // where the picture is missing.
  await page.getByRole('button', { name: 'Import notes' }).click();
  await page
    .getByRole('dialog', { name: 'Import notes', exact: true })
    .getByRole('button', { name: /Evernote on this computer/ })
    .click();
  await fromEvernote.getByRole('checkbox', { name: /^Import this note now, without/ }).check();
  await fromEvernote.getByRole('button', { name: 'Import 1 notebook' }).click();
  await expect(finished).toContainText('1 note and 0 attachments imported from 1 notebook', {
    timeout: 30000,
  });
  await expect(finished).toContainText('1 note imported without attachments Evernote does not have');
  await expect(finished).toContainText('“Second note” in “Smoke travel” (1 of 1)');
  await finished.getByRole('button', { name: 'Done' }).click();
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await page.getByRole('heading', { name: 'Second note', exact: true }).click();
  await expect(page.locator('.note-prose')).toContainText('Hello & goodbye');
  await expect(page.locator('.note-prose .attachment-file')).toContainText('Picture missing', {
    timeout: 15000,
  });
  check('asked to, it is imported without the picture, which the note shows as missing');

  // Text that Evernote encrypted is opened by what the web view itself
  // offers for it, which it offers only to a page it trusts: the
  // application's own window has to be one. A made-up text, encrypted the
  // way Evernote does, is opened here with its passphrase and not with another.
  const opened = await page.evaluate(async () => {
    const payload =
      'RU5DMB8wQVJjdIWWp7jJ2uv8DR4+T2BxgpOktcbX6PkKGyw9XW5/kKGyw9Tl9gcYKTpLXFKjWdDDRP5fkMBYTxxBbbQd0Te3DXKphY9T7UCU/GM18VxzZqh6nanVAgb3dFjDy3AcIvGOBWmu2cfJDsV6Q8sqFrVIHXz68Mwqu+UL74VUir8Jc5fw8ICI4ZVygkPkfErqWHGLE9LqMfaF6MpKaYbMrwsJesnoxSRCcx7DNeD5';
    if (!globalThis.crypto?.subtle) return 'the web view offers no cryptography here';
    const bytes = Uint8Array.from(atob(payload), (letter) => letter.charCodeAt(0));
    const body = bytes.length - 32;
    const attempt = async (passphrase) => {
      const typed = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(passphrase),
        'PBKDF2',
        false,
        ['deriveBits'],
      );
      const derived = (salt) =>
        crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 50000 }, typed, 128);
      const checkKey = await crypto.subtle.importKey(
        'raw',
        await derived(bytes.subarray(20, 36)),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      if (!(await crypto.subtle.verify('HMAC', checkKey, bytes.subarray(body), bytes.subarray(0, body))))
        return null;
      const key = await crypto.subtle.importKey(
        'raw',
        await derived(bytes.subarray(4, 20)),
        'AES-CBC',
        false,
        ['decrypt'],
      );
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: 'AES-CBC', iv: bytes.subarray(36, 52) },
          key,
          bytes.subarray(52, body),
        ),
      );
    };
    return [
      (await attempt('not it')) === null,
      (await attempt('open sesame'))?.startsWith('<div>The combination is'),
    ].join(' ');
  });
  expect(opened).toBe('true true');
  check('the window can open text that Evernote encrypted, by its passphrase only');

  // A link to another note, made while writing: it has the mark of a note
  // before it; the filter finds the note by it; and the two notes are in
  // the picture of what is joined to what, which the library reads out of
  // the notes and arranges away from the page.
  // By its button, and not by a key: a key goes to the window only while
  // the window has the keyboard, and the note that is open would be renamed.
  await page.locator('.new-note-button').click();
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await page.getByLabel('Note title').fill('Leads on from here');
  await page.locator('.note-prose').click();
  await page.locator('.note-prose').pressSequentially('See ');
  await page.getByRole('button', { name: 'Link to a note', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Link to a note' });
  await linkDialog.getByLabel('Search notes to link').fill('Second note');
  await linkDialog.locator('.link-results button', { hasText: 'Second note' }).first().click();
  const made = page.locator(".note-prose a[href^='bever://note/']");
  await expect(made).toHaveText('Second note');
  expect(
    await made.evaluate((link) => {
      const before = getComputedStyle(link, '::before');
      return before.content !== 'none' && before.maskImage !== 'none';
    }),
  ).toBe(true);
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  check('a link to a note is made while writing, and has the mark of a note');
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByLabel('Contains').selectOption({ label: 'Links to notes' });
  await expect.poll(total).toBe(1);
  await expect(page.getByRole('heading', { name: 'Leads on from here', exact: true })).toBeVisible();
  await page.getByLabel('Contains').selectOption({ label: 'Spreadsheets (Excel)' });
  await expect.poll(total).toBe(0);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByLabel('Close filters').click();
  check('the filter finds notes by the links to notes in them');
  await page.locator('.primary-nav').getByRole('button', { name: 'Linked notes', exact: true }).click();
  const picture = page.locator('.link-graph');
  await expect(picture.locator('h1 span')).toHaveText('2 notes · 1 link', { timeout: 15000 });
  await expect(picture.locator('.graph-status')).toHaveCount(0, { timeout: 30000 });
  await expect(picture.locator('canvas')).toHaveAttribute('data-named', '2');
  await expect(picture.locator('.graph-key li')).toHaveCount(6);
  await picture.getByLabel('Names of the notes').click();
  await expect(picture.locator('canvas')).toHaveAttribute('data-named', '0');
  await picture.getByLabel('Names of the notes').click();
  await expect(picture.locator('canvas')).toHaveAttribute('data-named', '2');
  await picture.getByLabel('Find a linked note').fill('leads on');
  await picture.locator('.graph-found button').first().click();
  await expect(picture.locator('.graph-card h2')).toHaveText('Leads on from here');
  await expect(picture.locator('.graph-card li button')).toHaveText(['Second note']);
  await picture.locator('.graph-card li button').click();
  await expect(picture.locator('.graph-card h2')).toHaveText('Second note');
  await expect(picture.locator('.graph-card-place')).toContainText('Smoke travel');
  await picture.locator('.graph-card-open').click();
  await expect(picture).toHaveCount(0);
  await expect(page.getByLabel('Note title')).toHaveValue('Second note');
  check('the picture of linked notes shows the two, and leads from one to the other and into it');
  // A link that is taken out is gone from the picture the next time it is asked for.
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await page.getByLabel('Select Leads on from here', { exact: true }).check();
  await page.locator('.bulk-toolbar').getByRole('button', { name: 'Trash', exact: true }).click();
  await page.locator('.primary-nav').getByRole('button', { name: 'Linked notes', exact: true }).click();
  await expect(picture.locator('.graph-stage')).toContainText('No note leads to another yet');
  await picture.getByLabel('Back to notes').click();
  check('a note put in the trash is no longer in the picture');

  // A photo as telephones write them, which the window cannot draw: it is
  // shown as a JPEG made of it, and the file that is kept is the photo.
  const photo = readFileSync(join(root, 'crates/bever-core/tests/fixtures/quadrants.heic'));
  await page.locator('.new-note-button').click();
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await page.getByLabel('Note title').fill('A photo of a telephone');
  await page.locator('.note-prose').click();
  await page.locator('.note-prose').evaluate((element, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'quadrants.heic', { type: 'image/heic' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  }, photo.toString('base64'));
  const shownPhoto = page.locator('.note-prose .attachment-image img');
  await expect(shownPhoto).toHaveCount(1, { timeout: 15000 });
  await expect
    .poll(() => shownPhoto.evaluate((element) => [element.naturalWidth, element.naturalHeight]), {
      timeout: 15000,
    })
    .toEqual([96, 64]);
  const seen = await page.evaluate(
    async (url) => {
      const answer = await fetch(url);
      const picture = await createImageBitmap(await answer.blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext('2d');
      context.drawImage(picture, 0, 0);
      const at = (x, y) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
      return {
        type: answer.headers.get('content-type'),
        corners: [at(20, 14), at(76, 14), at(20, 50), at(76, 50)].map(([red, green, blue]) =>
          [red, green, blue].map((part) => (part > 128 ? 1 : 0)).join(''),
        ),
      };
    },
    await shownPhoto.getAttribute('src'),
  );
  expect(seen).toEqual({ type: 'image/jpeg', corners: ['100', '010', '001', '111'] });
  // Two fingers on a touchpad: they reach the page only when the window lets
  // them (`zoomHotkeysEnabled`), and must make the note larger and nothing else.
  const pinch = (x, y, scaleFactor) =>
    pointer.send('Input.synthesizePinchGesture', { x, y, scaleFactor, gestureSourceType: 'mouse' });
  const prose = await page.locator('.note-prose').boundingBox();
  await pinch(prose.x + 120, prose.y + 40, 2);
  await expect(page.locator('.zoom-chip')).toContainText('200%');
  await page.locator('.zoom-chip').click();
  await expect(page.locator('.zoom-chip')).toHaveCount(0);
  await pinch(100, 400, 2);
  expect(await page.evaluate(() => window.visualViewport.scale)).toBe(1);
  await expect(page.locator('.zoom-chip')).toHaveCount(0);
  check('two fingers on a touchpad make a note larger, and not the window');
  const kept = createHash('sha256').update(photo).digest('hex');
  const photoFile = readdirSync(join(dataDirectory, 'blobs'), { recursive: true, withFileTypes: true }).find(
    (entry) => entry.isFile() && entry.name === kept,
  );
  expect(photoFile, 'the photo is stored under its own hash').toBeTruthy();
  expect(readFileSync(join(photoFile.parentPath, photoFile.name)).equals(photo)).toBe(true);
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  check('a photo in HEIF is shown, and kept as the file it is');

  // Every note is counted once by the timeline, whatever it is counted by,
  // and one press selects them all.
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  const allNotes = Number((await page.locator('.notes-header h1 span').innerText()).replace(/\D/g, ''));
  await page.locator('.primary-nav').getByRole('button', { name: 'Timeline', exact: true }).click();
  const timeline = page.getByRole('main', { name: 'Timeline' });
  for (const [by, bars] of [
    ['By month of the year, all years together', 12],
    ['By day of the week', 7],
    ['Year by year', null],
  ]) {
    await timeline.getByRole('radio', { name: by }).check({ force: true });
    if (bars) await expect(timeline.locator('.timeline-row')).toHaveCount(bars);
    await expect
      .poll(async () =>
        (await timeline.locator('.timeline-row b').allInnerTexts()).reduce(
          (sum, text) => sum + Number(text.replace(/\D/g, '')),
          0,
        ),
      )
      .toBe(allNotes);
  }
  await timeline.locator('.timeline-row button:enabled').first().click();
  await expect(timeline).toHaveCount(0);
  await page.getByLabel('Select A photo of a telephone', { exact: true }).check();
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await page.locator('.note-select input').first().check();
  await page.getByLabel('Select all notes listed').click();
  await expect(page.locator('.bulk-toolbar')).toContainText(
    `${allNotes.toLocaleString('en-US')} selected: all`,
  );
  await page.getByLabel('Clear note selection').click();
  check('the timeline counts every note once and lists those of a year, and one press selects all');

  // Removing all data, for a clean uninstall: the library's files go, the
  // application ends, and the next start finds nothing of the old library.
  if (errors.length) throw new Error(`Errors in the application window:\n${errors.join('\n')}`);
  await page.evaluate(() => localStorage.setItem('bever-theme', 'dark'));
  expect(existsSync(join(dataDirectory, 'bever.db'))).toBe(true);
  await page.getByRole('button', { name: 'Settings & sync' }).click();
  await page.getByRole('button', { name: 'Remove all data from this device…' }).click();
  const eraseDialog = page.getByRole('dialog', { name: 'Remove all data from this device?' });
  await eraseDialog.getByLabel('Type ERASE to confirm').fill('ERASE');
  await eraseDialog.getByRole('button', { name: 'Remove everything' }).click();
  for (let attempt = 0; application.exitCode === null; attempt += 1) {
    if (attempt > 60) throw new Error('The application did not end after removing its data.');
    await new Promise((done) => setTimeout(done, 500));
  }
  expect(application.exitCode).toBe(0);
  await browser.close().catch(() => undefined);
  expect(existsSync(dataDirectory)).toBe(false);
  check('removing all data deletes the library and its folder, and ends the application');
  expect(savedLogins()).toBe(savedLoginsBefore);
  check("a test library's removal leaves the installed application's pCloud login alone");

  await new Promise((done) => setTimeout(done, 1500));
  application = start();
  browser = await attach(application);
  const fresh = browser.contexts()[0].pages()[0];
  await fresh.locator('.loading-screen').waitFor({ state: 'detached', timeout: 60000 });
  await expect(fresh.locator('.notes-header h1 span')).toHaveText('0');
  // The application writes its default at once; what was chosen is gone.
  expect(await fresh.evaluate(() => localStorage.getItem('bever-theme'))).toBe('system');
  expect(blobFiles()).toBe(0);
  check('the next start is an empty library with no remembered preferences');

  const userLibraryAfter = existsSync(userLibrary) ? statSync(userLibrary).mtimeMs : null;
  expect(userLibraryAfter).toBe(userLibraryBefore);
  check("the user's own library was not touched");
  console.log(`PASS: ${passed.length} native checks.`);
} finally {
  await browser?.close().catch(() => undefined);
  if (application.exitCode === null) {
    try {
      execFileSync('taskkill', ['/PID', String(application.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
  }
  await new Promise((done) => setTimeout(done, 1500));
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
}
