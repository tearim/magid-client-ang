import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DetachedElementResponse, MenuResponse } from '@magiden/client-core';
import { MenuScene } from './MenuScene';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

function input(fields: Partial<DetachedElementResponse>): DetachedElementResponse {
  return { detached: 'by-anchor', 'element-type': 'input', 'input-name': 'msg', 'input-type': 'text', 'text-anchor': 'A1', ...fields };
}

// rct renders an InputElement on its own; here a component is placed by DetachedElement (which also decides that an
// unknown input-type draws nothing), so these tests place the input where it goes: at its anchor in a menu.
const menuWith = (field: DetachedElementResponse) =>
  ({ 'menu-name': 'inn', 'menu-description': 'Write: A1', 'menu-options': [], 'detached-elements': [field] }) as MenuResponse;

describe('InputElement', () => {
  let magid: ReturnType<typeof magidTestInstance>;
  let rendered: Rendered<{ data: MenuResponse }> | undefined;

  beforeEach(() => {
    localStorage.clear();
    magid = magidTestInstance();
    rendered = undefined;
  });

  afterEach(() => {
    magid.dispose();
    magid.host.root.remove();
  });

  const render = (data: DetachedElementResponse) => {
    if (rendered) {
      rendered.ctx.set({ data: menuWith(data) });
      rendered.tick();
      return;
    }
    rendered = withMagid(magid, '<div magidMenuScene [data]="ctx().data"></div>', [MenuScene], { data: menuWith(data) });
  };
  const container = () => rendered!.element;

  it('renders a text-area as a textarea named for the reply', () => {
    render(input({ 'input-type': 'text-area' }));

    const area = container().querySelector('textarea');
    expect(area?.name).toBe('user-input-msg');
  });

  it('a text-area keeps what the player types in the user inputs', () => {
    render(input({ 'input-type': 'text-area' }));
    const area = container().querySelector('textarea')!;

    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setValue.call(area, 'line one\nline two');
    area.dispatchEvent(new Event('input', { bubbles: true }));
    rendered!.tick();

    expect(magid.store.getState().userInputs.msg).toBe('line one\nline two');
  });

  it("takes the input's class", () => {
    render(input({ class: 'wide' }));

    expect(container().querySelector('input')?.className).toBe('magid-input-element wide');
  });

  it("takes the input's css", () => {
    render(input({ css: 'width: 300px' }));

    expect(container().querySelector('input')?.style.width).toBe('300px');
  });

  it('an input whose type becomes unknown renders nothing', () => {
    render(input({ 'input-type': 'text' }));

    render(input({ 'input-type': 'date' }));

    expect(container().querySelector('.magid-input-wrapper')).toBeNull();
  });

  it('an input whose type becomes known is rendered', () => {
    render(input({ 'input-type': 'date' }));

    render(input({ 'input-type': 'text' }));

    expect(container().querySelector('input')?.name).toBe('user-input-msg');
  });
});
