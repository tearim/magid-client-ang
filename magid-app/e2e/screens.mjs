// Screenshots of rct and this client side by side (done-criterion 5): light and dark, at 390, 820, 1440 and 3440 px,
// on three screens (the server lobby, the primer's first scene, the Options). For each pair it counts the pixels that
// differ (compared in Chromium on a canvas; no image library) and writes the two shots and one picture of both.
//   node e2e/screens.mjs [outDir]   RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=http://localhost:8090
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'screens';
mkdirSync(out, { recursive: true });
const CLIENTS = { rct: process.env.RCT ?? 'http://localhost:5175', ang: process.env.ANG ?? 'http://localhost:5174' };
const SERVER = process.env.SERVER ?? 'http://localhost:8090';
const WIDTHS = (process.env.WIDTHS ?? '390,820,1440,3440').split(',').map(Number);
const THEMES = ['light', 'dark'];

const SCREENS = {
  lobby: { url: '', act: async () => {} },
  primer: { url: `&story=${encodeURIComponent('primer/primer.xml')}`, act: async () => {} },
  // O: the Options button is hidden in reading mode (a phone's start)
  options: { url: '', act: async (page) => { await page.keyboard.press('o'); } },
};

const browser = await chromium.launch();
const rows = [];
for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const [screen, { url, act }] of Object.entries(SCREENS)) {
      const shots = {};
      for (const [client, base] of Object.entries(CLIENTS)) {
        const context = await browser.newContext({ viewport: { width, height: width <= 390 ? 844 : width <= 820 ? 1180 : width >= 3440 ? 1440 : 900 }, reducedMotion: 'reduce' });
        // the menu as a big screen has it, so that all widths show the same states
        await context.addInitScript(([theme]) => { localStorage.setItem('magid-theme', theme); localStorage.setItem('magid-menu-hint', 'true'); }, [theme]);
        const page = await context.newPage();
        await page.goto(`${base}/?server=${encodeURIComponent(SERVER)}${url}`);
        await page.waitForTimeout(2500);
        // the typewriter out of the way: the whole text, as when it has finished
        for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
        await act(page);
        await page.waitForTimeout(800);
        await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
        await page.mouse.move(0, 0);
        await page.waitForTimeout(300);
        shots[client] = await page.screenshot();
        await context.close();
      }
      const name = `${screen}-${width}-${theme}`;
      writeFileSync(join(out, `${name}-rct.png`), shots.rct);
      writeFileSync(join(out, `${name}-ang.png`), shots.ang);
      // compare and put both side by side, in a page of its own
      const page = await browser.newPage();
      const result = await page.evaluate(async ([a, b]) => {
        const load = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.src = src; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
        const pixels = (img) => { const c = new OffscreenCanvas(w, h); const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
        const pa = pixels(ia), pb = pixels(ib);
        let differ = 0;
        const mask = new OffscreenCanvas(w, h), mx = mask.getContext('2d'), md = mx.createImageData(w, h);
        for (let i = 0; i < pa.length; i += 4) {
          const d = Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]);
          if (d > 24) { differ++; md.data[i] = 255; md.data[i + 3] = 255; }
        }
        mx.putImageData(md, 0, 0);
        const gap = 16, both = new OffscreenCanvas(w * 3 + gap * 2, h), bx = both.getContext('2d');
        bx.fillStyle = '#888'; bx.fillRect(0, 0, both.width, h);
        bx.drawImage(ia, 0, 0); bx.drawImage(ib, w + gap, 0); bx.drawImage(ib, 2 * (w + gap), 0);
        bx.globalAlpha = 0.85; bx.drawImage(mask, 2 * (w + gap), 0);
        const blob = await both.convertToBlob({ type: 'image/png' });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return { differ, total: w * h, both: btoa(bin) };
      }, [`data:image/png;base64,${shots.rct.toString('base64')}`, `data:image/png;base64,${shots.ang.toString('base64')}`]);
      await page.close();
      writeFileSync(join(out, `${name}-both.png`), Buffer.from(result.both, 'base64'));
      const share = (100 * result.differ / result.total).toFixed(2);
      rows.push(`${name.padEnd(24)} ${String(result.differ).padStart(9)} px differ (${share} %)`);
      console.log(rows[rows.length - 1]);
    }
  }
}
writeFileSync(join(out, 'summary.txt'), rows.join('\n') + '\n');
await browser.close();
