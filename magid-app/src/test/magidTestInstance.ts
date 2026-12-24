import {
  Component, ErrorHandler, provideZonelessChangeDetection, signal, type Type, type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { createMagidInstance, MagidContext, type MagidInstance } from '../store/magidStore';
import { resolveMountOptions, type MagidMountOptions } from '../embed/options';
import { MagidErrorHandler, StoryErrors } from '../components/StoryErrorBoundary';

// A Magid instance for component tests: an embedded-style host on a detached element, nothing sent to a server.
export function magidTestInstance(options: MagidMountOptions = {}): MagidInstance {
  const root = document.createElement('div');
  return createMagidInstance(resolveMountOptions(options), {
    root,
    keyTarget: root,
    fullscreenTarget: null,
    setWindowSize: () => {},
    overlayTarget: root,
    isPhone: () => false,
    stylesheets: { container: document.head, scope: null },
  });
}

export interface Rendered<C> {
  fixture: ComponentFixture<unknown>;
  element: HTMLElement;
  // The template's context (`ctx()` in the template): set it to change what the template shows.
  ctx: WritableSignal<C>;
  // Runs change detection and effects (after a store change, a timer, an event).
  tick(): void;
}

// rct's withMagid(instance, <Component …/>): renders `template` (with `imports`) in an application with `instance` as
// its MagidContext, as mountMagid provides it. The template reads its values from `ctx()`. Zoneless, as the app.
export function withMagid<C extends object>(
  instance: MagidInstance,
  template: string,
  imports: Type<unknown>[],
  ctx: C = {} as C,
): Rendered<C> {
  @Component({ selector: 'magid-test-host', template, imports })
  class TestHost {
    readonly ctx = signal(ctx);
  }
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MagidContext, useValue: instance },
      StoryErrors,
      { provide: ErrorHandler, useFactory: (errors: StoryErrors) => new MagidErrorHandler(errors), deps: [StoryErrors] },
    ],
  });
  const fixture = TestBed.createComponent(TestHost);
  const element = fixture.nativeElement as HTMLElement;
  // in the document, so that focus and events behave as on a page
  instance.host.root.appendChild(element);
  if (!instance.host.root.isConnected) document.body.appendChild(instance.host.root);
  const tick = () => {
    TestBed.tick();
  };
  tick();
  return { fixture, element, ctx: fixture.componentInstance.ctx, tick };
}
