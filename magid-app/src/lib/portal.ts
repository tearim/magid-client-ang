import {
  DestroyRef, Directive, effect, inject, input, TemplateRef, untracked, ViewContainerRef, type EmbeddedViewRef,
} from '@angular/core';

/**
 * React's createPortal: `*magidPortal="target"` renders its content into `target` (a node outside this component),
 * without a wrapper: the view's own nodes are moved there, and go with the view.
 */
@Directive({ selector: '[magidPortal]' })
export class MagidPortal {
  readonly magidPortal = input.required<Node>();
  private readonly template = inject(TemplateRef);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    let view: EmbeddedViewRef<unknown> | null = null;
    effect((onCleanup) => {
      const target = this.magidPortal();
      // untracked: what the content reads is its own; only another target makes a new view
      const current = untracked(() => {
        const created = this.container.createEmbeddedView(this.template);
        created.detectChanges();
        for (const node of created.rootNodes as Node[]) target.appendChild(node);
        return created;
      });
      view = current;
      onCleanup(() => {
        for (const node of current.rootNodes as Node[]) (node as ChildNode).remove();
        current.destroy();
      });
    });
    inject(DestroyRef).onDestroy(() => view?.destroy());
  }
}
