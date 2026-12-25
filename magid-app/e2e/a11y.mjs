// Keyboard and automatic accessibility check in rct and this client (done-criterion 6). axe-core (WCAG 2.x A/AA rules)
// on the welcome page, the server lobby, the primer's scene, the Options and Server Stats, and the primer played with
// the keyboard alone (Tab, Enter, typing, O and Esc).
//   node e2e/a11y.mjs     RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=http://localhost:8090
import { chromium } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf-8');
const CLIENTS = { rct: process.env.RCT ?? 'http://localhost:5175', ang: process.env.ANG ?? 'http://localhost:5174' };
const SERVER = process.env.SERVER ?? 'http://localhost:8090';
const THEMES = (process.env.THEMES ?? 'light,dark').split(',');

async function axe(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
    return result.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help,
      nodes: v.nodes.map((n) => `${n.target.join(' ')}${n.any[0]?.data?.contrastRatio ? ` (${n.any[0].data.contrastRatio}:1, ${n.any[0].data.fgColor} on ${n.any[0].data.bgColor})` : ''}`) }));
  });
}

const visit = async (browser, base, theme, path, act) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(([theme]) => localStorage.setItem('magid-theme', theme), [theme]);
  const page = await context.newPage();
  await page.goto(`${base}/?server=${encodeURIComponent(SERVER)}${path}`);
  await page.waitForTimeout(2500);
  // Esc skips the typing of a story's text (and with nothing to skip, collapses the menu: only where a story types)
  if (path.includes('story=')) for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
  if (act) { await act(page); await page.waitForTimeout(1200); }
  return { page, context };
};

const SCREENS = {
  lobby: ['', null],
  welcome: ['', async (page) => { await page.getByRole('button', { name: 'Disconnect' }).click(); await page.getByRole('button', { name: 'Yes' }).click(); }],
  primer: [`&story=${encodeURIComponent('primer/primer.xml')}`, null],
  options: ['', async (page) => { await page.keyboard.press('o'); }],
  stats: ['', async (page) => { await page.keyboard.press('o'); await page.waitForTimeout(300); await page.getByRole('button', { name: 'Server Stats' }).click(); }],
};

const browser = await chromium.launch();
const report = {};
for (const theme of THEMES) {
  for (const [screen, [path, act]] of Object.entries(SCREENS)) {
    for (const [client, base] of Object.entries(CLIENTS)) {
      const { page, context } = await visit(browser, base, theme, path, act);
      const found = await axe(page);
      report[`${screen} ${theme} ${client}`] = found;
      await context.close();
    }
    const a = report[`${screen} ${theme} rct`], b = report[`${screen} ${theme} ang`];
    const fmt = (list) => list.map((v) => `${v.id} ×${v.nodes.length}`).join(', ') || 'none';
    console.log(`${screen} (${theme}): rct ${fmt(a)} | ang ${fmt(b)}`);
    for (const v of b) for (const n of v.nodes.slice(0, 4)) console.log(`     ang ${v.id}: ${n}`);
  }
}

// The primer with the keyboard alone
for (const [client, base] of Object.entries(CLIENTS)) {
  const { page, context } = await visit(browser, base, 'light', '', null);
  const steps = [];
  const tabTo = async (pattern, max = 40) => {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      const name = await page.evaluate(() => { const a = document.activeElement; return (a?.getAttribute('aria-label') || a?.textContent || '').trim(); });
      if (pattern.test(name)) return name;
    }
    return null;
  };
  // the primer ("The Lantern on the Hill"), wherever it is in the lobby's list
  const begin = await tabTo(/^Begin The Lantern/, 80);
  steps.push(`primer's Begin by Tab: ${begin ?? 'not reached'}`);
  if (begin) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
    for (let i = 0; i < 30 && !(await page.evaluate(() => document.activeElement?.tagName === 'INPUT')); i++) await page.keyboard.press('Tab');
    steps.push(`field by Tab: ${await page.evaluate(() => document.activeElement?.tagName === 'INPUT') ? 'reached' : 'not reached'}`);
    await page.keyboard.type('Mira');
    steps.push(`typed: ${await page.evaluate(() => document.activeElement?.value)}`);
    steps.push(`choice by Tab: ${await tabTo(/^I'll go/)}`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
    steps.push(`next scene: ${(await page.locator('main').textContent()).replace(/\s+/g, ' ').trim().slice(0, 70)}`);
    const choice = await tabTo(/^(Cut across|Follow)/);
    steps.push(`choice by Tab: ${choice}`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
    steps.push(`then: ${(await page.locator('main').textContent()).replace(/\s+/g, ' ').trim().slice(0, 70)}`);
    await page.keyboard.press('o');
    await page.waitForTimeout(400);
    steps.push(`O opens the Options: ${await page.locator('[role=dialog]').count() === 1}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    steps.push(`Esc closes them: ${await page.locator('[role=dialog]').count() === 0}`);
    // the focus is visible where it is (a focus ring or outline)
    const ring = await page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return 'on the page'; const s = getComputedStyle(a); return `${a.tagName} outline ${s.outlineStyle} ${s.outlineWidth}, box-shadow ${s.boxShadow === 'none' ? 'none' : 'yes'}`; });
    steps.push(`focus shown: ${ring}`);
  }
  console.log(`keyboard ${client}:\n   ${steps.join('\n   ')}`);
  await context.close();
}
await browser.close();
