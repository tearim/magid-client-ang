import { describe, it, expect, afterEach } from 'vitest';
import { MagidRoot } from './MagidRoot';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

describe('MagidRoot: a running command', () => {
  const magid = magidTestInstance();
  let rendered: Rendered<{ busy: boolean }>;

  afterEach(() => {
    magid.host.root.remove();
  });

  const render = (busy: boolean) => {
    rendered = withMagid(magid, '<div magidRoot [elements]="[]" [busy]="ctx().busy"></div>', [MagidRoot], { busy });
  };
  const pane = () => rendered.element.querySelector('.magid-response-pane')!;

  it('marks the pane pending and busy while a command runs', () => {
    render(true);
    expect(pane().classList.contains('magid-pending')).toBe(true);
    expect(pane().getAttribute('aria-busy')).toBe('true');
  });

  it('leaves the pane unmarked otherwise', () => {
    render(false);
    expect(pane().classList.contains('magid-pending')).toBe(false);
    expect(pane().hasAttribute('aria-busy')).toBe(false);
  });
});
