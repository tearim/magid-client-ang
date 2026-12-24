import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Component, input } from '@angular/core';
import { useTypewriter } from './useTypewriter';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

const BY_LETTER = { typeEachLetter: true, typeElementMs: 10 };

@Component({ selector: 'p[typed]', template: '{{ shown() }}' })
class Typed {
  readonly raw = input.required<string>();
  readonly skip = input(false);
  readonly typing = input(true);
  protected readonly shown = useTypewriter(() => this.raw(), () => this.skip(), () => (this.typing() ? BY_LETTER : undefined));
}

interface Props { raw: string; skip?: boolean; typing?: boolean }

describe('useTypewriter', () => {
  const magid = magidTestInstance();
  let rendered: Rendered<Props> | undefined;
  const shown = () => rendered!.element.textContent;
  const pass = (ms: number) => { vi.advanceTimersByTime(ms); rendered!.tick(); };
  const render = (props: Props) => {
    const full = { skip: false, typing: true, ...props };
    if (rendered) {
      rendered.ctx.set(full);
      rendered.tick();
      return;
    }
    rendered = withMagid(magid, '<p typed [raw]="ctx().raw" [skip]="!!ctx().skip" [typing]="ctx().typing !== false"></p>', [Typed], full);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    rendered = undefined;
  });

  afterEach(() => {
    magid.host.root.remove();
    vi.useRealTimers();
  });

  it('shows a text without typing at once', () => {
    render({ raw: 'The inn is quiet.', typing: false });

    expect(shown()).toBe('The inn is quiet.');
  });

  it('types a text letter by letter up to the whole text', () => {
    render({ raw: 'Inn' });
    expect(shown()).toBe('');

    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      pass(5);
      seen.add(shown()!);
    }

    expect(shown()).toBe('Inn');
    expect([...seen].filter(Boolean)).toEqual(['I', 'In', 'Inn']);
  });

  it('shows the parts of a timeline at their times', () => {
    render({ raw: 'DCSTP_0@One. DCSTP_500@Two.', typing: false });
    pass(0);
    expect(shown()).toBe('One. ');

    pass(500);
    expect(shown()).toBe('One. Two.');
  });

  it('shows the whole text at once when the timeline is skipped', () => {
    render({ raw: 'DCSTP_0@One. DCSTP_500@Two.', typing: false });
    pass(0);
    expect(shown(), 'precondition: the second part is still to come').toBe('One. ');

    render({ raw: 'DCSTP_0@One. DCSTP_500@Two.', typing: false, skip: true });

    expect(shown()).toBe('One. Two.');
  });

  it('starts another text from nothing, with nothing of the text before it', () => {
    render({ raw: 'Inn' });
    pass(1000);
    expect(shown(), 'precondition: the first text is typed out').toBe('Inn');

    render({ raw: 'Cellar' });
    expect(shown()).toBe('');

    pass(15);
    expect('Cellar'.startsWith(shown()!) && shown() !== '').toBe(true);
    pass(1000);
    expect(shown()).toBe('Cellar');
  });
});
