import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from '../test/act';
import { STORAGE_KEYS } from '@magiden/client-core';
import { getPlatform } from '@angular/core';
import { mountMagid, type MagidHandle } from './mountMagid';

const SERVER = 'http://stories.test';
const session = { 'session-id': 'sess-1', 'file-request-token': 'tok-1', 'server-name': 'Magid' };
const menu = { menu: 'inn', 'menu-description': 'You are at the inn.', 'menu-options': [{ 'command-name': 'go', 'command-description': 'Go' }] };

// Answers the session start with a session and a menu, and records the requests. `access` is what the server says
// about the caller (access-level, allowed-categories); an older server says nothing.
function fakeServer(access: object = {}) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify({ responses: [{ ...session, ...access }, menu] }), { status: 200 });
  }));
  return urls;
}

const resetButton = (root: ParentNode) =>
  Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes('Restart story'));

async function mount(element: HTMLElement, options: Parameters<typeof mountMagid>[1]): Promise<MagidHandle> {
  let handle!: MagidHandle;
  await act(async () => { handle = mountMagid(element, { baseUrl: SERVER, ...options }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return handle;
}

describe('mountMagid', () => {
  let element: HTMLElement;
  let handle: MagidHandle | undefined;

  beforeEach(() => {
    localStorage.clear();
    element = document.createElement('section');
    document.body.appendChild(element);
  });

  afterEach(async () => {
    await act(() => handle?.unmount());
    handle = undefined;
    element.remove();
    vi.unstubAllGlobals();
  });

  it('renders an embedded story into a shadow root of the element, with no page chrome', async () => {
    fakeServer();
    handle = await mount(element, {});

    const shadow = element.shadowRoot;
    expect(shadow).not.toBeNull();
    expect(element.childNodes).toHaveLength(0);
    expect(shadow!.querySelector('.magid-app-root.magid-embedded')).not.toBeNull();
    expect(shadow!.textContent).toContain('You are at the inn.');
    expect(shadow!.querySelector('header')).toBeNull();
  });

  it('declares the Magid fonts on the page, once, where a shadow root can use them', async () => {
    fakeServer();
    handle = await mount(element, {});
    await act(() => handle!.unmount());
    handle = await mount(element, {});

    expect(document.head.querySelectorAll('style[data-magid-fonts]')).toHaveLength(1);
    expect(element.shadowRoot!.querySelector('style[data-magid-fonts]')).toBeNull();
  });

  // not in rct: Angular's page-wide platform goes with the last Magid, and the next Magid starts one of its own
  it('keeps Angular’s platform while a Magid is mounted and leaves none after the last unmount', async () => {
    fakeServer();
    const other = document.body.appendChild(document.createElement('section'));
    const first = await mount(other, { storagePrefix: 'magid-other.' });
    handle = await mount(element, {});
    await act(() => first.unmount());
    other.remove();

    expect(getPlatform()).not.toBeNull();
    expect(element.shadowRoot!.textContent).toContain('You are at the inn.');
    await act(() => handle!.unmount());
    handle = undefined;
    expect(getPlatform()).toBeNull();
  });

  // not in rct
  it('plays a story in a Magid mounted after the last one was unmounted', async () => {
    fakeServer();
    await act(() => mountMagid(element, { baseUrl: SERVER }).unmount());
    handle = await mount(element, {});

    expect(element.shadowRoot!.textContent).toContain('You are at the inn.');
  });

  it('keeps an embedded instance’s storage under its prefix', async () => {
    fakeServer();
    handle = await mount(element, {});

    expect(localStorage.getItem(`magid.${STORAGE_KEYS.SESSION_ID}`)).toBe('sess-1');
    expect(localStorage.getItem(STORAGE_KEYS.SESSION_ID)).toBeNull();
  });

  it('loads the given story for a new session only', async () => {
    const urls = fakeServer();
    handle = await mount(element, { story: 'oasis/oasis.xml' });
    const commands = () => urls.map((u) => new URL(u).searchParams.get('cmd'));
    expect(commands()).toEqual(['', 'set-xml', '']);

    await act(() => handle!.unmount());
    urls.length = 0;
    handle = await mount(element, { story: 'oasis/oasis.xml' });
    expect(commands()).toEqual(['']);
  });

  it('plays the server’s own story when the server doesn’t let the player choose', async () => {
    const urls = fakeServer({ 'access-level': 'anon', 'allowed-categories': ['start-session', 'play'] });
    handle = await mount(element, { story: 'oasis/oasis.xml' });
    const commands = urls.map((u) => new URL(u).searchParams.get('cmd'));

    expect(commands).toEqual(['']);
    expect(element.shadowRoot?.textContent).toContain('You are at the inn.');
  });

  it('scopes to the element instead of a shadow root with isolation none', async () => {
    fakeServer();
    handle = await mount(element, { isolation: 'none' });

    expect(element.shadowRoot).toBeNull();
    expect(element.getAttribute('data-magid-mount')).not.toBeNull();
    expect(element.querySelector('.magid-app-root')?.textContent).toContain('You are at the inn.');
  });

  it('removes what it added when unmounted', async () => {
    fakeServer();
    handle = await mount(element, { isolation: 'none' });

    await act(() => handle!.unmount());
    handle = undefined;

    expect(element.childNodes).toHaveLength(0);
    expect(element.hasAttribute('data-magid-mount')).toBe(false);
  });

  it('runs the full app with its chrome and unprefixed storage', async () => {
    fakeServer();
    handle = await mount(element, { mode: 'app' });

    expect(element.shadowRoot).toBeNull();
    expect(element.querySelector('header')).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.SESSION_ID)).toBe('sess-1');
  });

  it('hides the reset button when the caller may not restart', async () => {
    fakeServer({ 'access-level': 'anon', 'allowed-categories': ['start-session', 'play', 'info'] });
    handle = await mount(element, { mode: 'app' });

    expect(element.querySelector('header')).not.toBeNull();  // precondition: the app's chrome is there
    expect(resetButton(element)).toBeUndefined();
  });

  it('shows the reset button when the caller may restart', async () => {
    fakeServer({ 'access-level': 'user', 'allowed-categories': ['start-session', 'play', 'restart'] });
    handle = await mount(element, { mode: 'app' });

    expect(resetButton(element)).toBeDefined();
  });

  it('shows the reset button when the server announces no categories (an older server)', async () => {
    localStorage.setItem(STORAGE_KEYS.SESSION_ID, 'sess-1');  // a story is being played
    fakeServer();
    handle = await mount(element, { mode: 'app' });

    expect(resetButton(element)).toBeDefined();
  });
});
