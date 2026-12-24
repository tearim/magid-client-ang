import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { MenuResponse } from '@magiden/client-core';
import { MenuScene } from './MenuScene';
import { PREF_KEYS } from '../prefs/prefHelper';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

const appended = { detached: 'append', 'element-type': 'input', 'input-name': 'name', 'input-label': 'Your name' };

function menu(description: string): MenuResponse {
  return {
    'menu-name': 'inn',
    'menu-description': description,
    'menu-options': [{ 'command-name': 'go', 'command-description': 'Go' }],
    'detached-elements': [appended],
  } as MenuResponse;
}

describe('MenuScene: append elements', () => {
  let magid: ReturnType<typeof magidTestInstance>;
  let rendered: Rendered<{ data: MenuResponse }>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    magid = magidTestInstance();
  });

  afterEach(() => {
    magid.dispose();
    magid.host.root.remove();
    vi.useRealTimers();
  });

  const render = (data: MenuResponse) => {
    rendered = withMagid(magid, '<div magidMenuScene [data]="ctx().data"></div>', [MenuScene], { data });
  };
  const input = () => rendered.element.querySelector('input');

  it('shows an append element once a description with DCSTP_ markers has been typed', () => {
    render(menu('You enter. DCSTP_300@ The fire is warm.'));
    expect(input()).toBeNull(); // precondition: still typing

    vi.advanceTimersByTime(1000);
    rendered.tick();

    expect(rendered.element.textContent).toContain('The fire is warm.');
    expect(input()).not.toBeNull();
  });

  it('shows an append element at once when text timelines are skipped', () => {
    magid.prefs.set(PREF_KEYS.NARRATION_IGNORE_TEXT_TL, 'true');
    render(menu('You enter. DCSTP_300@ The fire is warm.'));

    expect(rendered.element.textContent).not.toContain('DCSTP_');
    expect(input()).not.toBeNull();
  });

  it('shows an append element at once for a description without markers', () => {
    render(menu('You enter.'));
    expect(input()).not.toBeNull();
  });
});
