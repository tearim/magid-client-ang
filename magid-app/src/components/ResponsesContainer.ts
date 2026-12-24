import { signal } from '@angular/core';
import type { ParsedElement } from '@magiden/client-core';
import { getNarrationDeferMs, isQueued, type ElementItem } from './MagidRoot';

function initialUnlocked(elements: ParsedElement[]): number {
  const firstBlocker = elements.findIndex(
    (el) => el.type === 'visual' && el.data['transition-blocking'] === 'true'
  );
  return firstBlocker === -1 ? elements.length : firstBlocker + 1;
}

// rct's ResponsesContainer: a `responses` element's children, shown up to the next blocking fade and, among them, the
// narrations one after another. Not a component (rct's renders a fragment, and an Angular component would add an
// element): MagidRoot keeps one per `responses` element and draws what `items` gives.
// Unlock and queue state belong to the scene: a new scene mounts afresh (MagidRoot), an update of it keeps them.
export class ResponsesContainer {
  private readonly unlockedCount;
  private readonly visibleNarrationCount = signal(1);
  private elements: ParsedElement[];

  constructor(elements: ParsedElement[]) {
    this.elements = elements;
    this.unlockedCount = signal(initialUnlocked(elements));
  }

  private readonly handleComplete = () => {
    this.unlockedCount.update((prev) => {
      const elements = this.elements;
      if (prev >= elements.length) return prev;

      // Find next blocking visual after current position
      const next = elements.findIndex(
        (el, i) =>
          i >= prev &&
          el.type === 'visual' &&
          el.data['transition-blocking'] === 'true'
      );

      return next === -1 ? elements.length : next + 1;
    });
  };

  private readonly handleNarrationComplete = () => {
    this.visibleNarrationCount.update((count) => count + 1);
  };

  // The children to draw now, keyed under `key` (the container's own position).
  items(key: string, elements: ParsedElement[]): ElementItem[] {
    this.elements = elements;
    const visible = elements.slice(0, this.unlockedCount());
    const visibleNarrationCount = this.visibleNarrationCount();
    // Each element's turn among those revealed one after another (-1: not one of them, it shows at once).
    const turns: number[] = [];
    for (const el of visible) turns.push(isQueued(el) && getNarrationDeferMs(el) === 0 ? turns.filter((t) => t >= 0).length : -1);

    const items: ElementItem[] = [];
    visible.forEach((el, i) => {
      const isBlockingVisual = el.type === 'visual' && el.data['transition-blocking'] === 'true';
      const item: ElementItem = {
        key: `${key}.${i}`,
        el,
        onVisualComplete: isBlockingVisual ? this.handleComplete : undefined,
      };
      if (!isQueued(el) || getNarrationDeferMs(el) > 0) {
        items.push(item);
        return;
      }
      const currentQueuedNarrationIndex = turns[i];
      if (currentQueuedNarrationIndex >= visibleNarrationCount) return;
      const isActiveNarration = currentQueuedNarrationIndex === visibleNarrationCount - 1;
      items.push({ ...item, onNarrationComplete: isActiveNarration ? this.handleNarrationComplete : undefined });
    });
    return items;
  }
}
