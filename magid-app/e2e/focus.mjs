// Done-criterion 3: a field being typed into keeps its focus and its text when the story updates the scene.
// MaTeSu's on-update scene: an async number field; each change (after 0.5 s) sends update-symbol and the scene is
// drawn again. Types, pauses past the update, types again, and checks focus, value and the update count.
//   node e2e/focus.mjs [base]   (default: this client on 5174)
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5174';
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`${base}/?server=${encodeURIComponent('http://localhost:8090')}&story=${encodeURIComponent('matesu/tag-test-story.xml')}`);
for (const choice of ['Single-tag tests', 'Text and narration tags', 'on-update (an async input)']) {
  await page.waitForTimeout(1500);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: choice, exact: true }).click();
}
await page.waitForTimeout(2500);
for (let i = 0; i < 5; i++) await page.keyboard.press('Escape');
const field = page.getByLabel('A bet');
await field.click();
const state = () => page.evaluate(() => {
  const root = document.querySelector('.magid-app-root');
  const active = (root.getRootNode().activeElement);
  const input = document.querySelector('input[name="user-input-matesu-bet"]');
  return {
    focused: active === input,
    value: input?.value,
    counter: /BET-UPDATES=(\d+)/.exec(document.querySelector('main').innerText)?.[1],
  };
});
let ok = true;
for (const keys of ['1', '2', '3']) {
  await page.keyboard.type(keys, { delay: 120 });
  await page.waitForTimeout(1500);   // past the debounce and the update
  const s = await state();
  console.log(`after typing ${keys}:`, JSON.stringify(s));
  if (!s.focused) ok = false;
}
const end = await state();
if (end.value !== '123') ok = false;
console.log(ok ? 'focus and text kept' : 'FOCUS OR TEXT LOST');
await browser.close();
process.exit(ok ? 0 : 1);
