import { Directive, effect, inject, input, TemplateRef, untracked, ViewContainerRef } from '@angular/core';

// `*magidDefer="ms"`: shows its content once `ms` have passed (at once for 0); another wait (or `key`) waits again.
// What rct's components do with `if (!visible) return null`, without an element of its own: a deferred narration or
// button is simply not in the DOM until its time, as in rct.
@Directive({ selector: '[magidDefer]' })
export class MagidDefer {
  readonly magidDefer = input.required<number>();
  // What the wait is for: when it changes, the wait starts again (NarrationText: the text and its wait).
  readonly magidDeferKey = input<unknown>(undefined);
  private readonly template = inject(TemplateRef);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect((onCleanup) => {
      const ms = this.magidDefer();
      this.magidDeferKey();
      // untracked: only the wait and its key make the content anew, never a signal the content reads
      untracked(() => this.container.clear());
      if (!(ms > 0)) {
        untracked(() => this.container.createEmbeddedView(this.template));
        return;
      }
      const t = setTimeout(() => this.container.createEmbeddedView(this.template), ms);
      onCleanup(() => clearTimeout(t));
    });
  }
}

// A `defer` attribute as a number of ms (0 when it isn't one).
export function deferMsOf(value: string | undefined): number {
  const ms = value ? parseInt(value, 10) : 0;
  return Number.isFinite(ms) ? ms : 0;
}
