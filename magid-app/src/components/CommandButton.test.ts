import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CommandResponse } from '@magiden/client-core';
import { CommandButton } from './CommandButton';
import { MagidDefer, deferMsOf } from '../lib/defer';
import { PREF_KEYS } from '../prefs/prefHelper';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

const W = { key: 'w', ctrl: false, alt: false, shift: false, label: 'W', aria: 'W' };
const UP = { key: 'ArrowUp', ctrl: false, alt: false, shift: false, label: 'ArrowUp', aria: 'ArrowUp' };
const M = { key: 'm', ctrl: false, alt: false, shift: false, label: 'M', aria: 'M' };

function command(fields: Record<string, unknown> = {}): CommandResponse {
  return { 'command-name': 'north', 'command-description': 'Go north', 'command-hotkeys': [W, UP], ...fields } as CommandResponse;
}

// As MenuScene and MagidRoot place a choice: after its command-defer (rct: inside CommandButton).
const TEMPLATE = `
  @if (ctx().shown) {
    @for (data of ctx().commands; track $index) {
      <button *magidDefer="ctx().defer(data)" magidCommandButton [data]="data" (send)="ctx().onClick($event)"></button>
    }
  }`;

describe('CommandButton: hotkeys', () => {
  let magid: ReturnType<typeof magidTestInstance>;
  let onClick: ReturnType<typeof vi.fn<(cmd: string) => void>>;
  let rendered: Rendered<{
    shown: boolean; commands: CommandResponse[]; onClick: (cmd: string) => void; defer: (d: CommandResponse) => number;
  }>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    magid = magidTestInstance();
    onClick = vi.fn<(cmd: string) => void>();
  });

  afterEach(() => {
    magid.dispose();
    magid.host.root.remove();
    vi.useRealTimers();
  });

  const render = (...commands: CommandResponse[]) => {
    rendered = withMagid(magid, TEMPLATE, [CommandButton, MagidDefer],
      { shown: true, commands, onClick, defer: (d: CommandResponse) => deferMsOf(d['command-defer']) });
  };

  function press(init: KeyboardEventInit, target: EventTarget = magid.host.keyTarget): KeyboardEvent {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(e);
    rendered.tick();
    return e;
  }

  const button = () => rendered.element.querySelector('button');

  it('picks the choice with its hotkey', () => {
    render(command());
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).toHaveBeenCalledWith('north');
  });

  it('picks the choice with its second hotkey', () => {
    render(command());
    press({ key: 'ArrowUp', code: 'ArrowUp' });
    expect(onClick).toHaveBeenCalledWith('north');
  });

  it('marks the key event as handled', () => {
    render(command());
    expect(press({ key: 'w', code: 'KeyW' }).defaultPrevented).toBe(true);
  });

  it('another key does not pick it', () => {
    render(command());
    press({ key: 's', code: 'KeyS' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('names its hotkeys in aria-keyshortcuts and its tooltip', () => {
    render(command());
    expect(button()?.getAttribute('aria-keyshortcuts')).toBe('W ArrowUp');
    expect(button()?.getAttribute('title')).toBe('Key: W or ArrowUp');
  });

  it('a choice without hotkeys has neither attribute', () => {
    render(command({ 'command-hotkeys': undefined }));
    expect(button()?.hasAttribute('aria-keyshortcuts')).toBe(false);
    expect(button()?.hasAttribute('title')).toBe(false);
  });

  it('a deferred choice takes its hotkey only once it is shown', () => {
    render(command({ 'command-defer': '500' }));
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).not.toHaveBeenCalled(); // precondition: still deferred

    vi.advanceTimersByTime(500);
    rendered.tick();
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).toHaveBeenCalledWith('north');
  });

  it('does nothing while a request runs', () => {
    render(command());
    magid.store.setState({ isLoading: true });
    rendered.tick();
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does nothing when the shortcuts are switched off in Options', () => {
    magid.prefs.set(PREF_KEYS.SHORTCUTS, 'false');
    render(command());
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does nothing when the story hotkeys are switched off in Options', () => {
    magid.prefs.set(PREF_KEYS.STORY_HOTKEYS, 'false');
    render(command());
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does nothing while the player types in a field', () => {
    const input = document.createElement('input');
    (magid.host.keyTarget as HTMLElement).appendChild(input);
    render(command());
    press({ key: 'w', code: 'KeyW' }, input);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('stops listening once it is gone', () => {
    render(command());
    rendered.ctx.update((c) => ({ ...c, shown: false }));
    rendered.tick();
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it("a story's M is handled before the client's M", () => {
    render(command({ 'command-hotkeys': [M] }));
    const e = press({ key: 'm', code: 'KeyM' });
    expect(onClick).toHaveBeenCalledWith('north');
    expect(e.defaultPrevented).toBe(true); // the client's shortcuts leave a handled event alone
  });

  it("Alt+M stays the client's", () => {
    render(command({ 'command-hotkeys': [{ ...M, alt: true }] }));
    press({ key: 'm', code: 'KeyM', altKey: true });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('of two choices with one hotkey, only one is picked', () => {
    render(command({ 'command-name': 'a' }), command({ 'command-name': 'b' }));
    press({ key: 'w', code: 'KeyW' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

