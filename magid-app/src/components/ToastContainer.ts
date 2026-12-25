import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { useMagidStore, useMagidStoreApi, useMountOptions, type Toast } from '../store/magidStore';
import styles from './ToastContainer.module.css';

const DEFAULT_DISMISS_MS = 4500;
const SNOOZE_MS = 30000;
// Must match the .toastClosing animation duration in ToastContainer.module.css —
// the fade-out is driven from here (not a fixed CSS delay) since the actual
// dismiss time now varies (default / snoozed / pinned).
const CLOSE_ANIM_MS = 400;

// The icons are rct's (assets/icons/*.svg), written out here: rct puts the files in with dangerouslySetInnerHTML, and
// nothing here goes in as markup.
@Component({
  selector: 'div[magidToastItem]',
  host: {
    '[attr.class]': 'classes()',
    '(click)': 'clicked()',
  },
  template: `
    {{ toast().message }}
    @if (offersMenu()) {
      <button type="button" [attr.class]="'mg-btn mg-btn--sm mg-ghost mg-btn--neutral ' + styles.showMenu"
              (click)="$event.stopPropagation(); showMenu()">Show menu</button>
    }
    <div [attr.class]="styles.toastActions">
      <button type="button" [attr.class]="styles.iconBtn" (click)="snooze($event)" [disabled]="pinned()"
              [attr.title]="pinned() ? 'Already pinned open' : 'Keep open for 30s'" aria-label="Keep open for 30 seconds">
        <span aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">
          <circle cx="8" cy="8.5" r="5.5" stroke="currentColor" stroke-width="1.3"/>
          <path d="M8 5.2V8.5l2.3 1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg></span>
      </button>
      <button type="button" [attr.class]="styles.iconBtn + (pinned() ? ' ' + styles.iconBtnActive : ' ')"
              (click)="togglePin($event)" [attr.aria-pressed]="pinned()"
              [attr.title]="pinned() ? 'Unpin' : 'Pin (keep open indefinitely)'"
              [attr.aria-label]="pinned() ? 'Unpin toast' : 'Pin toast open indefinitely'">
        <span aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">
          <path d="M6 2.5h4l0.6 4.2L12 8.2v1.1H4V8.2l1.4-1.5L6 2.5z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <line x1="8" y1="9.3" x2="8" y2="14" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg></span>
      </button>
      <button type="button" [attr.class]="styles.iconBtn" (click)="copy($event)"
              [attr.title]="copied() ? 'Copied!' : 'Copy error message'"
              [attr.aria-label]="copied() ? 'Copied' : 'Copy error message'">
        @if (copied()) {
          <span aria-hidden="true" [attr.class]="styles.copiedGlyph">✓</span>
        } @else {
          <span aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">
            <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
            <path d="M3.5 10.5H2.75A1.25 1.25 0 0 1 1.5 9.25V2.75A1.25 1.25 0 0 1 2.75 1.5H9.25A1.25 1.25 0 0 1 10.5 2.75V3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg></span>
        }
      </button>
    </div>
  `,
})
export class ToastItem {
  readonly toast = input.required<Toast>();
  protected readonly styles = styles;
  private readonly store = useMagidStoreApi();
  // In reading mode the header can't show what is wrong: the notice leads there (magid-ui-kit.md §13.4).
  private readonly chrome = useMountOptions().chrome;
  private readonly reading = useMagidStore((s) => s.menu === 'reading');
  protected readonly offersMenu = computed(() => this.reading() && !!this.toast().problem && this.chrome === 'full');
  protected readonly copied = signal(false);
  protected readonly pinned = signal(false);
  private readonly closing = signal(false);
  protected readonly classes = computed(() =>
    `${styles.toast} ${this.toast().problem ? styles.toastProblem : ''} ${this.closing() ? styles.toastClosing : ''}`);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closeAnimTimer: ReturnType<typeof setTimeout> | undefined;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // a new toast isn't closing: only the timers start (after its inputs are set)
    queueMicrotask(() => this.startTimers(DEFAULT_DISMISS_MS));
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      clearTimeout(this.closeAnimTimer);
      clearTimeout(this.copiedTimer);
    });
  }

  private startTimers(delayMs: number): void {
    clearTimeout(this.timer);
    clearTimeout(this.closeAnimTimer);
    this.closeAnimTimer = setTimeout(() => this.closing.set(true), Math.max(delayMs - CLOSE_ANIM_MS, 0));
    this.timer = setTimeout(() => this.store.getState().dismissToast(this.toast().id), delayMs);
  }

  private scheduleDismiss(delayMs: number): void {
    this.closing.set(false);
    this.startTimers(delayMs);
  }

  private cancelDismiss(): void {
    clearTimeout(this.timer);
    clearTimeout(this.closeAnimTimer);
    this.closing.set(false);
  }

  protected clicked(): void {
    if (!this.pinned()) this.store.getState().dismissToast(this.toast().id);
  }

  protected showMenu(): void {
    this.store.getState().setMenu('expanded');
    this.store.getState().dismissToast(this.toast().id);
  }

  protected togglePin(e: MouseEvent): void {
    e.stopPropagation();
    const wasPinned = this.pinned();
    if (wasPinned) this.scheduleDismiss(DEFAULT_DISMISS_MS);
    else this.cancelDismiss();
    this.pinned.set(!wasPinned);
  }

  protected snooze(e: MouseEvent): void {
    e.stopPropagation();
    this.scheduleDismiss(SNOOZE_MS);
  }

  protected copy(e: MouseEvent): void {
    e.stopPropagation();
    void navigator.clipboard.writeText(this.toast().message);
    this.copied.set(true);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), 1200);
  }
}

// The toasts; App places it only while there are some, as rct renders nothing without them.
@Component({
  selector: 'div[magidToastContainer]',
  imports: [ToastItem],
  host: { '[attr.class]': "styles.container + ' mg-chrome'" },
  template: `
    @for (toast of toasts(); track toast.id) {
      <div magidToastItem [toast]="toast"></div>
    }
  `,
})
export class ToastContainer {
  protected readonly styles = styles;
  protected readonly toasts = useMagidStore((s) => s.toasts);
}
