import { Component, computed, effect, ElementRef, inject, input, Renderer2, untracked } from '@angular/core';
import { streamClassName } from '@magiden/client-core';
import { useMagidStore } from '../store/magidStore';
import { renderWithBreaks } from '../lib/renderText';
import { patchChildren } from '../lib/renderHtml';

// A streamed text (the core's `stream` node): the stream's text so far, kept current as it arrives. Plain text, never
// markup; not typed out (the stream is its own typing). Classes from the core's streamClassName: `magid-stream`,
// its phase (`-warming-up`, `-receiving`, `-finished`) and, once finished, its status (`-ok`, `-failed`, …).
@Component({
  selector: 'span[magidStreamText]',
  host: {
    '[attr.class]': 'className()',
    '[attr.data-stream-id]': 'id()',
  },
  template: '',
})
export class StreamText {
  readonly id = input.required<string>();
  private readonly streams = useMagidStore((s) => s.streams);
  private readonly state = computed(() => this.streams()[this.id()]);
  protected readonly className = computed(() => streamClassName(this.state()));

  constructor() {
    const element = inject(ElementRef).nativeElement as HTMLElement;
    const renderer = inject(Renderer2);
    effect(() => {
      const vnodes = renderWithBreaks(this.state()?.text ?? '');
      untracked(() => patchChildren(renderer, element, vnodes));
    });
  }
}
