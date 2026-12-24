import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';

// `*magidKey="value"`: its content is made afresh whenever `value` changes, as React remounts an element whose `key`
// changes (App: one mount per scene, keyed by the core's sceneSerial).
@Directive({ selector: '[magidKey]' })
export class MagidKey {
  readonly magidKey = input.required<unknown>();
  private readonly template = inject(TemplateRef);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      this.magidKey();
      this.container.clear();
      this.container.createEmbeddedView(this.template);
    });
  }
}
