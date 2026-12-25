import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { STORAGE_KEYS } from '@magiden/client-core';
import { mountMagid, type MagidHandle } from './embed/mountMagid';
import type { MagidMountOptions } from './embed/options';

// A scene whose description says "broken" throws while it renders (rct makes MenuScene throw; an Angular component
// can't be swapped for a function, so here the description's preparation, which MenuScene runs, throws).
vi.mock('@magiden/client-core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@magiden/client-core')>();
  return {
    ...original,
    prepareDisplayText: (...args: Parameters<typeof original.prepareDisplayText>) => {
      if (args[0].includes('broken')) throw new Error('the scene broke');
      return original.prepareDisplayText(...args);
    },
  };
});

const SERVER = 'http://stories.test';
const session = { 'session-id': 'sess-1', 'file-request-token': 'tok-1', 'server-name': 'Magid' };
const sceneSaying = (text: string) =>
  ({ menu: 'inn', 'menu-description': text, 'menu-options': [{ 'command-name': 'go', 'command-description': 'Go' }] });

// Answers every command with the scene `scenes.next` says, and counts the scenes asked for.
const scenes = { next: '', asked: 0 };
function fakeServer() {
  vi.stubGlobal('fetch', vi.fn(async () => {
    scenes.asked++;
    return new Response(JSON.stringify({ responses: [session, sceneSaying(scenes.next)] }), { status: 200 });
  }));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Angular's application starts asynchronously and draws on its scheduler's turn: wait until the screen shows the
// scene or its error line (with other test files running beside it, that may take a while).
async function until(shown: () => unknown, ms = 3000) {
  for (const end = Date.now() + ms; !shown() && Date.now() < end;) await wait(10);
}

describe('an exception in the story', () => {
  let element: HTMLElement;
  let handle: MagidHandle | undefined;

  const button = (label: string) =>
    Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as
      HTMLButtonElement | undefined;
  const mount = async (options: MagidMountOptions) => {
    handle = mountMagid(element, { baseUrl: SERVER, ...options });
    await (handle as MagidHandle & { ready: Promise<void> }).ready;
    await until(() => element.querySelector('.magid-story-error'));  // each scene here breaks first
  };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.SESSION_ID, session['session-id']);  // a story is being played
    scenes.next = 'A broken scene.';
    scenes.asked = 0;
    element = document.createElement('section');
    document.body.appendChild(element);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    handle?.unmount();
    handle = undefined;
    element.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows an error line in place of the scene and keeps the header', async () => {
    fakeServer();
    await mount({ mode: 'app' });

    const error = element.querySelector('[role="alert"].magid-story-error');
    expect(error?.textContent).toContain('the scene broke');
    expect(element.querySelector('header')).not.toBeNull();
    expect(button('End session')).toBeDefined();
  });

  it('shows the scene again on request, and the next scene in place of the error line', async () => {
    fakeServer();
    await mount({ mode: 'app' });
    expect(element.querySelector('.magid-story-error')).not.toBeNull();  // precondition: the scene broke

    scenes.next = 'You are at the inn.';
    const asked = scenes.asked;
    button('Show the scene again')!.click();
    await until(() => element.textContent?.includes('You are at the inn.'));

    expect(scenes.asked).toBe(asked + 1);
    expect(element.querySelector('.magid-story-error')).toBeNull();
    expect(element.textContent).toContain('You are at the inn.');
  });

  it('keeps an embedded Magid mounted', async () => {
    fakeServer();
    await mount({ isolation: 'none' });

    expect(element.querySelector('.magid-story-error')?.textContent).toContain('the scene broke');
    expect(button('Show the scene again')).toBeDefined();
  });
});
