// Plays the same story in two clients side by side and prints what differs on screen after each step.
//   node e2e/compare.mjs <story> [choice …]   (a choice is a button's text, a|b for the first of them on screen, or #n: rct's n-th story button)   (RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=…)
// Each step: wait until the screen has settled (SETTLE ms without a change, at most MAX ms), with SKIP=1 after Esc.
// AUTO=n: n more steps after the given choices, each a choice among those on rct's screen, picked by a seeded random
// number (SEED); choices matching EXCLUDE (a regular expression, e.g. the language switch) only when no other one
// comes within 30 s; empty fields are filled the same way in both first (text: Mira, number: 3, checkbox: left as it is).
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

let seed = Number(process.env.SEED ?? 1);
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const auto = Number(process.env.AUTO ?? 0);

async function fillFields(page) {
  for (const field of await page.locator('main input[type=text], main input[type=number], main textarea').all()) {
    if (!(await field.isVisible()) || (await field.inputValue())) continue;
    await field.fill((await field.getAttribute('type')) === 'number' ? '3' : 'Mira');
  }
}

let differences = 0;
const steps = choices.length + auto;
for (let step = 0; step <= steps; step++) {
  if (step > choices.length) {
    const exclude = process.env.EXCLUDE ? new RegExp(process.env.EXCLUDE) : null;
    let texts = [];
    for (const end = Date.now() + 30000; ;) {
      texts = [];
      for (const b of await pages.rct.locator('main .magid-common-button').all()) {
        if (await b.isVisible() && await b.isEnabled()) texts.push((await b.textContent()).trim());
      }
      const wanted = exclude ? texts.filter((t) => !exclude.test(t)) : texts;
      if (wanted.length || !exclude || Date.now() > end) { if (wanted.length) texts = wanted; break; }
      await pages.rct.waitForTimeout(500);
    }
    // the other client gets as long to show the same choice
    await pages.ang.getByRole('button', { name: texts[0], exact: true }).first().waitFor({ timeout: 30000 }).catch(() => {});
    if (texts.length === 0) { console.log(`== step ${step}: no choice left on rct's screen`); break; }
    // rather one not taken in the last four steps (a language switch would otherwise go back and forth)
    const fresh = texts.filter((t) => !choices.slice(-4).includes(t));
    const pool = fresh.length ? fresh : texts;
    choices.push(pool[Math.floor(random() * pool.length)]);
    for (const page of Object.values(pages)) await fillFields(page);
  }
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
    for (const [name, page] of Object.entries(pages)) {
      try { await page.getByRole('button', { name: choice, exact: true }).first().click({ timeout: 5000 }); }
      catch { console.log(`  [${name}] no button "${choice}"`); }
    }
  }
  const [a, b] = await Promise.all([settled(pages.rct), settled(pages.ang)]);
  const found = diff(a, b);
  differences += found.length;
  console.log(`== step ${step}${step ? ` (${choices[step - 1]})` : ''}: ${found.length ? found.length + ' differences' : 'same'}`);
  for (const line of found.slice(0, 40)) console.log('  ' + line);
}
await browser.close();
process.exit(differences ? 1 : 0);
