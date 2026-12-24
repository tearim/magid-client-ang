import { Component, computed, input, signal, untracked } from '@angular/core';
import type {
  CommandResponse, ImageResponse, MenuResponse, NarrationResponse, ParsedElement, VisualResponse,
} from '@magiden/client-core';
import { MenuScene } from './MenuScene';
import { NarrationText } from './NarrationText';
import { ImageElement } from './MagidImage';
import { CommandButton } from './CommandButton';
import { VisualFade } from './VisualFade';
import { ResponsesContainer } from './ResponsesContainer';
import { useMagidCommand } from '../hooks/useMagidCommand';
import { deferMsOf, MagidDefer } from '../lib/defer';
import styles from './MagidRoot.module.css';

// Standalone images take their turn among the narrations.
export function isQueued(el: ParsedElement): el is Extract<ParsedElement, { type: 'narration' | 'image' }> {
  return el.type === 'narration' || el.type === 'image';
}

export function getNarrationDeferMs(el: ParsedElement): number {
  if (!isQueued(el)) return 0;
  return deferMsOf(el.data.defer);
}

function dataOf(item: ElementItem): unknown {
  return 'data' in item.el ? item.el.data : undefined;
}

// One element on screen, with what it reports to the reveal (rct's MagidElement props): `onNarrationComplete` for the
// narration (or image) whose turn it is, `onVisualComplete` for a blocking fade.
export interface ElementItem {
  key: string;
  el: ParsedElement;
  onVisualComplete?: () => void;
  onNarrationComplete?: () => void;
}

// What rct's MagidRoot, MagidElement and ResponsesContainer render, in one list. A `responses` element is a fragment in
// rct (no element of its own), and an Angular component always has a host element, so its children are drawn here, in
// the pane, with its reveal state (ResponsesContainer) kept per position. MagidElement is the template's @switch.
@Component({
  selector: 'div[magidRoot]',
  imports: [MenuScene, NarrationText, ImageElement, CommandButton, VisualFade, MagidDefer],
  host: {
    '[attr.class]': 'classes()',
    '[attr.aria-busy]': 'busy() || null',
  },
  template: `
    @for (item of items(); track item.key) {
      @switch (item.el.type) {
        @case ('menu') {
          <div magidMenuScene [data]="menu(item)"></div>
        }
        @case ('narration') {
          <div *magidDefer="deferOf(item); key: narration(item)" magidNarrationText [data]="narration(item)"
               (complete)="item.onNarrationComplete?.()"></div>
        }
        @case ('image') {
          <div *magidDefer="deferOf(item)" magidImageElement [data]="image(item)"
               (complete)="item.onNarrationComplete?.()"></div>
        }
        @case ('command') {
          <button *magidDefer="commandDeferOf(item)" magidCommandButton [data]="command(item)"
                  (send)="sendCmd($event)"></button>
        }
        @case ('visual') {
          <div magidVisualFade [data]="visual(item)" (complete)="item.onVisualComplete?.()"></div>
        }
      }
    }
  `,
})
export class MagidRoot {
  readonly elements = input.required<ParsedElement[]>();
  readonly onVisualComplete = input<(() => void) | undefined>(undefined);
  // A command is running: the scene stays on screen until the answer replaces it (no blank pane between scenes); its
  // buttons are disabled meanwhile (CommandButton), dimmed only when the answer takes a while (index.css).
  readonly busy = input(false);

  protected readonly sendCmd = useMagidCommand();
  // One reveal per scene: App mounts each scene afresh (keyed by the core's sceneSerial), while an update of the scene
  // (new elements, the same scene) goes on from where its reveal is.
  private readonly visibleNarrationCount = signal(1);
  private readonly handleNarrationComplete = () => this.visibleNarrationCount.update((count) => count + 1);
  // The reveal state of each `responses` element, by its position.
  private readonly containers = new Map<string, ResponsesContainer>();

  protected readonly classes = computed(
    () => `magid-response-pane ${styles.responsePane}${this.busy() ? ' magid-pending' : ''}`,
  );

  protected readonly items = computed(() => {
    const items: ElementItem[] = [];
    const elements = this.elements();
    const visibleNarrationCount = this.visibleNarrationCount();
    const onVisualComplete = this.onVisualComplete();
    // Each element's turn among those revealed one after another (-1: not one of them, it shows at once).
    const turns: number[] = [];
    for (const el of elements) turns.push(isQueued(el) && getNarrationDeferMs(el) === 0 ? turns.filter((t) => t >= 0).length : -1);
    elements.forEach((el, i) => {
      const key = String(i);
      if (!isQueued(el) || getNarrationDeferMs(el) > 0) {
        this.add(items, { key, el, onVisualComplete });
        return;
      }
      const currentQueuedNarrationIndex = turns[i];
      if (currentQueuedNarrationIndex >= visibleNarrationCount) return;
      const isActiveNarration = currentQueuedNarrationIndex === visibleNarrationCount - 1;
      this.add(items, { key, el, onVisualComplete, onNarrationComplete: isActiveNarration ? this.handleNarrationComplete : undefined });
    });
    return items;
  });

  // An element, or a `responses` element's children (ResponsesContainer decides which, and what they report).
  private add(items: ElementItem[], item: ElementItem): void {
    if (item.el.type !== 'responses') {
      items.push(item);
      return;
    }
    const elements = item.el.elements;
    let container = this.containers.get(item.key);
    if (!container) {
      container = untracked(() => new ResponsesContainer(elements));
      this.containers.set(item.key, container);
    }
    for (const child of container.items(item.key, elements)) this.add(items, child);
  }

  protected deferOf(item: ElementItem): number {
    return getNarrationDeferMs(item.el);
  }

  protected commandDeferOf(item: ElementItem): number {
    return deferMsOf(this.command(item)['command-defer']);
  }

  // The element's data, for the @switch case of its type.
  protected menu(item: ElementItem): MenuResponse { return dataOf(item) as MenuResponse; }
  protected narration(item: ElementItem): NarrationResponse { return dataOf(item) as NarrationResponse; }
  protected image(item: ElementItem): ImageResponse { return dataOf(item) as ImageResponse; }
  protected command(item: ElementItem): CommandResponse { return dataOf(item) as CommandResponse; }
  protected visual(item: ElementItem): VisualResponse { return dataOf(item) as VisualResponse; }
}

