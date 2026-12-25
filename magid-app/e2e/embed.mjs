// Two embedded Magids on one host page with aggressive CSS, in rct and in this client (done-criterion 4): neither may
// change the page or the other, and after unmount() nothing may be left: no listener on the window, the document or the
// page, no timer, no animation frame, no stream connection, no style in <head>.
//   node e2e/embed.mjs     RCT=http://localhost:5175 ANG=http://localhost:5174 SERVER=http://localhost:8090
//   A=primer/primer.xml B=<another story> ISOLATION=shadow|none
//   BUILT=http://localhost:5176  this client's dist-embed/magid-embed.js, from a static server of magid-app/ (no rct)
import { chromium } from '@playwright/test';

const CLIENTS = process.env.BUILT ? { 'ang built': process.env.BUILT }
  : { rct: process.env.RCT ?? 'http://localhost:5175', ang: process.env.ANG ?? 'http://localhost:5174' };
const ENTRY = process.env.BUILT ? '/dist-embed/magid-embed.js' : '/src/embed/index.ts';
const SERVER = process.env.SERVER ?? 'http://localhost:8090';
const STORY_A = process.env.A ?? 'primer/primer.xml';
const STORY_B = process.env.B ?? 'oasis/oasis.xml';
const ISOLATION = process.env.ISOLATION ?? 'shadow';

// embed.html's host CSS, and two places for a Magid
// rct's dev server needs React's refresh preamble, which Vite adds only to the pages it serves itself
const REACT_PREAMBLE = `<script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
  window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (type) => type; window.__vite_plugin_react_preamble_installed__ = true;</script>`;
const hostPage = (client) => `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Two Magids</title><style>
  :root { --primary-text: magenta; }
  body { margin: 0; background: #fffbe6; color: #333; font: 18px/1.5 "Comic Sans MS", cursive; }
  * { letter-spacing: 0.05em; }
  div { outline: 1px dashed #c00; }
  button { background: hotpink !important; color: #000; border-radius: 0; }
  section { height: 420px; max-width: 900px; border: 4px solid #333; margin: 1rem 0; }
</style></head><body>
  <p id="above">Text above.</p><section id="a"></section><section id="b"></section>
  <button id="host-button" type="button">A host button</button><div id="host-div">A host div</div>
  ${client === 'rct' ? REACT_PREAMBLE : ''}
  <script type="module">window.magidLib = await import('${ENTRY}'); window.magidReady = true;</script>
</body></html>`;

// What the page has running, counted from before anything is mounted
const INSTRUMENT = () => {
  const live = { listeners: new Map(), timeouts: new Map(), intervals: new Map(), frames: new Map(), streams: new Set() };
  const where = () => (new Error().stack ?? '').split('\n').slice(3, 6).map((l) => l.trim().replace(/\?[^:)]*/g, '')).join(' < ');
  const key = (t, type, fn, opts) => [t, type, fn, typeof opts === 'boolean' ? opts : !!opts?.capture];
  const listenerKey = new Map();
  const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (fn) {
      const k = key(this, type, fn, opts).join('\u0000');
      const id = `${this.constructor?.name}:${type}:${(fn.name || 'fn')}:${listenerKey.size}`;
      if (!listenerKey.has(this)) listenerKey.set(this, new Map());
      if (!listenerKey.get(this).has(k)) { listenerKey.get(this).set(k, id); live.listeners.set(id, { target: this, type, at: where() }); }
    }
    return add.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    const k = key(this, type, fn, opts).join('\u0000');
    const id = listenerKey.get(this)?.get(k);
    if (id) { live.listeners.delete(id); listenerKey.get(this).delete(k); }
    return remove.call(this, type, fn, opts);
  };
  const st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval;
  window.setTimeout = function (fn, ms, ...rest) {
    const at = where();
    const id = st.call(window, (...a) => { live.timeouts.delete(id); return typeof fn === 'function' ? fn(...a) : undefined; }, ms, ...rest);
    live.timeouts.set(id, { ms, at });
    return id;
  };
  window.clearTimeout = function (id) { live.timeouts.delete(id); return ct.call(window, id); };
  window.setInterval = function (fn, ms, ...rest) { const id = si.call(window, fn, ms, ...rest); live.intervals.set(id, { ms, at: where() }); return id; };
  window.clearInterval = function (id) { live.intervals.delete(id); return ci.call(window, id); };
  const raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame;
  window.requestAnimationFrame = function (fn) { const at = where(); const id = raf.call(window, (t) => { live.frames.delete(id); fn(t); }); live.frames.set(id, { at }); return id; };
  window.cancelAnimationFrame = function (id) { live.frames.delete(id); return caf.call(window, id); };
  for (const name of ['EventSource', 'WebSocket']) {
    const Original = window[name];
    if (!Original) continue;
    window[name] = class extends Original {
      constructor(...args) {
        super(...args);
        const entry = { name, url: String(args[0]), at: where(), socket: this };
        live.streams.add(entry);
        const close = this.close.bind(this);
        this.close = () => { live.streams.delete(entry); close(); };
        this.addEventListener('close', () => live.streams.delete(entry));
      }
    };
  }
  window.magidLive = () => ({
    // listeners on what stays: the window, the document, and nodes still in the page
    listeners: [...live.listeners.entries()].filter(([, l]) => l.target === window || l.target === document || (l.target instanceof Node && l.target.isConnected) || !(l.target instanceof Node))
      .filter(([, l]) => !(l.target instanceof WebSocket) && !(l.target instanceof EventSource))
      .map(([id, l]) => ({ id, at: l.at })),
    timeouts: [...live.timeouts.values()], intervals: [...live.intervals.values()], frames: [...live.frames.values()],
    streams: [...live.streams].filter((s) => s.socket.readyState !== 2).map(({ name, url, at }) => ({ name, url, at })),
    head: [...document.head.querySelectorAll('style, link')].map((e) => e.outerHTML.slice(0, 90)),
    bodyChildren: document.body.children.length,
    htmlAttrs: [...document.documentElement.attributes].map((a) => `${a.name}=${a.value}`).join(' '),
  });
};

const pageLooks = () => {
  const cs = (el) => getComputedStyle(el);
  return {
    bodyFont: cs(document.body).fontFamily, bodyBg: cs(document.body).backgroundColor,
    hostButton: cs(document.getElementById('host-button')).backgroundColor,
    hostDiv: cs(document.getElementById('host-div')).outlineStyle,
    above: cs(document.getElementById('above')).color,
  };
};

const inside = (id) => {
  const el = document.getElementById(id);
  const root = el.shadowRoot ?? el;
  const text = root.querySelector('main')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 60);
  const button = root.querySelector('main button');
  const narration = root.querySelector('.magid-menu-description, .magid-default-narration');
  return {
    text, buttonBg: button ? getComputedStyle(button).backgroundColor : null,
    narrationFont: narration ? getComputedStyle(narration).fontFamily : null,
    divOutline: root.querySelector('main div') ? getComputedStyle(root.querySelector('main div')).outlineStyle : null,
  };
};

const leftovers = (before, after) => {
  const extra = (a, b, keyOf) => b.filter((x) => !a.some((y) => keyOf(y) === keyOf(x)));
  return {
    listeners: extra(before.listeners, after.listeners, (l) => l.id),
    timeouts: after.timeouts.length > before.timeouts.length ? after.timeouts.slice(before.timeouts.length - after.timeouts.length) : [],
    intervals: after.intervals.length > before.intervals.length ? after.intervals : [],
    frames: after.frames.length > before.frames.length ? after.frames : [],
    streams: after.streams.length > before.streams.length ? after.streams : [],
    // the fonts stay on the page on purpose (ui/fonts.ts, copied from rct: they style nothing, another Magid may use them)
    head: extra(before.head, after.head, (h) => h).filter((h) => !h.startsWith('<style data-magid-fonts')),
    bodyChildren: after.bodyChildren - before.bodyChildren,
    htmlAttrs: before.htmlAttrs === after.htmlAttrs ? '' : `${before.htmlAttrs} → ${after.htmlAttrs}`,
  };
};

// a page fulfilled by Playwright isn't a local one to Chrome, which then blocks its requests to localhost
const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] });
let failed = false;
for (const [client, base] of Object.entries(CLIENTS)) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1100 } });
  await context.addInitScript(INSTRUMENT);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${client}] pageerror`, e.message));
  if (process.env.NET) page.on('requestfailed', (r) => console.log(`[${client}] failed`, r.url().slice(0, 140), r.failure()?.errorText));
  if (process.env.NET) page.on('console', (m) => console.log(`[${client}] console`, m.type(), m.text().slice(0, 200)));
  await page.route(`${base}/__two-magids.html`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(client) }));
  await page.goto(`${base}/__two-magids.html`);
  await page.waitForFunction(() => window.magidReady);
  await page.waitForTimeout(1500);  // the dev server's own client settles
  const looksBefore = await page.evaluate(pageLooks);
  const before = await page.evaluate(() => window.magidLive());

  await page.evaluate(({ SERVER, STORY_A, ISOLATION }) => {
    window.magidA = window.magidLib.mountMagid(document.getElementById('a'), { baseUrl: SERVER, story: STORY_A, isolation: ISOLATION, storagePrefix: 'magid-a.' });
  }, { SERVER, STORY_A, ISOLATION });
  await page.waitForTimeout(3000);
  const aAlone = await page.evaluate(inside, 'a');
  await page.evaluate(({ SERVER, STORY_B, ISOLATION }) => {
    window.magidB = window.magidLib.mountMagid(document.getElementById('b'), { baseUrl: SERVER, story: STORY_B, isolation: ISOLATION, storagePrefix: 'magid-b.' });
  }, { SERVER, STORY_B, ISOLATION });
  await page.waitForTimeout(4000);
  const a = await page.evaluate(inside, 'a');
  const b = await page.evaluate(inside, 'b');
  const looksWith = await page.evaluate(pageLooks);

  await page.evaluate(() => { window.magidA.unmount(); window.magidB.unmount(); });
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => window.magidLive());
  const looksAfter = await page.evaluate(pageLooks);

  const problems = [];
  if (!a.text || !b.text) problems.push(`a story is missing: A ${JSON.stringify(a.text)} B ${JSON.stringify(b.text)}`);
  if (JSON.stringify(aAlone.narrationFont) !== JSON.stringify(a.narrationFont)) problems.push(`B changed A's narration font: ${aAlone.narrationFont} → ${a.narrationFont}`);
  // isolation 'none' keeps only the story's CSS in its place; the page's CSS reaches Magid then (rct's EMBEDDING-PLAN.md)
  for (const [name, x] of ISOLATION === 'shadow' ? [['A', a], ['B', b]] : []) {
    if (x.buttonBg === 'rgb(255, 105, 180)') problems.push(`the page's button CSS reached ${name}`);
    if (x.divOutline === 'dashed') problems.push(`the page's div CSS reached ${name}`);
  }
  if (JSON.stringify(looksBefore) !== JSON.stringify(looksWith)) problems.push(`the page changed with the Magids: ${JSON.stringify(looksBefore)} → ${JSON.stringify(looksWith)}`);
  if (JSON.stringify(looksBefore) !== JSON.stringify(looksAfter)) problems.push(`the page changed after unmount: ${JSON.stringify(looksAfter)}`);
  const left = leftovers(before, after);
  for (const [kind, items] of Object.entries(left)) {
    if (Array.isArray(items) ? items.length : items) problems.push(`left after unmount: ${kind} ${JSON.stringify(items, null, 1).slice(0, 900)}`);
  }
  console.log(`${client} (${ISOLATION}): A "${a.text}" | B "${b.text}"`);
  console.log(problems.length ? problems.map((p) => `   ✗ ${p}`).join('\n') : '   ✓ neither touches the page or the other; nothing left after unmount');
  if (problems.length && client.startsWith('ang')) failed = true;
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
