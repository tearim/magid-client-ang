// The app around the story in both clients (rct beside this one): the whole Magid root, header, lobby, dialogs and
// toasts included, in a few states reached the same way in each. Prints every difference; exit 1 if there are any.
//   node e2e/chrome.mjs            RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=http://localhost:8090
import { chromium } from '@playwright/test';
import { snapshot, diff } from './snapshot.mjs';

const RCT = process.env.RCT ?? 'http://localhost:5175';
const ANG = process.env.ANG ?? 'http://localhost:5174';
const SERVER = process.env.SERVER ?? 'http://localhost:8090';
const ROOT = '.magid-app-root';

const settle = (page) => page.waitForTimeout(Number(process.env.SETTLE ?? 1500));

const steps = [
  ['lobby', async () => {}],
  ['options', async (page) => { await page.getByRole('button', { name: /^Options/ }).first().click(); }],
  ['options closed by Esc', async (page) => { await page.keyboard.press('Escape'); }],
  ['reading mode (M)', async (page) => { await page.keyboard.press('m'); }],
  ['expanded again (M)', async (page) => { await page.keyboard.press('m'); }],
  ['disconnect asked', async (page) => { await page.getByRole('button', { name: 'Disconnect' }).click(); }],
  ['welcome page', async (page) => { await page.getByRole('button', { name: 'Yes' }).click(); }],
  ['connected again', async (page) => { await page.getByRole('button', { name: 'Connect', exact: true }).first().click(); }],
  ['story begun', async (page) => { await page.getByRole('button', { name: 'Begin Default story' }).click(); }],
];

const browser = await chromium.launch();
const pages = [];
for (const base of [RCT, ANG]) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => console.log(`[${base}] pageerror`, e.message));
  await page.goto(`${base}/?server=${encodeURIComponent(SERVER)}`);
  pages.push(page);
}
let failed = false;
for (const [name, act] of steps) {
  for (const page of pages) {
    try { await act(page); } catch (e) { console.log(`[${page.url()}] ${name}: ${e.message.split('\n')[0]}`); }
  }
  await Promise.all(pages.map(settle));
  const [a, b] = await Promise.all(pages.map((page) => snapshot(page, ROOT)));
  const differences = diff(a, b, ROOT);
  console.log(`${name}: ${differences.length ? `${differences.length} difference(s)` : 'same'}`);
  for (const d of differences.slice(0, 12)) console.log('   ', d);
  if (differences.length) failed = true;
}
await browser.close();
process.exit(failed ? 1 : 0);
