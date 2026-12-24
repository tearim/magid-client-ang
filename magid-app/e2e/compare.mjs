// Plays the same story in two clients side by side and prints what differs on screen after each step.
//   node e2e/compare.mjs <story> [choice …]   (a choice is a button's text, a|b for the first of them on screen, or #n: rct's n-th story button)   (RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=…)
// Each step: wait until the screen has settled (SETTLE ms without a change, at most MAX ms), with SKIP=1 after Esc.
import { chromium } from '@playwright/test';
import { snapshot, diff } from './snapshot.mjs';

const [story, ...choices] = process.argv.slice(2);
const server = process.env.SERVER ?? 'http://localhost:8090';
const clients = { rct: process.env.RCT ?? 'http://localhost:5175', ang: process.env.ANG ?? 'http://localhost:5174' };
const settle = Number(process.env.SETTLE ?? 1500), max = Number(process.env.MAX ?? 60000);

const browser = await chromium.launch();
const pages = {};
for (const [name, base] of Object.entries(clients)) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name} console.error]`, m.text().slice(0, 300)); });
  await page.goto(`${base}/?server=${encodeURIComponent(server)}&story=${encodeURIComponent(story)}`);
  pages[name] = page;
}

async function settled(page) {
  const start = Date.now();
  let last = '', since = Date.now();
  while (Date.now() - start < max) {
    if (process.env.SKIP) await page.keyboard.press('Escape').catch(() => {});
    const now = JSON.stringify(await snapshot(page));
    if (now !== last) { last = now; since = Date.now(); }
    else if (Date.now() - since >= settle && now !== 'null') return JSON.parse(now);
    await page.waitForTimeout(250);
  }
  return JSON.parse(last);
}

let differences = 0;
for (let step = 0; step <= choices.length; step++) {
  if (step > 0) {
    // '#n': the n-th choice on rct's screen, by its text
    let choice = choices[step - 1];
    if (/^#\d+$/.test(choice)) {
      const texts = await pages.rct.locator('.magid-common-button').allTextContents();
      choice = texts[Number(choice.slice(1)) - 1]?.trim() ?? choice;
      choices[step - 1] = choice;
    }
    // 'a|b': the first of these that is on rct's screen
    if (choice.includes('|')) {
      const texts = (await pages.rct.locator('.magid-common-button').allTextContents()).map((t) => t.trim());
      choice = choice.split('|').find((c) => texts.includes(c)) ?? choice;
      choices[step - 1] = choice;
    }
    for (const page of Object.values(pages)) await page.getByRole('button', { name: choice, exact: true }).first().click();
  }
  const [a, b] = await Promise.all([settled(pages.rct), settled(pages.ang)]);
  const found = diff(a, b);
  differences += found.length;
  console.log(`== step ${step}${step ? ` (${choices[step - 1]})` : ''}: ${found.length ? found.length + ' differences' : 'same'}`);
  for (const line of found.slice(0, 40)) console.log('  ' + line);
}
await browser.close();
process.exit(differences ? 1 : 0);
