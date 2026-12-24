import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Component, input } from '@angular/core';
import { useAudio } from './useAudio';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

// What the browser's Audio is to the hook. `play` is what the test's browser does when asked to play.
class FakeAudio {
  static created: FakeAudio[] = [];
  static play: () => unknown = () => Promise.resolve();
  loop = false;
  volume = 1;
  plays = 0;
  paused = false;
  src: string;
  constructor(src: string) { this.src = src; FakeAudio.created.push(this); }
  play() { this.plays += 1; return FakeAudio.play(); }
  pause() { this.paused = true; }
}

@Component({ selector: 'p[music]', template: 'playing' })
class Music {
  readonly src = input<string | undefined>(undefined);
  readonly volume = input.required<number>();
  constructor() {
    useAudio(() => this.src(), () => this.volume());
  }
}

interface Props { src: string | undefined; volume: number; shown: boolean }

describe('useAudio', () => {
  const magid = magidTestInstance();
  let rendered: Rendered<Props> | undefined;
  const render = (src: string | undefined, volume: number, shown = true) => {
    if (rendered) {
      rendered.ctx.set({ src, volume, shown });
      rendered.tick();
      return;
    }
    rendered = withMagid(magid, '@if (ctx().shown) { <p music [src]="ctx().src" [volume]="ctx().volume"></p> }', [Music],
      { src, volume, shown });
  };
  const text = () => rendered!.element.textContent?.trim();

  beforeEach(() => {
    FakeAudio.created = [];
    FakeAudio.play = () => Promise.resolve();
    vi.stubGlobal('Audio', FakeAudio);
    rendered = undefined;
  });

  afterEach(() => {
    magid.host.root.remove();
    vi.unstubAllGlobals();
  });

  it('loops the track at the given volume', () => {
    render('inn.mp3', 0.4);

    expect(FakeAudio.created).toHaveLength(1);
    expect(FakeAudio.created[0]).toMatchObject({ src: 'inn.mp3', loop: true, volume: 0.4, plays: 1 });
  });

  it('keeps the track playing when the volume changes', () => {
    render('inn.mp3', 0.4);
    render('inn.mp3', 0.7);

    expect(FakeAudio.created).toHaveLength(1);
    expect(FakeAudio.created[0]).toMatchObject({ volume: 0.7, plays: 1, paused: false });
  });

  it('keeps the volume between 0 and 1', () => {
    render('inn.mp3', 3);
    expect(FakeAudio.created[0].volume).toBe(1);

    render('inn.mp3', -1);
    expect(FakeAudio.created[0].volume).toBe(0);
  });

  it('stops the track and starts the new one, at the current volume, when the source changes', () => {
    render('inn.mp3', 0.4);
    render('forest.mp3', 0.4);

    expect(FakeAudio.created).toHaveLength(2);
    expect(FakeAudio.created[0].paused).toBe(true);
    expect(FakeAudio.created[1]).toMatchObject({ src: 'forest.mp3', volume: 0.4, plays: 1, paused: false });
  });

  it('stops the track when there is no source any more, and when unmounted', () => {
    render('inn.mp3', 0.4);
    render(undefined, 0.4);
    expect(FakeAudio.created[0].paused).toBe(true);

    render('forest.mp3', 0.4);
    render('forest.mp3', 0.4, false);
    expect(FakeAudio.created[1].paused).toBe(true);
  });

  it('stays on screen where play() returns nothing', () => {
    FakeAudio.play = () => undefined;
    render('inn.mp3', 0.4);

    expect(FakeAudio.created[0].plays).toBe(1);  // precondition: the hook did ask to play
    expect(text()).toBe('playing');
  });

  it('stays on screen where play() throws', () => {
    FakeAudio.play = () => { throw new Error('NotSupportedError'); };
    render('inn.mp3', 0.4);

    expect(FakeAudio.created[0].plays).toBe(1);  // precondition
    expect(text()).toBe('playing');
  });

  it('stays on screen where the browser refuses to play', async () => {
    FakeAudio.play = () => Promise.reject(new Error('NotAllowedError'));
    render('inn.mp3', 0.4);
    await Promise.resolve();

    expect(text()).toBe('playing');
  });
});
