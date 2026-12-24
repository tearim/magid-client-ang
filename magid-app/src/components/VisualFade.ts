import {
  afterNextRender, Component, DestroyRef, effect, ElementRef, inject, input, output, Renderer2, signal,
} from '@angular/core';
import type { VisualResponse } from '@magiden/client-core';
import { useMagidHost } from '../store/magidStore';

// A fade over the story. Its host is the overlay, rct's `div` with the inline style: over the window in the full app
// (fixed, where it stands), over the Magid area when embedded (moved into the host's overlay target, rct's portal).
@Component({
  selector: 'div[magidVisualFade]',
  host: {
    '[style.position]': "overlayTarget ? 'absolute' : 'fixed'",
    '[style.inset]': '0',
    '[style.background-color]': "data()['transition-target'] ?? '#000000'",
    '[style.pointer-events]': "'none'",
    '[style.z-index]': '9999',
  },
  template: '',
})
export class VisualFade {
  readonly data = input.required<VisualResponse>();
  readonly complete = output<void>();
  protected readonly overlayTarget = useMagidHost().overlayTarget;

  constructor() {
    const el = inject(ElementRef).nativeElement as HTMLElement;
    const renderer = inject(Renderer2);
    // Where the fade runs: in place, or (embedded) once the overlay is in the overlay target.
    const placed = signal(!this.overlayTarget);
    if (this.overlayTarget) {
      const target = this.overlayTarget;
      // the portal: the overlay lives in the overlay target while the fade is on screen
      afterNextRender(() => {
        renderer.appendChild(target, el);
        placed.set(true);
      });
      inject(DestroyRef).onDestroy(() => { if (el.parentNode === target) renderer.removeChild(target, el); });
    }

    effect((onCleanup) => {
      if (!placed()) return;
      const data = this.data();
      const transitionType = data['transition-type'];
      const durationMs = parseInt(data['transition-length'] ?? '400', 10);
      const blocking = data['transition-blocking'] === 'true';

      const isFade = transitionType === 'fade';
      el.style.opacity = isFade ? '1' : '0';
      el.style.transition = 'none';

      // Force a reflow so the initial opacity is applied before we start transitioning
      void el.offsetHeight;

      el.style.transition = `opacity ${durationMs}ms ease`;
      el.style.opacity = isFade ? '0' : '1';

      if (blocking) {
        const t = setTimeout(() => this.complete.emit(), durationMs);
        onCleanup(() => clearTimeout(t));
      }
    });
  }
}
