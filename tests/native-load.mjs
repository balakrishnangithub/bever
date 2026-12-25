// Every action on many notes at once, in the real Windows application.
//
//   npm run tauri -- build --no-bundle
//   cargo build --release -p bever-core --example import_enex
//   node tests/native-load.mjs [notes] [MiB of attachments]
//
// A library is made up for it, 5,000 notes with 1,500 MiB of attachments
// unless told otherwise, all of its notes are selected, and each action is
// done to all of them the way a person does it. For each is said how long it
// took, for how long at most the window drew nothing, and how long at most
// the library kept another question waiting: what makes an application look
// stuck. The library is a temporary one (BEVER_DATA_DIR), and nothing of the
// user's is touched.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const executable = join(root, 'target/release/bever.exe');
const importer = join(root, 'target/release/examples/import_enex.exe');
const NOTES = Number(process.argv[2] ?? 5000);
const MEBIBYTES = Number(process.argv[3] ?? 1500);
const NOTEBOOKS = 10;
const port = 9334;
for (const file of [executable, importer]) {
  if (!existsSync(file)) throw new Error(`Build it first: ${file} does not exist.`);
}

const work = mkdtempSync(join(tmpdir(), 'bever-load-'));
const library = join(work, 'library');
const exported = join(work, 'exported.enex');

const words =
  'river granite lantern orchard meadow copper willow harbor saffron thistle ember cedar violet marble falcon barley'.split(
    ' ',
  );
const prose = (seed, count) =>
  Array.from({ length: count }, (_, index) => words[(seed * 7 + index * index + index) % words.length]).join(
    ' ',
  );

/** Writes one export per notebook and imports it. */
function makeLibrary() {
  const each = NOTES / NOTEBOOKS;
  // Two notes of three have an attachment, of very different sizes.
  const bytes = Math.round((MEBIBYTES * 1024 * 1024) / ((NOTES * 2) / 3));
  for (let notebook = 0; notebook < NOTEBOOKS; notebook += 1) {
    const path = join(work, `Load ${notebook}.enex`);
    const file = openSync(path, 'w');
    writeSync(
      file,
      '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">' +
        '<en-export export-date="20261225T000000Z" application="Evernote" version="10.0">',
    );
    for (let index = 0; index < each; index += 1) {
      const number = notebook * each + index;
      const paragraphs = Array.from(
        { length: 2 + (number % 9) },
        (_, at) => `<div>${prose(number + at, 60)}</div>`,
      );
      const size = number % 3 ? Math.max(64, Math.round(bytes * [0.1, 0.4, 1, 2.5][number % 4])) : 0;
      const data = size ? randomBytes(size).toString('base64') : null;
      writeSync(
        file,
        `<note><title>Load ${number} ${prose(number, 4)}</title><created>20240111T192505Z</created>` +
          `<updated>20240130T141156Z</updated><tag>load-${number % 25}</tag><content><![CDATA[<?xml version="1.0" encoding="UTF-8"?>` +
          `<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note>${paragraphs.join('')}</en-note>]]></content>` +
          (data
            ? `<resource><data encoding="base64">${data}</data><mime>application/octet-stream</mime><resource-attributes><file-name>part-${number}.bin</file-name></resource-attributes></resource>`
            : '') +
          '</note>',
      );
    }
    writeSync(file, '</en-export>');
    closeSync(file);
    execFileSync(importer, [path, library], { stdio: 'ignore' });
    rmSync(path);
  }
}

const seconds = (milliseconds) => `${(milliseconds / 1000).toFixed(1)} s`;
const began = Date.now();
let application;
let browser;
try {
  makeLibrary();
  console.log(
    `${NOTES} notes and about ${MEBIBYTES} MiB of attachments made in ${seconds(Date.now() - began)}.`,
  );
  application = spawn(executable, [], {
    cwd: root,
    env: {
      ...process.env,
      BEVER_DATA_DIR: library,
      BEVER_EVERNOTE_DIR: join(work, 'no-evernote'),
      // Where an export goes, in place of the question where to save it.
      BEVER_EXPORT_FILE: exported,
      WEBVIEW2_USER_DATA_FOLDER: join(work, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    stdio: 'ignore',
  });
  for (let attempt = 0; !browser; attempt += 1) {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined);
    if (attempt > 120) throw new Error('The window did not appear.');
    if (!browser) await new Promise((done) => setTimeout(done, 500));
  }
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(Number(process.env.BEVER_LOAD_WAIT ?? 300_000));
  await page.locator('.app-shell').waitFor();
  const cards = page.locator('.note-card:not(.placeholder)');
  await cards.first().waitFor();

  /** Notes how long the window goes without drawing, and how long another question waits. */
  await page.evaluate(() => {
    const seen = { still: 0, wait: 0, on: false };
    window.loadWatch = seen;
    let last = performance.now();
    const frame = (now) => {
      if (seen.on) seen.still = Math.max(seen.still, now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const ask = async () => {
      if (seen.on) {
        const at = performance.now();
        await window.__TAURI_INTERNALS__.invoke('note_titles', { ids: [] });
        seen.wait = Math.max(seen.wait, performance.now() - at);
      }
      setTimeout(ask, 50);
    };
    void ask();
  });
  const watched = async (name, act) => {
    await page.evaluate(() => Object.assign(window.loadWatch, { still: 0, wait: 0, on: true }));
    const at = Date.now();
    await act();
    const took = Date.now() - at;
    const seen = await page.evaluate(() => Object.assign(window.loadWatch, { on: false }));
    console.log(
      `${name.padEnd(22)} ${seconds(took).padStart(8)}   drew nothing for ${seconds(seen.still).padStart(6)}   kept waiting ${seconds(seen.wait).padStart(6)}`,
    );
    // A window that draws nothing for a second looks stuck.
    expect(seen.still).toBeLessThan(1000);
  };

  const toolbar = page.getByRole('toolbar', { name: 'Selected note actions' });
  const total = async () =>
    Number((await page.locator('.notes-header h1 span').innerText()).replace(/\D/g, ''));
  const selectAll = async () => {
    if (!(await toolbar.isVisible())) await cards.first().locator('.note-select input').check();
    const all = toolbar.getByLabel('Select all notes listed');
    if (!(await all.isChecked())) await all.click();
    await expect(toolbar).toContainText('selected: all');
  };
  const press = (name) => toolbar.getByRole('button', { name, exact: true }).click();
  const said = (text) => page.getByText(text).first().waitFor();
  const count = (of) => of.toLocaleString('en-US').replace(',', ',?');
  const dialog = page.locator('.organization-dialog');

  await watched('Select all', selectAll);
  await watched('Pin', async () => {
    await press('Pin');
    await said(new RegExp(`${count(NOTES)} notes pinned to the top of their notebooks[.]`));
  });
  await selectAll();
  await watched('Unpin', async () => {
    await press('Unpin');
    await said(new RegExp(`${count(NOTES)} notes no longer pinned[.]`));
  });
  for (const [button, action, outcome] of [
    ['Tag', 'Add tags', /Tags added to [\d,]+ notes/],
    ['Untag', 'Remove tags', /Tags removed from [\d,]+ notes/],
  ]) {
    await selectAll();
    await press(button);
    await dialog.getByRole('textbox', { name: 'Tags' }).fill('everything');
    await watched(button, async () => {
      await dialog.getByRole('button', { name: action, exact: true }).click();
      await said(outcome);
    });
  }
  await selectAll();
  await press('Move');
  await dialog.locator('select').selectOption({ label: 'Load 3' });
  await watched('Move', async () => {
    await dialog.getByRole('button', { name: 'Move notes', exact: true }).click();
    await said(/[\d,]+ notes moved/);
  });
  if (process.env.BEVER_LOAD_BEFORE === undefined) {
    // One that is cancelled leaves what was at its place, and nothing else.
    writeFileSync(exported, 'an export made before');
    await selectAll();
    await press('Export');
    const status = page.locator('.export-status');
    await page.waitForFunction(() => document.querySelector('.export-status progress')?.value > 0);
    expect(existsSync(`${exported}.partial`)).toBe(true);
    if (process.env.BEVER_LOAD_PICTURE) await page.screenshot({ path: process.env.BEVER_LOAD_PICTURE });
    // The window is asked to close, and asks back.
    execFileSync('taskkill', ['/PID', String(application.pid)], { stdio: 'ignore' });
    const question = page.getByRole('dialog', { name: 'Stop the export?' });
    await question.getByText('Cancel', { exact: true }).click();
    await expect(question).toHaveCount(0);
    await status.getByRole('button', { name: 'Cancel' }).click();
    await said(/Export cancelled/);
    await expect(status).toHaveCount(0);
    expect(readFileSync(exported, 'utf8')).toBe('an export made before');
    expect(existsSync(`${exported}.partial`)).toBe(false);
    console.log('Export, cancelled      leaves nothing behind');
    await selectAll();
    await watched('Export', async () => {
      await press('Export');
      await said(new RegExp(`${count(NOTES)} notes exported[.]`));
    });
    const text = readFileSync(exported).toString('latin1', statSync(exported).size - 200);
    expect(text.endsWith('</en-export>')).toBe(true);
    console.log(`${''.padEnd(22)} ${(statSync(exported).size / 1024 / 1024).toFixed(0)} MiB written`);
    rmSync(exported);
  }
  await selectAll();
  await press('Copy');
  await dialog.locator('select').selectOption({ label: 'Load 4' });
  await watched('Copy', async () => {
    await dialog.getByRole('button', { name: 'Copy notes', exact: true }).click();
    await said(/[\d,]+ notes copied/);
  });
  await expect.poll(total).toBe(NOTES * 2);
  await selectAll();
  await watched('Trash (twice as many)', async () => {
    await press('Trash');
    await said(new RegExp(`${count(NOTES * 2)} notes moved to Trash[.]`));
  });
  await page
    .locator('.sidebar')
    .getByRole('button', { name: /^Trash/ })
    .first()
    .click();
  await expect.poll(total).toBe(NOTES * 2);
  await selectAll();
  await watched('Restore', async () => {
    await press('Restore');
    await said(new RegExp(`${count(NOTES * 2)} notes restored[.]`));
  });
  await page
    .locator('.primary-nav')
    .getByRole('button', { name: /All notes/ })
    .click();
  await expect.poll(total).toBe(NOTES * 2);
  await selectAll();
  await press('Trash');
  await said(new RegExp(`${count(NOTES * 2)} notes moved to Trash[.]`));
  await page
    .locator('.sidebar')
    .getByRole('button', { name: /^Trash/ })
    .first()
    .click();
  await expect.poll(total).toBe(NOTES * 2);
  await selectAll();
  await press('Delete');
  await watched('Delete permanently', async () => {
    await page.getByRole('button', { name: 'Delete permanently', exact: true }).last().click();
    await said(new RegExp(`${count(NOTES * 2)} notes deleted permanently[.]`));
  });
  await expect.poll(total).toBe(0);
  console.log(`PASS in ${seconds(Date.now() - began)}.`);
} finally {
  await browser?.close().catch(() => undefined);
  if (application && application.exitCode === null) {
    application.kill();
    await new Promise((done) => application.once('exit', done));
  }
  await new Promise((done) => setTimeout(done, 1500));
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
