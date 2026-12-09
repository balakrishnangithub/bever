// Drives synchronization in the real Windows application, against a
// stand-in for pCloud, one for a WebDAV server and one for Google Drive,
// that this test runs on the same computer.
//
//   npm run tauri -- build --no-bundle
//   cargo build --release -p bever-core --example import_enex
//   node tests/native-sync.mjs
//
// The application is started with its own temporary library
// (BEVER_DATA_DIR) and is told where the stand-ins listen
// (BEVER_PCLOUD_STAND_IN, BEVER_WEBDAV_STAND_IN, BEVER_GDRIVE_STAND_IN). It then reads no sign-in,
// saves none, and sends nothing anywhere but to 127.0.0.1; pCloud itself is
// never reached, and neither are the installed application, its library or
// its sign-ins, which is checked at the end.
//
// What is looked at is what a person has to be able to rely on when a run
// takes hours: that it can be stopped at once, that one file that cannot be
// read does not end it, that quitting quits, and that what happened to a run
// can be read afterwards.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const executable = join(root, 'target/release/bever.exe');
const importer = join(root, 'target/release/examples/import_enex.exe');
const port = 9334;
const NOTES = 120;
const ATTACHMENT_BYTES = 200_000;
// The first notes have attachments large enough to be on their way, and not
// yet out of the application's hands, when the run is stopped.
const LARGE = 8;
const LARGE_BYTES = 8_000_000;

for (const needed of [executable, importer]) {
  if (!existsSync(needed)) throw new Error(`Build first: ${needed} does not exist.`);
}

const work = mkdtempSync(join(tmpdir(), 'bever-sync-'));
const dataDirectory = join(work, 'library');
const profile = join(work, 'webview');
const evernote = join(work, 'Evernote');
mkdirSync(evernote);
const userLibrary = join(process.env.APPDATA ?? '', 'io.github.balakrishnangithub.bever', 'bever.db');
const userLibraryBefore = existsSync(userLibrary) ? statSync(userLibrary).mtimeMs : null;
const savedLogins = () =>
  execFileSync('cmdkey', ['/list'], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => /bever/i.test(line)).length;
const savedLoginsBefore = savedLogins();
const pause = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

// --- A library to synchronize: notes with an attachment each ----------------
const number = (index) => String(index).padStart(3, '0');
const attachments = [];
{
  const notes = [];
  for (let index = 1; index <= NOTES; index += 1) {
    const bytes = randomBytes(index <= LARGE ? LARGE_BYTES : ATTACHMENT_BYTES);
    attachments.push(createHash('sha256').update(bytes).digest('hex'));
    const md5 = createHash('md5').update(bytes).digest('hex');
    const enml =
      '<?xml version="1.0" encoding="UTF-8" standalone="no"?>' +
      '<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">' +
      `<en-note><div>Body of note ${index}</div><en-media hash="${md5}" type="application/octet-stream"/></en-note>`;
    notes.push(
      `<note><title>! Sync note ${number(index)}</title><created>20260101T000000Z</created>` +
        `<updated>20260101T000000Z</updated><content><![CDATA[${enml}]]></content>` +
        `<resource><data encoding="base64">${bytes.toString('base64')}</data><mime>application/octet-stream</mime>` +
        `<resource-attributes><file-name>file-${number(index)}.bin</file-name></resource-attributes></resource></note>`,
    );
  }
  const exportFile = join(work, 'Sync notes.enex');
  writeFileSync(
    exportFile,
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">\n' +
      `<en-export export-date="20260101T000000Z" application="Evernote" version="10.0">${notes.join('')}</en-export>`,
  );
  const summary = execFileSync(importer, [exportFile, dataDirectory], { encoding: 'utf8' });
  const match = /Imported (\d+) notes, (\d+) attachments/.exec(summary);
  if (Number(match?.[1]) !== NOTES || Number(match?.[2]) !== NOTES) {
    throw new Error(`The library for the run was not made: ${summary}`);
  }
}
const blobFile = (sha256) => join(dataDirectory, 'blobs', sha256.slice(0, 2), sha256.slice(2, 4), sha256);
// With BEVER_SYNC_ENEX set, the notes of that export are in the library too,
// so that the run is of real notes and attachments of every kind.
let allNotes = NOTES;
if (process.env.BEVER_SYNC_ENEX) {
  const summary = execFileSync(importer, [process.env.BEVER_SYNC_ENEX, dataDirectory], { encoding: 'utf8' });
  allNotes += Number(/Imported (\d+) notes/.exec(summary)?.[1]);
  console.log(`With ${allNotes - NOTES} notes of an export beside the ${NOTES} made for the run.`);
}
/** Attachment files in the library: what a complete run has sent. */
const allAttachments = readdirSync(join(dataDirectory, 'blobs'), {
  recursive: true,
  withFileTypes: true,
}).filter((entry) => entry.isFile() && !entry.name.startsWith('.')).length;

// --- The stand-in for pCloud -------------------------------------------------
// It keeps folders and files in memory and answers the few methods a run
// uses. It can be told to take uploads slowly, or to answer late, so that a
// run lasts long enough to be stopped.
const remote = {
  // What an account has besides: a folder of other things, and, further
  // in, the library of somebody else, written before libraries were named.
  folders: new Set([
    '/',
    '/Photos',
    '/Family',
    '/Family/Other',
    '/Family/Other/items',
    '/Family/Other/blobs',
  ]),
  /** path -> { size, hash, content } ; the content of attachments is not kept. */
  files: new Map([['/Photos/beach.jpg', { size: 4, hash: -1, content: Buffer.from('jpeg') }]]),
  /** Bytes a second at which an upload is taken, or 0 for at once. */
  rate: 0,
  /** Milliseconds every answer is held back. */
  delay: 0,
  uploadsCutShort: 0,
  /** Bytes of uploads taken so far, whole or not. */
  taken: 0,
  /** Whether uploads are refused because the account is full. */
  full: false,
  requests: 0,
  hashes: 0,
  under(folder) {
    const prefix = folder.endsWith('/') ? folder : `${folder}/`;
    return [...this.files.keys()].filter(
      (path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'),
    );
  },
};

/** The files of a multipart form: [{ name, content }]. */
function formFiles(body, contentType) {
  const boundary = Buffer.from(`--${/boundary=(.+)$/.exec(contentType)[1]}`);
  const files = [];
  let at = body.indexOf(boundary);
  while (at >= 0) {
    const headersEnd = body.indexOf('\r\n\r\n', at);
    if (headersEnd < 0) break;
    const headers = body.subarray(at, headersEnd).toString('utf8');
    const next = body.indexOf(boundary, headersEnd);
    if (next < 0) break;
    const name = /filename="([^"]*)"/.exec(headers)?.[1];
    if (name) files.push({ name, content: body.subarray(headersEnd + 4, next - 2) });
    at = next;
  }
  return files;
}

const server = createServer(async (request, response) => {
  remote.requests += 1;
  const url = new URL(request.url, 'http://127.0.0.1');
  const answer = async (value, status = 200) => {
    if (remote.delay) await pause(remote.delay);
    const text = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    response.writeHead(status, { 'Content-Length': text.length });
    response.end(text);
  };
  try {
    const path = url.searchParams.get('path') ?? '';
    if (url.pathname === '/listfolder') {
      if (!remote.folders.has(path))
        return await answer({ result: 2005, error: 'Directory does not exist.' });
      const prefix = path === '/' ? '/' : `${path}/`;
      const contents = [
        ...[...remote.folders]
          .filter(
            (folder) =>
              folder !== path && folder.startsWith(prefix) && !folder.slice(prefix.length).includes('/'),
          )
          .map((folder) => ({ isfolder: true, name: folder.slice(prefix.length) })),
        ...remote.under(path).map((file) => ({
          isfolder: false,
          name: file.slice(prefix.length),
          size: remote.files.get(file).size,
          hash: remote.files.get(file).hash,
        })),
      ];
      return await answer({ result: 0, metadata: { contents } });
    }
    if (url.pathname === '/createfolderifnotexists') {
      remote.folders.add(path);
      return await answer({ result: 0 });
    }
    if (url.pathname === '/uploadfile') {
      const chunks = [];
      let cut = false;
      request.on('aborted', () => {
        cut = true;
      });
      try {
        for await (const chunk of request) {
          chunks.push(chunk);
          remote.taken += chunk.length;
          if (remote.rate) await pause((chunk.length / remote.rate) * 1000);
        }
      } catch {
        cut = true;
      }
      if (cut || !request.complete) {
        // As pCloud with `nopartial`: what did not arrive whole is not kept.
        remote.uploadsCutShort += 1;
        return;
      }
      if (remote.full) return await answer({ result: 2008, error: 'User is over quota.' });
      const stored = formFiles(Buffer.concat(chunks), request.headers['content-type']).map((file) => {
        const target = `${path}/${file.name}`;
        const entry = {
          size: file.content.length,
          hash: (remote.hashes += 1),
          content: path.endsWith('/blobs') ? null : Buffer.from(file.content),
        };
        remote.files.set(target, entry);
        return {
          told: { name: file.name, size: entry.size, hash: entry.hash, fileid: entry.hash },
          // As pCloud: what the content it took adds up to.
          sums: { sha256: createHash('sha256').update(file.content).digest('hex') },
        };
      });
      return await answer({
        result: 0,
        metadata: stored.map((file) => file.told),
        checksums: stored.map((file) => file.sums),
      });
    }
    if (url.pathname === '/getfilelink') {
      if (!remote.files.get(path)?.content) return await answer({ result: 2009, error: 'File not found.' });
      return await answer({ result: 0, hosts: [request.headers.host], path: `/content${path}` });
    }
    if (url.pathname.startsWith('/content/')) {
      const content = remote.files.get(decodeURIComponent(url.pathname.slice('/content'.length)))?.content;
      return content ? await answer(content) : await answer({}, 404);
    }
    return await answer({ result: 2000, error: `The stand-in does not know ${url.pathname}.` });
  } catch (error) {
    response.destroy(error);
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const standIn = `http://127.0.0.1:${server.address().port}`;
const notesThere = () => remote.under('/Bever/items').length;
const attachmentsThere = () => remote.under('/Bever/blobs').length;

// --- The stand-in for a WebDAV server ---------------------------------------
// Its storage is at /dav/. It keeps folders and files in memory, answers the
// four kinds of request a run makes, and can be told to refuse them all.
const dav = {
  folders: new Set(['/', '/Documents']),
  /** path -> { size, tag, content } ; the content of attachments is not kept. */
  files: new Map([['/Documents/letter.txt', { size: 6, tag: 't0', content: Buffer.from('letter') }]]),
  requests: 0,
  tags: 0,
  /** Whether every request is refused, as by an account that was closed. */
  forbidden: false,
  /** What was sent as sign-in, each once. */
  signIns: new Set(),
  under(folder) {
    const prefix = folder.endsWith('/') ? folder : `${folder}/`;
    return [...this.files.keys()].filter(
      (path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'),
    );
  },
};
const davServer = createServer(async (request, response) => {
  dav.requests += 1;
  dav.signIns.add(request.headers.authorization ?? '');
  const reply = (status, body = '', headers = {}) => {
    const text = Buffer.isBuffer(body) ? body : Buffer.from(body);
    response.writeHead(status, { 'Content-Length': text.length, ...headers });
    response.end(text);
  };
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const url = new URL(request.url, 'http://127.0.0.1');
    if (!url.pathname.startsWith('/dav/')) return reply(404);
    if (dav.forbidden) return reply(403);
    const path = decodeURIComponent(url.pathname.slice('/dav'.length)).replace(/\/$/, '') || '/';
    const inside = (other) => {
      const prefix = path === '/' ? '/' : `${path}/`;
      return other !== path && other.startsWith(prefix) && !other.slice(prefix.length).includes('/');
    };
    const href = (other) => `/dav${encodeURI(other).replaceAll('&', '%26')}`;
    if (request.method === 'PROPFIND') {
      if (!dav.folders.has(path)) return reply(404);
      const said = (address, properties) =>
        `<d:response><d:href>${address}</d:href><d:propstat><d:prop>${properties}</d:prop>` +
        '<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
      const folder = '<d:resourcetype><d:collection/></d:resourcetype>';
      return reply(
        207,
        '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">' +
          said(`${href(path).replace(/\/$/, '')}/`, folder) +
          [...dav.folders]
            .filter(inside)
            .map((other) => said(`${href(other)}/`, folder))
            .join('') +
          dav
            .under(path)
            .map((file) =>
              said(
                href(file),
                `<d:resourcetype/><d:getcontentlength>${dav.files.get(file).size}</d:getcontentlength>` +
                  `<d:getetag>&quot;${dav.files.get(file).tag}&quot;</d:getetag>`,
              ),
            )
            .join('') +
          '</d:multistatus>',
      );
    }
    if (request.method === 'MKCOL') {
      if (dav.folders.has(path)) return reply(405);
      dav.folders.add(path);
      return reply(201);
    }
    if (request.method === 'PUT') {
      if (!dav.folders.has(path.slice(0, path.lastIndexOf('/')) || '/')) return reply(409);
      const content = Buffer.concat(chunks);
      const tag = `t${(dav.tags += 1)}`;
      dav.files.set(path, { size: content.length, tag, content: path.includes('/blobs/') ? null : content });
      return reply(201, '', { ETag: `"${tag}"` });
    }
    if (request.method === 'GET') {
      const content = dav.files.get(path)?.content;
      return content ? reply(200, content) : reply(404);
    }
    return reply(405);
  } catch (error) {
    response.destroy(error);
  }
});
await new Promise((done) => davServer.listen(0, '127.0.0.1', done));
const davStandIn = `http://127.0.0.1:${davServer.address().port}/dav/`;

// --- The stand-in for Google Drive ------------------------------------------
// Files and folders are known there by identifiers, and by the folder they
// are in; several may have one name. It answers what a run asks: a token,
// whose Drive it is, a search, a folder to be made, and the three ways a
// file is sent.
const drive = {
  /** id -> { id, name, parent, folder, size, content, made, changed } */
  items: new Map(),
  clock: 0,
  sessions: [],
  requests: 0,
  tokens: 0,
  /** What was sent to have a token, each once. */
  signIns: new Set(),
  add(name, parent, folder, content) {
    this.clock += 1;
    const item = {
      id: `id${this.clock}`,
      name,
      parent,
      folder,
      size: content.length,
      // The content of attachments is not kept.
      content: content.length > 100_000 ? null : content,
      made: this.clock,
      changed: this.clock,
      tag: createHash('md5').update(content).digest('hex'),
    };
    this.items.set(item.id, item);
    return item;
  },
  replace(id, content) {
    const item = this.items.get(id);
    if (!item) return null;
    this.clock += 1;
    Object.assign(item, {
      size: content.length,
      content: content.length > 100_000 ? null : content,
      changed: this.clock,
      tag: createHash('md5').update(content).digest('hex'),
    });
    return item;
  },
  /** The files directly in the folder at a path. */
  under(path) {
    let parent = 'root';
    for (const name of path.split('/').filter(Boolean)) {
      parent = [...this.items.values()].find(
        (item) => item.folder && item.parent === parent && item.name === name,
      )?.id;
      if (!parent) return [];
    }
    return [...this.items.values()].filter((item) => !item.folder && item.parent === parent);
  },
};
const driveFolder = 'application/vnd.google-apps.folder';
const driveServer = createServer(async (request, response) => {
  drive.requests += 1;
  const reply = (status, body = '', headers = {}) => {
    const text = Buffer.isBuffer(body)
      ? body
      : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    response.writeHead(status, { 'Content-Length': text.length, ...headers });
    response.end(text);
  };
  const told = (item) => ({
    id: item.id,
    name: item.name,
    mimeType: item.folder ? driveFolder : 'application/octet-stream',
    size: String(item.size),
    md5Checksum: item.folder ? undefined : item.tag,
    createdTime: new Date(Date.UTC(2026, 0, 1) + item.made * 1000).toISOString(),
    modifiedTime: new Date(Date.UTC(2026, 0, 1) + item.changed * 1000).toISOString(),
  });
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const content = Buffer.concat(chunks);
    const url = new URL(request.url, 'http://127.0.0.1');
    const asked = url.searchParams;
    if (url.pathname === '/token') {
      drive.signIns.add(content.toString('utf8').replace(/client_id=[^&]*&?/, ''));
      drive.tokens += 1;
      return reply(200, { access_token: `token-${drive.tokens}`, expires_in: 3600 });
    }
    if (request.headers.authorization !== `Bearer token-${drive.tokens}`)
      return reply(401, { error: { errors: [{ reason: 'authError' }] } });
    const id = url.pathname.split('/').pop();
    const uploading = url.pathname.startsWith('/upload/');
    if (request.method === 'GET' && url.pathname === '/drive/v3/about')
      return reply(200, { user: { emailAddress: 'someone@example.com' } });
    if (request.method === 'GET' && url.pathname === '/drive/v3/files') {
      const query = asked.get('q') ?? '';
      const parent = /'([^']*)' in parents/.exec(query)?.[1];
      const name = /^name = '((?:[^'\\]|\\.)*)' and /.exec(query)?.[1]?.replace(/\\(.)/g, '$1');
      const folders = query.includes("mimeType = '") ? true : query.includes("mimeType != '") ? false : null;
      const found = [...drive.items.values()].filter(
        (item) =>
          item.parent === parent &&
          (name === undefined || item.name === name) &&
          (folders === null || item.folder === folders),
      );
      if (asked.get('orderBy') === 'createdTime') found.sort((left, right) => left.made - right.made);
      if (asked.get('orderBy') === 'modifiedTime desc')
        found.sort((left, right) => right.changed - left.changed);
      const from = Number(asked.get('pageToken') ?? 0);
      const size = Number(asked.get('pageSize') ?? 100);
      return reply(200, {
        files: found.slice(from, from + size).map(told),
        nextPageToken: from + size < found.length ? String(from + size) : undefined,
      });
    }
    if (request.method === 'POST' && url.pathname === '/drive/v3/files') {
      const said = JSON.parse(content.toString('utf8'));
      return reply(200, told(drive.add(said.name, said.parents[0], true, Buffer.alloc(0))));
    }
    if (uploading && asked.get('uploadType') === 'resumable') {
      drive.sessions.push({
        existing: request.method === 'PATCH' ? id : null,
        said: content.length ? JSON.parse(content.toString('utf8')) : {},
      });
      return reply(200, '', {
        Location: `http://${request.headers.host}/upload/session/${drive.sessions.length - 1}`,
      });
    }
    if (request.method === 'PUT' && url.pathname.startsWith('/upload/session/')) {
      const { existing, said } = drive.sessions[Number(id)];
      const item = existing
        ? drive.replace(existing, content)
        : drive.add(said.name, said.parents[0], false, content);
      return item ? reply(200, told(item)) : reply(404, { error: { errors: [{ reason: 'notFound' }] } });
    }
    if (request.method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      // Two parts: what is said of the file, and the file.
      const boundary = Buffer.from(`--${/boundary=(.+)$/.exec(request.headers['content-type'])[1]}`);
      const first = content.indexOf('\r\n\r\n') + 4;
      const second = content.indexOf(boundary, first);
      const said = JSON.parse(content.subarray(first, second - 2).toString('utf8'));
      const begins = content.indexOf('\r\n\r\n', second) + 4;
      const ends = content.length - (boundary.length + 6);
      return reply(200, told(drive.add(said.name, said.parents[0], false, content.subarray(begins, ends))));
    }
    if (request.method === 'PATCH' && uploading) {
      const item = drive.replace(id, content);
      return item ? reply(200, told(item)) : reply(404, { error: { errors: [{ reason: 'notFound' }] } });
    }
    if (request.method === 'GET' && asked.get('alt') === 'media') {
      const item = drive.items.get(id);
      return item?.content
        ? reply(200, item.content)
        : reply(404, { error: { errors: [{ reason: 'notFound' }] } });
    }
    return reply(404, { error: { errors: [{ reason: 'notFound' }] } });
  } catch (error) {
    response.destroy(error);
  }
});
await new Promise((done) => driveServer.listen(0, '127.0.0.1', done));
const driveStandIn = `http://127.0.0.1:${driveServer.address().port}`;

// --- The application ---------------------------------------------------------
const start = () =>
  spawn(executable, [], {
    cwd: root,
    env: {
      ...process.env,
      BEVER_DATA_DIR: dataDirectory,
      BEVER_PCLOUD_STAND_IN: standIn,
      BEVER_WEBDAV_STAND_IN: davStandIn,
      BEVER_GDRIVE_STAND_IN: driveStandIn,
      BEVER_EVERNOTE_DIR: evernote,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    stdio: 'ignore',
  });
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
    await pause(500);
  }
};
/** Waits for the application to end by itself; returns how long that took. */
const ended = async (process, within) => {
  const began = Date.now();
  while (process.exitCode === null) {
    if (Date.now() - began > within) throw new Error(`The application was still running after ${within} ms.`);
    await pause(50);
  }
  return Date.now() - began;
};
/** Opens Settings and returns what the test works with there. */
const openSettings = async (page) => {
  await page.locator('.loading-screen').waitFor({ state: 'detached', timeout: 60000 });
  await page.getByRole('button', { name: 'Settings & sync' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  return {
    settings,
    syncNow: settings.getByRole('button', { name: 'Sync now', exact: true }),
    stop: settings.getByRole('button', { name: 'Stop', exact: true }),
    runs: settings.locator('.sync-runs li'),
  };
};
/** The state of synchronization, from the application itself. */
const status = (page) => page.evaluate(() => window.__TAURI_INTERNALS__.invoke('sync_status'));
/** Starts a run, waits for it to end, and returns its report. */
const finishRun = async (page, syncNow, timeout = 300000) => {
  const before = (await status(page)).runId;
  await syncNow.click();
  await expect
    .poll(
      async () => {
        const now = await status(page);
        return now.runId > before && !now.running;
      },
      { timeout },
    )
    .toBe(true);
  const { lastReport, error } = await status(page);
  if (!lastReport) throw new Error(`The run did not complete: ${error}`);
  return lastReport;
};
// With a real export in the library, text is recognised in its pictures
// while the test runs, and a note that gained such text is sent again. The
// number of notes a run sends is then at least what the test expects.
const real = Boolean(process.env.BEVER_SYNC_ENEX);
const expectSent = (report, notes) =>
  real ? expect(report.pushed).toBeGreaterThanOrEqual(notes) : expect(report.pushed).toBe(notes);
/** Makes a note with a title, and waits until it is in the library. */
const newNote = async (page, title) => {
  await page.keyboard.press('Control+n');
  // The new note is open when its title is there to be typed in, and empty.
  // Typing before that would go to the note that was open until then.
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await page.getByLabel('Note title').fill(title);
  // The list shows a title once it is saved.
  await expect(page.locator('.note-list').getByRole('heading', { name: title, exact: true })).toBeVisible({
    timeout: 10000,
  });
};
/** Holds a file so that no other program can open it, until released. */
const hold = async (file) => {
  const holder = spawn(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$held = [System.IO.File]::Open('${file}', 'Open', 'Read', 'None'); Write-Output held; Start-Sleep -Seconds 900`,
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  await new Promise((done, fail) => {
    holder.stdout.on('data', (text) => String(text).includes('held') && done());
    holder.on('exit', () => fail(new Error('The file could not be held.')));
  });
  return () =>
    new Promise((done) => {
      holder.removeAllListeners('exit');
      holder.on('exit', done);
      holder.kill();
    });
};

const passed = [];
const check = (description) => {
  passed.push(description);
  console.log(`  ok: ${description}`);
};

let application = start();
let browser;
let release = null;
try {
  browser = await attach(application);
  let page = browser.contexts()[0].pages()[0];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let { settings, syncNow, stop, runs } = await openSettings(page);
  await expect(settings.locator('.storage')).toHaveCount(1);
  await expect(settings.locator('.storage').first()).toContainText('pCloud');
  await expect(settings.getByRole('button', { name: 'Add pCloud' })).toHaveCount(0);
  await expect(stop).toHaveCount(0);
  check('the application takes the stand-in for pCloud, and no sign-in');

  // --- Where the library is kept ---------------------------------------------
  // A library that was never synchronized has no folder, and cannot be
  // synchronized until it has one.
  await expect(syncNow).toBeDisabled();
  await settings.getByRole('button', { name: 'Choose folder…' }).click();
  const chooser = page.getByRole('dialog', { name: 'Folder in pCloud' });
  // No library is where one would be looked for first: a new one is offered.
  await expect(chooser.getByRole('radio', { name: /Start a new library/ })).toBeChecked();
  await expect(chooser.locator('.sync-folder-list > button')).toHaveText(['Family', 'Photos']);
  const folderName = chooser.getByLabel('Name of the new folder');
  await expect(folderName).toHaveValue('Bever');
  // Not among other things:
  await folderName.fill('Photos');
  await chooser.getByRole('button', { name: 'Start library here' }).click();
  await expect(chooser.getByRole('alert')).toContainText('/Photos has other things in it');
  expect(remote.files.has('/Photos/library.json')).toBe(false);
  // in a folder that is made for it, and says from then on what it holds.
  await folderName.fill('Bever');
  await chooser.getByRole('button', { name: 'Start library here' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(settings.locator('.sync-folder-line')).toContainText('Kept in the pCloud folder /Bever');
  expect(remote.folders.has('/Bever')).toBe(true);
  expect(remote.files.has('/Bever/library.json')).toBe(true);
  await expect(syncNow).toBeEnabled();
  check(
    'a library has no folder until one is chosen; it is made where it is told, and not among other things',
  );

  // --- A run is stopped while it goes ---------------------------------------
  remote.rate = 1_500_000;
  await syncNow.click();
  await expect(stop).toBeVisible();
  // Four large attachments are on their way, and none has arrived whole.
  await expect.poll(() => remote.taken, { timeout: 30000 }).toBeGreaterThan(6_000_000);
  expect(attachmentsThere()).toBe(0);
  const clicked = Date.now();
  await stop.click();
  await expect(settings.getByText(/Synchronization stopped after/)).toBeVisible({ timeout: 5000 });
  const stoppedIn = Date.now() - clicked;
  expect(stoppedIn).toBeLessThan(2500);
  await expect(stop).toHaveCount(0);
  await expect(syncNow).toBeEnabled();
  await expect(settings.locator('.sync-message.error')).toHaveCount(0);
  // Nothing goes on arriving once it says that it has stopped.
  // What had left the application whole may still arrive; nothing else does.
  await pause(2500);
  const there = [notesThere(), attachmentsThere()];
  const taken = remote.taken;
  await pause(2500);
  expect(remote.taken).toBe(taken);
  expect([notesThere(), attachmentsThere()]).toEqual(there);
  expect(attachmentsThere()).toBeLessThan(allAttachments);
  expect(remote.uploadsCutShort).toBeGreaterThan(0);
  await expect(runs.first()).toContainText('Stopped after');
  check(
    `a run is stopped ${stoppedIn} ms after Stop, with ${there[1]} of ${allAttachments} attachments sent and ${remote.uploadsCutShort} transfers cut off`,
  );

  // --- One file cannot be read; the run goes on without its note ------------
  release = await hold(blobFile(attachments[NOTES - 1]));
  remote.rate = 0;
  const withOneHeld = await finishRun(page, syncNow);
  const complete = settings.locator('.sync-message.success');
  await expect(complete).toContainText('Sync complete in');
  const heldBack = await complete.locator('.sync-warnings li').allInnerTexts();
  expect(heldBack).toHaveLength(withOneHeld.warnings.length);
  const held = heldBack.filter((reason) => reason.includes(`Sync note ${number(NOTES)}`));
  expect(held).toHaveLength(1);
  expect(held[0]).toMatch(
    new RegExp(
      `^“! Sync note ${number(NOTES)}” was not uploaded: its attachment “file-${number(NOTES)}\\.bin” is held by another program, or access to it was refused \\(.*os error 32.*\\)\\.$`,
    ),
  );
  // Whatever else is held back is what this computer's security software
  // withheld of a real export, and says so; nothing is held back in silence.
  const withheld = heldBack.filter((reason) => !held.includes(reason));
  for (const reason of withheld) expect(reason).toMatch(/security software on this device/);
  if (withheld.length) console.log(`  (the security software of this computer withheld ${withheld.length})`);
  expectSent(withOneHeld, allNotes - heldBack.length - there[0]);
  await expect(complete).toContainText(`${withOneHeld.pushed} notes uploaded`);
  expect(notesThere()).toBe(allNotes - heldBack.length);
  expect(attachmentsThere()).toBeLessThan(allAttachments);
  await expect(runs.first()).toContainText(
    `${heldBack.length} note${heldBack.length === 1 ? '' : 's'} held back`,
  );
  await page.screenshot({ path: join(root, 'test-results/native-sync-held-back.png') });
  check(
    `a file held by another program holds back its one note; the other ${allNotes - heldBack.length} are synchronized`,
  );

  // --- Once it can be read, the note goes too -------------------------------
  await release();
  release = null;
  const afterRelease = await finishRun(page, syncNow);
  expectSent(afterRelease, 1);
  expect(afterRelease.warnings.join()).not.toContain('Sync note');
  let expectedNotes = allNotes - withheld.length;
  expect(notesThere()).toBe(expectedNotes);
  if (!withheld.length) {
    expect(attachmentsThere()).toBe(allAttachments);
    await expect(runs.first()).toContainText('Completed in');
    await expect(runs.first()).not.toContainText('held back');
  }
  check('the note that was held back goes with the next run, once its file can be read');

  // A run with nothing to do asks for the two listings and no more.
  if (!withheld.length && !real) {
    const asked = remote.requests;
    expectSent(await finishRun(page, syncNow), 0);
    await expect(complete).toContainText('0 notes uploaded');
    expect(remote.requests - asked).toBe(2);
    check('a run with nothing to do makes two requests');
  }

  // The folder in use is known for what it is, and the library of somebody
  // else for another; looking at either changes nothing.
  const filesBefore = remote.files.size;
  await settings.getByRole('button', { name: 'Change…' }).click();
  await expect(chooser.getByText('It is the one this device synchronizes with.')).toBeVisible();
  await expect(chooser.getByRole('button', { name: 'This is the folder in use' })).toBeDisabled();
  await chooser.locator('.sync-folder-trail').getByRole('button', { name: 'pCloud', exact: true }).click();
  await chooser.getByRole('button', { name: 'Family' }).click();
  await chooser.getByRole('button', { name: 'Other' }).click();
  await expect(chooser.getByText('This folder holds a library.')).toBeVisible();
  await expect(chooser.getByText('It is the one this device synchronizes with.')).toHaveCount(0);
  await expect(chooser.getByRole('button', { name: 'Synchronize with this library' })).toBeEnabled();
  await page.screenshot({ path: join(root, 'test-results/native-sync-folder.png') });
  await chooser.getByRole('button', { name: 'Close folder chooser' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(settings.locator('.sync-folder-line')).toContainText('Kept in the pCloud folder /Bever');
  expect(remote.files.size).toBe(filesBefore);
  check('the folder in use is told from the folder of another library, and looking changes neither');

  await page.screenshot({ path: join(root, 'test-results/native-sync-complete.png') });

  // --- A picture added to a note and then discarded is not sent -------------
  // A sketch, a drawing on a picture and a pasted picture are each stored
  // as an attachment of the note the moment they are made, before the note
  // is saved with them in it. Discarding the changes takes them off again.
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await newNote(page, 'A picture thought better of');
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  expectSent(await finishRun(page, syncNow), 1);
  expectedNotes += 1;
  expect(notesThere()).toBe(expectedNotes);
  await settings.getByRole('button', { name: 'Close settings' }).click();
  // Opened anew: a note just made had nothing in it to go back to.
  const listed = page.locator('.note-list').getByRole('heading');
  await listed
    .filter({ hasText: /^! Sync note/ })
    .first()
    .click();
  await expect(page.getByLabel('Note title')).toHaveValue(/^! Sync note/);
  await listed.filter({ hasText: 'A picture thought better of' }).click();
  await expect(page.getByLabel('Note title')).toHaveValue('A picture thought better of');
  await expect(page.locator('.discard-changes')).toHaveCount(0);
  await page.locator('.note-prose').evaluate((element) => {
    const pixel =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const bytes = Uint8Array.from(atob(pixel), (character) => character.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'thought-better-of.png', { type: 'image/png' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  });
  const picture = page.locator('.note-prose .attachment-image img');
  await expect(picture).toHaveCount(1, { timeout: 15000 });
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await page
    .getByRole('dialog', { name: 'Discard the changes?' })
    .getByRole('button', { name: 'Discard changes' })
    .click();
  await expect(picture).toHaveCount(0);
  await expect(page.getByLabel('Note title')).toHaveValue('A picture thought better of');
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  const attachmentsBefore = attachmentsThere();
  const askedBefore = remote.requests;
  const afterDiscarding = await finishRun(page, syncNow);
  expectSent(afterDiscarding, 0);
  expect(afterDiscarding.blobsUploaded).toBe(0);
  expect(attachmentsThere()).toBe(attachmentsBefore);
  if (!real) expect(remote.requests - askedBefore).toBe(2);
  check('a picture added to a note and then discarded is not sent, and neither is the note');

  // --- A second storage: the library is whole in each -----------------------
  if (!withheld.length) {
    const storages = settings.locator('.storage');
    await settings.getByRole('button', { name: 'Add WebDAV' }).click();
    const adding = settings.getByRole('form', { name: 'Add a WebDAV storage' });
    // An address that would send the password unprotected is not taken,
    await adding.getByLabel('Address').fill('http://cloud.example.com/dav/');
    await adding.getByLabel('User name').fill('me');
    await adding.getByLabel('Password').fill('typed-and-never-sent');
    await adding.getByRole('button', { name: 'Add storage' }).click();
    await expect(settings.getByRole('alert')).toContainText('would send the password unprotected');
    await expect(storages).toHaveCount(1);
    // and one where no storage is, is said to be that before anything is kept.
    await adding.getByLabel('Address').fill(`${davStandIn}nowhere`);
    await adding.getByRole('button', { name: 'Add storage' }).click();
    await expect(settings.getByRole('alert')).toContainText('There is no folder at that address');
    await expect(storages).toHaveCount(1);
    await adding.getByLabel('Address').fill(davStandIn.slice(0, -1));
    await adding.getByRole('button', { name: 'Add storage' }).click();
    // Added, its folder is asked for at once: a new one, since no library is there.
    const davChooser = page.getByRole('dialog', { name: 'Folder in 127.0.0.1' });
    await expect(davChooser.getByRole('radio', { name: /Start a new library/ })).toBeChecked();
    await expect(davChooser.locator('.sync-folder-list > button')).toHaveText(['Documents']);
    await expect(davChooser.getByLabel('Name of the new folder')).toHaveValue('Bever');
    await davChooser.getByRole('button', { name: 'Start library here' }).click();
    await expect(davChooser).toHaveCount(0);
    await expect(storages).toHaveCount(2);
    await expect(storages.nth(1)).toContainText('127.0.0.1 · me');
    await expect(storages.nth(1).locator('.sync-folder-line')).toContainText(
      'Kept in the 127.0.0.1 folder /Bever',
    );
    expect(dav.files.has('/Bever/library.json')).toBe(true);
    // What was typed for a password went nowhere: a stand-in is sent a word of its own.
    expect([...dav.signIns]).toEqual([`Basic ${Buffer.from('me:stand-in').toString('base64')}`]);
    await page.screenshot({ path: join(root, 'test-results/native-sync-two-storages.png') });
    check('a WebDAV server is added once it has taken the sign-in, and is asked for the folder at once');

    // The run goes to both: the first has everything, the second is given it.
    const davNotes = () => dav.under('/Bever/items').length;
    let asked = [remote.requests, dav.requests];
    const filling = await finishRun(page, syncNow);
    expectSent(filling, expectedNotes);
    expect(notesThere()).toBe(expectedNotes);
    expect(davNotes()).toBe(expectedNotes);
    expect(dav.under('/Bever/blobs').length).toBe(attachmentsThere());
    await expect(storages.nth(1)).toContainText('Last synchronized');
    if (!real) {
      // To the first, the two listings; to the second, a request for each note
      // and each attachment, where pCloud takes many notes in one.
      expect(remote.requests - asked[0]).toBe(2);
      expect(dav.requests - asked[1]).toBeGreaterThan(expectedNotes + attachmentsThere());
      asked = [remote.requests, dav.requests];
      expectSent(await finishRun(page, syncNow), 0);
      expect([remote.requests - asked[0], dav.requests - asked[1]]).toEqual([2, 2]);
    }
    await expect(runs.first()).toContainText('127.0.0.1');
    await expect(runs.nth(1)).toContainText('pCloud');
    check(
      `a second storage is given the whole library (${expectedNotes} notes), and a run with nothing to do asks each for its two listings`,
    );

    // A note that is written goes to each once.
    await settings.getByRole('button', { name: 'Close settings' }).click();
    await newNote(page, 'Kept in two places');
    ({ settings, syncNow, stop, runs } = await openSettings(page));
    expectSent(await finishRun(page, syncNow), 2);
    expectedNotes += 1;
    expect([notesThere(), davNotes()]).toEqual([expectedNotes, expectedNotes]);
    check('a note that is written goes to each storage once');

    // One storage that refuses does not keep the other from being synchronized.
    await settings.getByRole('button', { name: 'Close settings' }).click();
    await newNote(page, 'Written while one storage refused');
    ({ settings, syncNow, stop, runs } = await openSettings(page));
    dav.forbidden = true;
    const before = (await status(page)).runId;
    await syncNow.click();
    await expect
      .poll(
        async () => {
          const now = await status(page);
          return now.runId > before && !now.running;
        },
        { timeout: 120000 },
      )
      .toBe(true);
    const refusal = settings.locator('.sync-message.error');
    await expect(refusal).toContainText('127.0.0.1: ');
    await expect(refusal).toContainText('does not allow this account to list a folder');
    await expect(refusal).toContainText('The other storage was synchronized.');
    expectedNotes += 1;
    expect([notesThere(), davNotes()]).toEqual([expectedNotes, expectedNotes - 1]);
    dav.forbidden = false;
    expectSent(await finishRun(page, syncNow), 1);
    expect(davNotes()).toBe(expectedNotes);
    check(
      'a storage that refuses is named with the reason, the other is synchronized, and the next run catches it up',
    );

    // Removed, it is forgotten here and left as it is there.
    const davFiles = dav.files.size;
    await storages.nth(1).getByRole('button', { name: 'Remove' }).click();
    const removing = page.getByRole('dialog', { name: 'Stop synchronizing with 127.0.0.1?' });
    await expect(removing).toContainText('Nothing is removed there');
    await removing.getByRole('button', { name: 'Remove' }).click();
    await expect(storages).toHaveCount(1);
    await expect(settings.getByRole('button', { name: 'Add WebDAV' })).toBeVisible();
    asked = [remote.requests, dav.requests];
    expectSent(await finishRun(page, syncNow), 0);
    if (!real) expect(remote.requests - asked[0]).toBe(2);
    expect(dav.requests - asked[1]).toBe(0);
    expect(dav.files.size).toBe(davFiles);
    check('a storage that is removed is asked nothing more, and nothing is removed there');

    // --- Google Drive as a storage ------------------------------------------
    await settings.getByRole('button', { name: 'Add Google Drive' }).click();
    await expect(settings.getByText('cannot see anything else that is there')).toBeVisible();
    await settings.getByRole('button', { name: 'Connect Google Drive' }).click();
    // Signed in, its folder is asked for at once. Google shows an application
    // the folders it made, and it has made none: a new library is offered.
    const driveChooser = page.getByRole('dialog', { name: 'Folder in Google Drive' });
    await expect(driveChooser.locator('.sync-folder-note')).toContainText(
      'Google shows Bever the folders that Bever made',
    );
    await expect(driveChooser.getByRole('radio', { name: /Start a new library/ })).toBeChecked();
    await expect(driveChooser.getByLabel('Name of the new folder')).toHaveValue('Bever');
    await driveChooser.getByRole('button', { name: 'Start library here' }).click();
    await expect(driveChooser).toHaveCount(0);
    await expect(storages).toHaveCount(2);
    await expect(storages.nth(1)).toContainText('Google Drive · someone@example.com');
    await expect(storages.nth(1).locator('.sync-folder-line')).toContainText(
      'Kept in the Google Drive folder /Bever',
    );
    await expect(settings.getByRole('button', { name: 'Add Google Drive' })).toHaveCount(0);
    expect(drive.under('/Bever').map((item) => item.name)).toEqual(['library.json']);
    // No sign-in was made or sent: a stand-in is sent a word of its own.
    expect([...drive.signIns]).toEqual(['grant_type=refresh_token&refresh_token=stand-in']);

    const driveNotes = () => drive.under('/Bever/items').length;
    asked = [remote.requests, drive.requests];
    const toDrive = await finishRun(page, syncNow);
    expectSent(toDrive, expectedNotes);
    expect(driveNotes()).toBe(expectedNotes);
    expect(drive.under('/Bever/blobs').length).toBe(attachmentsThere());
    // The large attachments were announced and then sent; the small ones
    // went with their names in one request each.
    expect(drive.sessions.length).toBe(LARGE);
    // Nothing was made twice.
    const named = [...drive.items.values()].map((item) => `${item.parent}/${item.name}`);
    expect(new Set(named).size).toBe(named.length);
    if (!real) {
      expect(remote.requests - asked[0]).toBe(2);
      asked = [remote.requests, drive.requests];
      expectSent(await finishRun(page, syncNow), 0);
      // To pCloud the two listings. To Google Drive two requests before
      // them: for a token, and to find the folder, which is known there
      // by an identifier and not by where it is.
      expect([remote.requests - asked[0], drive.requests - asked[1]]).toEqual([2, 4]);
    }
    await page.screenshot({ path: join(root, 'test-results/native-sync-google-drive.png') });
    check(
      `Google Drive is added by its sign-in and given the whole library (${expectedNotes} notes), each thing once`,
    );

    const driveFiles = drive.items.size;
    await storages.nth(1).getByRole('button', { name: 'Remove' }).click();
    await page
      .getByRole('dialog', { name: 'Stop synchronizing with Google Drive?' })
      .getByRole('button', { name: 'Remove' })
      .click();
    await expect(storages).toHaveCount(1);
    asked = [remote.requests, drive.requests];
    expectSent(await finishRun(page, syncNow), 0);
    expect(drive.requests - asked[1]).toBe(0);
    expect(drive.items.size).toBe(driveFiles);
    check('Google Drive, removed, is asked nothing more, and nothing is removed there');
  }

  // --- A run that pCloud refuses says why, and the next one finishes --------
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await newNote(page, 'Written while the storage was full');
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  remote.full = true;
  await syncNow.click();
  const failure = settings.locator('.sync-message.error');
  await expect(failure).toContainText('Synchronization failed after', { timeout: 30000 });
  await expect(failure).toContainText('Your pCloud storage is full; free some space and synchronize again');
  await expect(failure).toContainText('What was transferred until then is kept');
  await expect(runs.first()).toContainText(/Failed after .*: Your pCloud storage is full/);
  await expect(syncNow).toBeEnabled();
  await page.screenshot({ path: join(root, 'test-results/native-sync-failed.png') });
  remote.full = false;
  expectSent(await finishRun(page, syncNow), 1);
  expectedNotes += 1;
  expect(notesThere()).toBe(expectedNotes);
  await expect(failure).toHaveCount(0);
  check('a run that the service refuses says why in plain words, and the next run finishes it');

  // --- Closing the window keeps a run going; stopping it then quits ---------
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await newNote(page, 'Written before quitting');
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  remote.delay = 4000;
  await syncNow.click();
  await expect(stop).toBeVisible();
  // The window is closed as its close button closes it.
  execFileSync('taskkill', ['/PID', String(application.pid)], { stdio: 'ignore' });
  await pause(2500);
  expect(application.exitCode).toBeNull();
  check('closing the window while a run goes leaves the application running');
  // The application may be gone before the page could answer, so no answer is waited for.
  await page.evaluate(() => {
    void window.__TAURI_INTERNALS__.invoke('stop_sync');
  });
  const quitIn = await ended(application, 5000);
  expect(application.exitCode).toBe(0);
  await browser.close().catch(() => undefined);
  check(`stopping that run ends the application, ${quitIn} ms later`);

  // --- The record of runs is there after a restart --------------------------
  remote.delay = 0;
  application = start();
  browser = await attach(application);
  page = browser.contexts()[0].pages()[0];
  page.on('pageerror', (error) => errors.push(error.message));
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  await expect(runs.first()).toContainText('Stopped after');
  await expect(runs.nth(1)).toContainText('Completed in');
  check('the runs of before are in the record after a restart, the stopped one first');
  expectSent(await finishRun(page, syncNow), 1);
  expectedNotes += 1;
  expect(notesThere()).toBe(expectedNotes);
  check('the note written before quitting is synchronized by the next run');

  // --- A run that never got to end says so afterwards ------------------------
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await newNote(page, 'Written before the power went');
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  remote.delay = 4000;
  await syncNow.click();
  await expect(stop).toBeVisible();
  await pause(1000);
  // As when the computer goes off: the application is gone without a word.
  execFileSync('taskkill', ['/PID', String(application.pid), '/T', '/F'], { stdio: 'ignore' });
  await ended(application, 10000);
  await browser.close().catch(() => undefined);
  remote.delay = 0;
  await pause(1500);
  application = start();
  browser = await attach(application);
  page = browser.contexts()[0].pages()[0];
  page.on('pageerror', (error) => errors.push(error.message));
  ({ settings, syncNow, stop, runs } = await openSettings(page));
  await expect(runs.first()).toContainText('Did not finish; last seen at work after');
  await expect(runs.first()).toContainText(
    'Bever was closed, or the device slept or was turned off, while it ran.',
  );
  // The record is open by itself, since the last run did not end well.
  await expect(runs.first()).toBeVisible();
  await page.screenshot({ path: join(root, 'test-results/native-sync-did-not-finish.png') });
  check('a run that was cut off without a word is in the record as one that did not finish');
  expectSent(await finishRun(page, syncNow), 1);
  expectedNotes += 1;
  expect(notesThere()).toBe(expectedNotes);
  check('and the next run finishes what it left');

  // --- A folder that is gone is missed, not made again -----------------------
  // Removed by somebody with the account. An empty folder in its place
  // would be taken for the library, with all its notes already in it.
  for (const folder of [...remote.folders]) if (folder.startsWith('/Bever')) remote.folders.delete(folder);
  for (const file of [...remote.files.keys()]) if (file.startsWith('/Bever/')) remote.files.delete(file);
  await syncNow.click();
  const missed = settings.locator('.sync-message.error');
  await expect(missed).toContainText('The folder /Bever, where this library is kept, is not there any more', {
    timeout: 30000,
  });
  await expect(missed).toContainText('Nothing was changed on this device');
  expect(remote.folders.has('/Bever')).toBe(false);
  await expect(syncNow).toBeEnabled();
  // Started anew there, the library is uploaded whole.
  await settings.getByRole('button', { name: 'Change…' }).click();
  // The application was started again since the chooser was last open.
  const chooserNow = page.getByRole('dialog', { name: 'Folder in pCloud' });
  await chooserNow.getByText('Start a new library').click();
  await expect(chooserNow.getByLabel('Name of the new folder')).toHaveValue('Bever');
  await chooserNow.getByRole('button', { name: 'Start library here' }).click();
  const leaving = page.getByRole('dialog', { name: 'Start a new library?' });
  await expect(leaving).toContainText('uploads all its notes to /Bever');
  await leaving.getByRole('button', { name: 'Start new library' }).click();
  await expect(chooserNow).toHaveCount(0);
  const whole = await finishRun(page, syncNow);
  expectSent(whole, expectedNotes);
  expect(notesThere()).toBe(expectedNotes);
  await expect(missed).toHaveCount(0);
  check(
    `a folder that was removed is missed in plain words and not made again; started anew, all ${expectedNotes} notes go to it`,
  );

  if (errors.length) throw new Error(`Errors in the application window:\n${errors.join('\n')}`);
  expect(savedLogins()).toBe(savedLoginsBefore);
  const userLibraryAfter = existsSync(userLibrary) ? statSync(userLibrary).mtimeMs : null;
  expect(userLibraryAfter).toBe(userLibraryBefore);
  check("no sign-in was saved or removed, and the user's own library was not touched");
  console.log(`PASS: ${passed.length} native synchronization checks.`);
} finally {
  await release?.();
  await browser?.close().catch(() => undefined);
  if (application.exitCode === null) {
    try {
      execFileSync('taskkill', ['/PID', String(application.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
  }
  server.closeAllConnections();
  server.close();
  davServer.closeAllConnections();
  davServer.close();
  driveServer.closeAllConnections();
  driveServer.close();
  await pause(1500);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
}
