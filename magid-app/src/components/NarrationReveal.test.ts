import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ParsedElement } from '@magiden/client-core';
import { MagidRoot } from './MagidRoot';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

const narration = (text: string, extra: object = {}): ParsedElement => ({ type: 'narration', data: { text, ...extra } });

// rct renders a deferred NarrationText on its own; here the wait is MagidRoot's (*magidDefer), so these tests render
// a MagidRoot with the one narration.
describe('narrations take their turn', () => {
  const instance = magidTestInstance();
  let rendered: Rendered<{ elements: ParsedElement[] }>;
  const texts = () => Array.from(rendered.element.querySelectorAll('.magid-default-narration')).map((n) => n.textContent);
  const pass = (ms: number) => { vi.advanceTimersByTime(ms); rendered.tick(); };
  const render = (elements: ParsedElement[]) => {
    rendered = withMagid(instance, '<div magidRoot [elements]="ctx().elements"></div>', [MagidRoot], { elements });
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    instance.host.root.remove();
    vi.useRealTimers();
  });

  it('shows a deferred narration when its wait is over', () => {
    render([narration('Later.', { defer: '500' })]);
    expect(texts()).toEqual([]);

    pass(499);
    expect(texts()).toEqual([]);

    pass(1);
    expect(texts()).toEqual(['Later.']);
  });

  it('makes a deferred narration wait again when its text changes', () => {
    render([narration('Later.', { defer: '500' })]);
    pass(500);
    expect(texts(), 'precondition: the first text is shown').toEqual(['Later.']);

    rendered.ctx.set({ elements: [narration('Much later.', { defer: '500' })] });
    rendered.tick();
    expect(texts()).toEqual([]);

    pass(500);
    expect(texts()).toEqual(['Much later.']);
  });

  it('reveals a typed narration only after the one before it is typed out', () => {
    render([
      narration('One.', { class: 'type-by-letter-10' }),
      narration('Two.'),
      narration('Three.'),
    ]);
    pass(15);
    expect(texts()).toHaveLength(1);
    expect(texts()[0], 'precondition: the first narration is being typed').not.toBe('One.');

    pass(1000);

    expect(texts()).toEqual(['One.', 'Two.', 'Three.']);
  });

  it('shows a deferred narration by its own clock, outside the turns', () => {
    render([
      narration('One.', { class: 'type-by-letter-100' }),
      narration('Aside.', { defer: '50' }),
      narration('Two.'),
    ]);

    pass(60);
    expect(texts().at(-1)).toBe('Aside.');
    expect(texts()).not.toContain('Two.');

    pass(2000);
    expect(texts()).toEqual(['One.', 'Aside.', 'Two.']);
  });
});
