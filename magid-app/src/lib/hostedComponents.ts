import {
  ApplicationRef, createComponent, DestroyRef, EnvironmentInjector, inject, Injector, Renderer2, type ComponentRef,
  type Type,
} from '@angular/core';
import type { VHost } from './renderHtml';

// Components placed inside a text built from the core's tree (renderHtml): a detached element at its anchor, a
// streamed text. Each is made once per key and kept while the text names it, so a field inside it keeps its focus and
// its text while the text around it is typed out; its host element is moved into place (patchChildren). They are
// attached to the application, so signals update them, and they end with the component that owns them.
// Their host is the element they draw (`img[magidImage]`, `span[magidStreamText]`: `hostTag`), so the DOM is rct's,
// with no wrapper element of Angular's around it.
export interface HostedComponents {
  // The host of the component for `key`, made on first use; its inputs are set (again) each time.
  host<T>(key: string, type: Type<T>, hostTag: string, inputs: Record<string, unknown>): VHost;
  // Destroys the components not asked for since the last sweep.
  sweep(): void;
}

// Call it in an injection context (a component's field initializer).
export function useHostedComponents(): HostedComponents {
  const appRef = inject(ApplicationRef);
  const environmentInjector = inject(EnvironmentInjector);
  const elementInjector = inject(Injector);
  const renderer = inject(Renderer2);
  const refs = new Map<string, { ref: ComponentRef<unknown>; type: Type<unknown> }>();
  const used = new Set<string>();

  const destroy = (key: string) => {
    const entry = refs.get(key);
    if (!entry) return;
    appRef.detachView(entry.ref.hostView);
    entry.ref.destroy();
    refs.delete(key);
  };

  inject(DestroyRef).onDestroy(() => {
    for (const key of [...refs.keys()]) destroy(key);
  });

  return {
    host(key, type, hostTag, inputs) {
      let entry = refs.get(key);
      if (entry && entry.type !== type) {
        destroy(key);
        entry = undefined;
      }
      if (!entry) {
        const hostElement = renderer.createElement(hostTag) as Element;
        const ref = createComponent(type, { environmentInjector, elementInjector, hostElement });
        appRef.attachView(ref.hostView);
        // a component made by createComponent is marked as an application's root; this one is part of a text
        renderer.removeAttribute(hostElement, 'ng-version');
        entry = { ref, type };
        refs.set(key, entry);
      }
      for (const [name, value] of Object.entries(inputs)) entry.ref.setInput(name, value);
      used.add(key);
      return { host: entry.ref.location.nativeElement as Node };
    },
    sweep() {
      for (const key of [...refs.keys()]) if (!used.has(key)) destroy(key);
      used.clear();
    },
  };
}
