import {
  Component, DestroyRef, Directive, effect, inject, Injectable, input, signal, TemplateRef, untracked,
  ViewContainerRef, type ComponentRef, type EmbeddedViewRef, type ErrorHandler,
} from '@angular/core';

// rct's StoryErrorBoundary: an exception while the story renders, or in one of its effects, doesn't take the whole app
// down; the scene gives way to an error line, and everything outside it (the header, toasts) stays usable.
// Angular has no error boundaries: every error of an application goes to its ErrorHandler, which doesn't say where it
// came from. So the application's handler (MagidErrorHandler, provided by mountMagid) hands it to the boundary on
// screen, if there is one: an error while a scene is shown is taken to be the scene's.

// The boundary that takes the application's errors now (one per application; a new scene makes a new one).
@Injectable()
export class StoryErrors {
  catcher: ((error: Error) => void) | null = null;
}

export class MagidErrorHandler implements ErrorHandler {
  constructor(private readonly errors: StoryErrors) {}

  handleError(error: unknown): void {
    const catcher = this.errors.catcher;
    const err = error instanceof Error ? error : new Error(String(error));
    if (catcher) {
      console.error('[magid] the scene could not be shown', err);
      catcher(err);
    } else {
      console.error(err);
    }
  }
}

// The error line in the scene's place, as rct draws it.
@Component({
  selector: 'div[magidStoryError]',
  host: { '[attr.class]': 'classes()', role: 'alert' },
  template: `
    <p>This scene could not be shown{{ error().message ? ': ' + error().message : '.' }}</p>
    <button class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral" [disabled]="busy()" (click)="retry()()">
      Show the scene again
    </button>
  `,
})
export class StoryErrorLine {
  readonly error = input.required<Error>();
  readonly busy = input(false);
  readonly className = input<string | undefined>(undefined);
  readonly retry = input.required<() => void>();
  protected classes() {
    return ['magid-story-error', this.className()].filter(Boolean).join(' ');
  }
}

// `*magidStoryErrorBoundary="onRetry; busy: …; className: …"` on the story: its content, or the error line once
// something in it threw. `onRetry` fetches the current scene again (a new scene makes a new boundary: App keys it).
@Directive({ selector: '[magidStoryErrorBoundary]' })
export class StoryErrorBoundary {
  readonly magidStoryErrorBoundary = input.required<() => void>();
  readonly magidStoryErrorBoundaryBusy = input(false);
  readonly magidStoryErrorBoundaryClassName = input<string | undefined>(undefined);
  private readonly template = inject(TemplateRef);
  private readonly container = inject(ViewContainerRef);
  private readonly errors = inject(StoryErrors);
  private readonly error = signal<Error | null>(null);

  constructor() {
    let content: EmbeddedViewRef<unknown> | null = this.container.createEmbeddedView(this.template);
    let line: ComponentRef<StoryErrorLine> | null = null;
    let swap: ReturnType<typeof setTimeout> | undefined;
    // The error comes in the middle of a change detection that it ended, and Angular starts no other one for the
    // signals it set: so the broken scene is taken down, and the line put up and drawn, right after it, by hand.
    const catcher = (error: Error) => {
      if (this.error()) return;
      this.error.set(error);
      swap = setTimeout(() => untracked(() => {
        content?.destroy();
        content = null;
        line = this.container.createComponent(StoryErrorLine);
        line.setInput('error', error);
        this.updateLine(line);
        line.changeDetectorRef.detectChanges();
      }));
    };
    this.errors.catcher = catcher;
    effect(() => {
      this.magidStoryErrorBoundary();
      this.magidStoryErrorBoundaryBusy();
      this.magidStoryErrorBoundaryClassName();
      if (line && this.error()) untracked(() => this.updateLine(line!));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(swap));
    // the next boundary takes over; this one stops taking errors when it goes
    inject(DestroyRef).onDestroy(() => { if (this.errors.catcher === catcher) this.errors.catcher = null; });
  }

  private updateLine(line: ComponentRef<StoryErrorLine>): void {
    line.setInput('busy', this.magidStoryErrorBoundaryBusy());
    line.setInput('className', this.magidStoryErrorBoundaryClassName());
    line.setInput('retry', this.magidStoryErrorBoundary());
  }
}
