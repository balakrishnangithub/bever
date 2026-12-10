// Takes the pictures of the application that the README and the Android
// listing show, from the browser demonstration with its sample notes.
//
//   npm run build && node scripts/screenshots.mjs
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readme = join(root, 'docs/screenshots');
const listing = join(root, 'fastlane/metadata/android/en-US/images/phoneScreenshots');
mkdirSync(readme, { recursive: true });
mkdirSync(listing, { recursive: true });

const server = await preview({ root, preview: { host: '127.0.0.1', port: 7102, strictPort: true } });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const address = 'http://127.0.0.1:7102/?demoImages&demoSketch&demoAnnotated&demoClip';

// Notes that lead to each other, for the picture of them.
const linked = 'http://127.0.0.1:7102/?demoLinked';

const open = async (viewport, deviceScaleFactor, where = address, touch = false) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor, hasTouch: touch, isMobile: touch });
  await page.goto(where, { waitUntil: 'domcontentloaded' });
  await page.locator('.loading-screen').waitFor({ state: 'detached', timeout: 90000 });
  return page;
};
const settle = (page) => page.waitForTimeout(700);

try {
  // The library, the list of notes with their pictures, and a note.
  const desktop = await open({ width: 1360, height: 860 }, 1);
  await desktop.getByRole('heading', { name: 'Bring your notes along' }).click();
  await settle(desktop);
  await desktop.screenshot({ path: join(readme, 'library.png') });

  // What a search found, in a note's text and in its pictures.
  await desktop.getByLabel('Search notes').fill('range inter');
  await desktop.locator('.note-card', { hasText: 'Domain and range' }).getByRole('heading').click();
  await desktop.locator('.note-prose .image-found').first().waitFor();
  await settle(desktop);
  await desktop.screenshot({ path: join(readme, 'search.png') });

  // A sketch, with one of its strokes selected.
  await desktop.getByLabel('Search notes').fill('');
  await desktop.getByRole('heading', { name: 'A sketch' }).click();
  await desktop.locator('.note-prose .attachment-image img').click();
  await desktop
    .getByRole('toolbar', { name: 'Picture size and placement' })
    .getByRole('button', { name: 'Edit sketch' })
    .click();
  const paper = desktop.getByLabel('Sketch', { exact: true });
  await paper.waitFor();
  await desktop
    .getByRole('toolbar', { name: 'Sketch tools' })
    .getByRole('button', { name: 'Select and move strokes' })
    .click();
  const box = await paper.boundingBox();
  const [left, top, zoom] = (await paper.getAttribute('data-view')).split(',').map(Number);
  const at = (x, y) => [box.x + (x - left) * zoom, box.y + (y - top) * zoom];
  await desktop.mouse.move(...at(280, 232));
  await desktop.mouse.down();
  await desktop.mouse.move(...at(360, 280), { steps: 4 });
  await desktop.mouse.move(...at(440, 310), { steps: 4 });
  await desktop.mouse.up();
  await settle(desktop);
  await desktop.screenshot({ path: join(readme, 'sketch.png') });
  await desktop.close();

  // The notes that are joined by links, one of them chosen.
  const picture = async (page, press) => {
    await press(page.getByRole('button', { name: 'Linked notes', exact: true }));
    await page.locator('.link-graph canvas').waitFor();
    await page.locator('.graph-status').waitFor({ state: 'detached', timeout: 60000 });
    await page.getByLabel('Find a linked note').fill('garden diary');
    await press(page.locator('.graph-found button').first());
    await page.locator('.graph-card').waitFor();
    await settle(page);
  };
  const wide = await open({ width: 1360, height: 860 }, 1, linked);
  await picture(wide, (locator) => locator.click());
  await wide.screenshot({ path: join(readme, 'linked.png') });
  await wide.close();

  // On a phone: the list, a note, and a search.
  const phone = await open({ width: 390, height: 780 }, 2);
  await settle(phone);
  await phone.screenshot({ path: join(listing, '1_notes.png') });
  await phone.screenshot({ path: join(readme, 'phone.png') });
  await phone.getByRole('heading', { name: 'Bring your notes along' }).click();
  await settle(phone);
  await phone.screenshot({ path: join(listing, '2_note.png') });
  await phone.getByRole('button', { name: 'Back to notes' }).click();
  await phone.getByLabel('Search notes').fill('range inter');
  await phone.locator('.note-card', { hasText: 'Domain and range' }).getByRole('heading').click();
  await phone.locator('.note-prose .image-found').first().waitFor();
  await settle(phone);
  await phone.screenshot({ path: join(listing, '3_search.png') });
  await phone.close();
  const pocket = await open({ width: 390, height: 780 }, 2, linked, true);
  await pocket.getByLabel('Open navigation').tap();
  await picture(pocket, (locator) => locator.tap());
  await pocket.screenshot({ path: join(listing, '4_linked.png') });
  await pocket.close();
  console.log(`Screenshots written to ${readme} and ${listing}.`);
} finally {
  await browser.close();
  await server.close();
}
