// Prints the snapshot of each client after the given choices (for looking at a difference).
import { chromium } from '@playwright/test';
import { snapshot } from './snapshot.mjs';
const [base, story, ...choices] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text().slice(0, 300)));
page.on('response', async (r) => { if (process.env.NET && r.url().includes('cmd=')) { try { console.log('[net]', decodeURIComponent(r.url()).replace(/.*\?/, '').slice(0, 120), (await r.text()).slice(0, Number(process.env.NET))); } catch {} } });
await page.goto(`${base}/?server=${encodeURIComponent('http://localhost:8090')}&story=${encodeURIComponent(story)}`);
await page.waitForTimeout(4000);
for (const c of choices) {
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  await page.getByRole('button', { name: c, exact: true }).first().click();
  await page.waitForTimeout(5000);
}
for (let i = 0; i < 8; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
console.log(JSON.stringify(await snapshot(page), null, 1).slice(0, 3000));
await browser.close();
