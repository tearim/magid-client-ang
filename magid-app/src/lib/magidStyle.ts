import { Directive, effect, ElementRef, inject, input, Renderer2, RendererStyleFlags2 } from '@angular/core';
import type { MagidStyle } from '@magiden/client-core';

// Applies a style object (the core's parseMagidCss: camelCased, as React's `style` prop takes it) to the component's
// host element, as React does: each property set on `element.style`, the ones no longer there removed.
// Call it in an injection context (a component's field initializer).
export function useMagidStyle(style: () => MagidStyle | undefined): void {
  const element = inject(ElementRef).nativeElement as HTMLElement;
  const renderer = inject(Renderer2);
  let applied: MagidStyle = {};
  effect(() => {
    const next = style() ?? {};
    for (const name of Object.keys(applied)) {
      if (!(name in next)) renderer.removeStyle(element, name, flagsOf(name));
    }
    for (const [name, value] of Object.entries(next)) {
      if (applied[name] !== value) renderer.setStyle(element, name, value, flagsOf(name));
    }
    applied = { ...next };
  });
}

function flagsOf(name: string): RendererStyleFlags2 | undefined {
  return name.startsWith('--') ? RendererStyleFlags2.DashCase : undefined;
}

// `[magidStyle]="style"` on an element of a template: the same, for an element that is no component's host.
@Directive({ selector: '[magidStyle]' })
export class MagidStyleDirective {
  readonly magidStyle = input<MagidStyle | undefined>(undefined);

  constructor() {
    useMagidStyle(() => this.magidStyle());
  }
}
