// For every note of a test library: what its own markup, as Evernote wrote
// it, looks like laid out plainly, against what Bever draws of it, letter by
// letter (see look.js). The built application is started on that library,
// never on the installed one's, and each note is opened as a click opens it.
//
// Prints kinds and counts only: never a title or a word of a note. Notes
// are named by their place in the list.
//
// The library is one made for this, by an import into a folder of its own:
//
//   cargo run --release -p bever-core --example import_evernote_local -- <folder>
//   npm run tauri -- build --no-bundle
//   node scripts/audit-rendering.mjs <folder> <out.json> [first] [count]
//   node scripts/audit-rendering-kinds.mjs <out.json>
//
// What Evernote draws by a rule of its own and not by a style written in a
// note (a block of code, a heading's size) is not in the markup: there the
// two sides differ by what this script lays out plainly, not by Bever.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('@playwright/test');
const [library, out, first = '0', count = '100000'] = process.argv.slice(2);
const LOOK = readFileSync(join(here, 'audit-look.js'), 'utf8');
// Another port for each, and several can go through parts of the library at once.
const port = Number(process.env.AUDIT_PORT ?? 9347);
const work = mkdtempSync(join(tmpdir(), 'bever-render-'));
const application = spawn(join(root, 'target/release/bever.exe'), [], {
  cwd: root,
  env: {
    ...process.env,
    BEVER_DATA_DIR: library,
    // Evernote's own files are not looked at by this application.
    BEVER_EVERNOTE_DIR: join(work, 'no-evernote'),
    WEBVIEW2_USER_DATA_FOLDER: join(work, 'webview'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
  stdio: 'ignore',
});
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
let browser;
for (let attempt = 0; !browser; attempt += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok)
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  } catch {
    if (attempt > 120) throw new Error('the application did not appear');
    await pause(500);
  }
}

/** What each side is read by. */
const PLAIN = {
  picture: 'img, en-media[type^="image/"]',
  file: 'en-media',
  box: 'en-todo, ul[style*="--en-todo:true"] > li, ul[style*="--en-todo: true"] > li',
  boxHolds: 'li',
  ticked: 'en-todo[checked="true"], li[style*="--en-checked:true"], li[style*="--en-checked: true"]',
  secret: 'en-crypt',
  frames: false,
};
const DRAWN = {
  picture: '.attachment-shell:has(.attachment-image), .note-image, .remote-image',
  file: '.attachment-shell',
  box: 'ul[data-type="taskList"] > li, .en-todo',
  boxHolds: 'li',
  ticked: 'ul[data-type="taskList"] > li[data-checked="true"], .en-todo:has(input:checked)',
  secret: '.encrypted-block',
  skip: '.web-clip-bar, .web-clip-label, .ProseMirror-gapcursor, .ProseMirror-separator, ul[data-type="taskList"] > li > label, .ProseMirror-trailingBreak',
  frames: true,
};

const BITS = [
  'bold',
  'slanted',
  'underlined',
  'struck',
  'raised',
  'oneWidth',
  'coloured',
  'highlighted',
  'link',
  'small',
  'large',
  'larger',
  'centred',
  'right',
  'list',
  'numbered',
  'table',
  'heading',
  'setIn',
  'quoted',
  'deepList',
  'listKnown',
  'shaded',
];
const totals = { notes: 0, sameText: 0, looks: {}, objects: {}, text: { moreDrawn: 0, lessDrawn: 0 } };
for (const name of BITS)
  totals.looks[name] = {
    plain: 0,
    drawn: 0,
    lost: 0,
    gained: 0,
    notesLost: 0,
    notesGained: 0,
    lostIn: [],
    gainedIn: [],
  };
const records = [];
/** The identifiers of the notes looked at, by their place: for looking at one of them again. */
const places = {};

function compare(at, plain, drawn, clip) {
  const record = {
    at,
    clip,
    framed: (drawn.objects.frames ?? 0) > 0,
    letters: plain.text.length,
    drawnLetters: drawn.text.length,
    has: 0,
    lost: {},
    gained: {},
    objects: {},
  };
  // The letters both have in the same places: all of them when the text is the same, and else what they begin and end with alike.
  let head = 0;
  const shorter = Math.min(plain.text.length, drawn.text.length);
  while (head < shorter && plain.text[head] === drawn.text[head]) head += 1;
  let tail = 0;
  while (
    tail < shorter - head &&
    plain.text[plain.text.length - 1 - tail] === drawn.text[drawn.text.length - 1 - tail]
  )
    tail += 1;
  const same = plain.text === drawn.text;
  record.text = same
    ? 'same'
    : `differs: ${plain.text.length - head - tail} of the note's letters are not drawn where they are, ${drawn.text.length - head - tail} are drawn that the note has not`;
  if (same) totals.sameText += 1;
  else if (drawn.text.length > plain.text.length) totals.text.moreDrawn += 1;
  else totals.text.lessDrawn += 1;
  const pairs = [];
  for (let index = 0; index < head; index += 1) pairs.push([plain.looks[index], drawn.looks[index]]);
  for (let index = 0; index < tail; index += 1)
    pairs.push([plain.looks[plain.looks.length - 1 - index], drawn.looks[drawn.looks.length - 1 - index]]);
  BITS.forEach((name, bit) => {
    const mask = 1 << bit;
    let had = 0;
    let has = 0;
    let lost = 0;
    let gained = 0;
    for (const [before, after] of pairs) {
      const was = (before & mask) !== 0;
      const is = (after & mask) !== 0;
      if (was) had += 1;
      if (is) has += 1;
      if (was && !is) lost += 1;
      if (!was && is) gained += 1;
    }
    const total = totals.looks[name];
    total.plain += had;
    total.drawn += has;
    total.lost += lost;
    total.gained += gained;
    if (had) record.has |= mask;
    if (lost) {
      total.notesLost += 1;
      record.lost[name] = lost;
      if (total.lostIn.length < 25) total.lostIn.push(`${at}:${lost}/${had}`);
    }
    if (gained) {
      total.notesGained += 1;
      record.gained[name] = gained;
      if (total.gainedIn.length < 25) total.gainedIn.push(`${at}:${gained}`);
    }
  });
  for (const [name, had] of Object.entries(plain.objects)) {
    const has = drawn.objects[name] ?? 0;
    const total = (totals.objects[name] ??= {
      plain: 0,
      drawn: 0,
      notesFewer: 0,
      notesMore: 0,
      fewerIn: [],
      moreIn: [],
    });
    total.plain += had;
    total.drawn += has;
    if (had) record.objects[name] = had;
    if (has < had) {
      total.notesFewer += 1;
      record.objects[`${name}Fewer`] = had - has;
      if (total.fewerIn.length < 25) total.fewerIn.push(`${at}:${has}/${had}`);
    } else if (has > had) {
      total.notesMore += 1;
      if (total.moreIn.length < 25) total.moreIn.push(`${at}:${has}/${had}`);
    }
  }
  records.push(record);
}

try {
  const page = browser.contexts()[0].pages()[0];
  await page.locator('.app-shell').waitFor({ timeout: 120000 });
  // On a light screen, whatever this computer's is: colours are then held against one ground.
  await page.evaluate(() => localStorage.setItem('bever-theme', 'light'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.app-shell').waitFor({ timeout: 120000 });
  await page.locator('.loading-screen').waitFor({ state: 'detached', timeout: 120000 });
  await page.locator('.note-card:not(.placeholder)').first().waitFor({ timeout: 120000 });
  const invoke = (command, args) =>
    page.evaluate(([command, args]) => window.__TAURI_INTERNALS__.invoke(command, args), [command, args]);
  const filter = {
    query: '',
    notebookId: null,
    stackId: null,
    tagIds: [],
    tagMatch: 'all',
    includeTrash: false,
    trashOnly: false,
    createdFrom: null,
    createdTo: null,
    updatedFrom: null,
    updatedTo: null,
    contains: null,
    sort: 'updatedDesc',
    limit: 500,
    offset: 0,
  };
  // The list is handed out a part at a time, as the window takes it.
  let listed = await invoke('list_notes', { filter });
  const all = [...listed.notes];
  while (all.length < listed.total) {
    listed = await invoke('list_notes', { filter: { ...filter, offset: all.length } });
    if (!listed.notes.length) break;
    all.push(...listed.notes);
  }
  const ids = all.map((note) => note.id).slice(Number(first), Number(first) + Number(count));
  console.log(`${listed.total} notes in the library; looking at ${ids.length}`);
  const ROW = 138;
  // In the page: the reading, and a place out of sight where a note's own markup is laid out plainly.
  await page.evaluate((source) => {
    window.__look = (0, eval)(source);
    const style = document.createElement('style');
    // What Evernote draws by a rule of its own and not by a style written in the note.
    style.textContent =
      '#audit-plain [style*="--en-codeblock"] { font-family: monospace; white-space: pre-wrap; } #audit-plain en-note { display: block; } #audit-plain ul, #audit-plain ol { padding-left: 40px; }';
    document.head.append(style);
    const host = document.createElement('div');
    host.id = 'audit-plain';
    host.style.cssText = 'position:absolute; left:-30000px; top:0; visibility:hidden; pointer-events:none;';
    document.body.append(host);
    window.__plain = (markup, options) => {
      const prose = document.querySelector('.note-prose');
      const like = getComputedStyle(prose);
      host.style.width = `${prose.getBoundingClientRect().width}px`;
      host.style.fontFamily = like.fontFamily;
      host.style.fontSize = like.fontSize;
      host.style.lineHeight = like.lineHeight;
      host.style.color = like.color;
      // Read without anything in it being run or fetched.
      const closed = markup.replace(/<(en-media|en-todo)\b([^>]*?)\/>/g, '<$1$2></$1>');
      const parsed = new DOMParser().parseFromString(closed, 'text/html');
      for (const element of parsed.querySelectorAll(
        'script, style, link, meta, iframe, object, embed, video, audio, source, base',
      ))
        element.remove();
      for (const element of parsed.querySelectorAll('*')) {
        for (const attribute of [...element.attributes]) {
          if (
            /^(src|srcset|poster|background|data|action|formaction)$/i.test(attribute.name) ||
            /^on/i.test(attribute.name)
          )
            element.removeAttribute(attribute.name);
        }
        const css = element.getAttribute('style');
        if (css && /url\(/i.test(css))
          element.setAttribute(
            'style',
            css
              .split(';')
              .filter((part) => !/url\(/i.test(part))
              .join(';'),
          );
      }
      host.replaceChildren(...[...parsed.body.childNodes].map((node) => document.importNode(node, true)));
      const read = window.__look(host, options);
      host.replaceChildren();
      return read;
    };
  }, LOOK);
  const began = Date.now();
  for (const [index, id] of ids.entries()) {
    const at = Number(first) + index;
    const note = await invoke('get_note', { id });
    const down = at * ROW;
    await page.evaluate((top) => (document.querySelector('.note-list').scrollTop = top), down);
    await page.waitForFunction(
      (y) =>
        [...document.querySelectorAll('.note-card:not(.placeholder)')].some(
          (card) => card.style.transform === `translateY(${y}px)`,
        ),
      down,
      { timeout: 30000 },
    );
    await page.evaluate(
      (y) =>
        [...document.querySelectorAll('.note-card')]
          .find((card) => card.style.transform === `translateY(${y}px)`)
          .querySelector('.note-open')
          .click(),
      down,
    );
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="Note title"]')?.value === title &&
        document.querySelector('.note-prose') !== null,
      note.title,
      { timeout: 30000 },
    );
    // A clipping is drawn in a frame, a moment after the note.
    const clip = /--en-clipped-content/.test(note.contentHtml);
    await page.waitForTimeout(note.contentHtml.length > 200000 || clip ? 700 : 90);
    const [plain, drawn] = await page.evaluate(
      ([markup, plainOptions, drawnOptions]) => [
        window.__plain(markup, plainOptions),
        window.__look(document.querySelector('.note-prose'), drawnOptions),
      ],
      [note.originalEnml ?? note.contentHtml, PLAIN, DRAWN],
    );
    totals.notes += 1;
    places[at] = [id, note.evernoteGuid ?? null];
    compare(at, plain, drawn, clip);
    if (index % 250 === 249)
      console.log(`  ${index + 1} looked at, ${Math.round((Date.now() - began) / 1000)} s`);
  }
} finally {
  writeFileSync(out, JSON.stringify({ totals, records, places }));
  await browser.close().catch(() => undefined);
  try {
    execFileSync('taskkill', ['/PID', String(application.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    // Already gone.
  }
  await pause(1500);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
}
console.log(
  `${totals.notes} notes; the same letters drawn as the note has: ${totals.sameText}; more drawn: ${totals.text.moreDrawn}; fewer: ${totals.text.lessDrawn}`,
);
console.log(
  'how the letters look (letters in the note, drawn so, not drawn so / in how many notes, drawn so though the note has not / notes):',
);
for (const [name, entry] of Object.entries(totals.looks))
  console.log(
    `  ${name.padEnd(12)} ${String(entry.plain).padStart(9)} ${String(entry.drawn).padStart(9)}  lost ${String(entry.lost).padStart(7)} in ${String(entry.notesLost).padStart(4)}  gained ${String(entry.gained).padStart(7)} in ${String(entry.notesGained).padStart(4)}`,
  );
console.log('what is in the notes besides letters (in the notes, drawn, notes with fewer drawn, with more):');
for (const [name, entry] of Object.entries(totals.objects))
  console.log(
    `  ${name.padEnd(12)} ${String(entry.plain).padStart(7)} ${String(entry.drawn).padStart(7)}  fewer in ${String(entry.notesFewer).padStart(4)}  more in ${String(entry.notesMore).padStart(4)}`,
  );
