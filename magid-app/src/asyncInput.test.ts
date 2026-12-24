import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { STORAGE_KEYS } from '@magiden/client-core';
import { mountMagid, type MagidHandle } from './embed/mountMagid';



const SERVER = 'http://stories.test';
const session = { 'session-id': 'sess-1', 'file-request-token': 'tok-1', 'server-name': 'Magid' };

// The betting scene as the server draws it: an async input by its anchor in the description, with a new anchor at
// every draw and the field's `value` attribute as input-value.
let draws = 0;
const betting = (description: string) => {
  const anchor = `INPUT_ANCHOR_${++draws}`;
  return {
    responses: [
      session,
      {
        detached: 'by-anchor', 'text-anchor': anchor, 'element-type': 'input', 'input-type': 'text', 'input-name': 'bet',
        'input-label': 'Bet', 'input-value': '', 'input-async': 'true',
      },
      {
        menu: 'betting', 'menu-description': `${description} ${anchor}`,
        'menu-options': [{ 'command-name': 'go', 'command-description': 'Go' }],
      },
    ],
  };
};

// Answers update-symbol by drawing the betting scene again, as the server does (the description may show the bet).
const replies: string[] = [];
function fakeServer(describeBet: (bet: string) => string) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const params = new URL(url).searchParams;
    const reply = params.get('reply') ?? '';
    replies.push(reply);
    const description = reply === 'update-symbol' ? describeBet(params.get('user-input-bet') ?? '') : 'How much?';
    return new Response(JSON.stringify(betting(description)), { status: 200 });
  }));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Angular's application starts asynchronously and draws on its scheduler's turn: wait until the screen shows it.
async function until(shown: () => unknown, ms = 2000) {
  for (const start = Date.now(); !shown() && Date.now() - start < ms;) await wait(5);
}

function type(field: HTMLInputElement, text: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('an async input', () => {
  let element: HTMLElement;
  let handle: MagidHandle | undefined;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.SESSION_ID, session['session-id']);  // a story is being played
    draws = 0;
    replies.length = 0;
    element = document.createElement('section');
    document.body.appendChild(element);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    handle?.unmount();
    handle = undefined;
    element.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const typeABet = async (bet: string) => {
    handle = mountMagid(element, { baseUrl: SERVER, mode: 'app' });
    await (handle as MagidHandle & { ready: Promise<void> }).ready;
    await until(() => element.querySelector('input[name="user-input-bet"]'));
    const field = element.querySelector<HTMLInputElement>('input[name="user-input-bet"]')!;
    expect(field).not.toBeNull();  // precondition: the betting scene is on screen
    field.focus();
    type(field, bet);
    await wait(600);  // the input's debounce, and the answer
    expect(replies.at(-1)).toBe('update-symbol');  // precondition: the update was sent and answered
    return field;
  };

  it('keeps its field, the focus and what was typed when the server draws the scene again', async () => {
    fakeServer(() => 'How much?');
    const field = await typeABet('25');

    const after = element.querySelector<HTMLInputElement>('input[name="user-input-bet"]');
    expect(after).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('25');
  });

  it('keeps its field when the redrawn scene shows the value typed', async () => {
    fakeServer((bet) => `You bet ${bet}.`);
    const field = await typeABet('25');

    expect(element.textContent).toContain('You bet 25.');
    expect(element.querySelector('input[name="user-input-bet"]')).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('25');
  });
});
