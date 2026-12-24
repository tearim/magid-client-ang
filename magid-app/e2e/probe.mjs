// A quick look at a running client: opens a URL, waits, prints the console and the story's DOM.
import { chromium } from '@playwright/test';
const [url, wait = '4000', ...clicks] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(url);
await page.waitForTimeout(Number(wait));
for (const text of clicks) {
  await page.getByRole('button', { name: text }).first().click();
  await page.waitForTimeout(Number(wait));
}
const sel = process.env.SEL || 'main';
const html = await page.evaluate((s) => document.querySelector(s)?.outerHTML ?? document.body.outerHTML, sel);
console.log(html.replace(/></g, '>\n<').slice(0, 6000));
await browser.close();
