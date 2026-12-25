import { afterNextRender, DestroyRef, inject, type Signal, type ElementRef } from '@angular/core';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal dialog's keyboard rules (magid-ui-kit.md §5.11): on open, focus moves into the dialog (unless something in
 * it has focus already); Tab and Shift+Tab stay inside; Esc calls `onClose`; on close, focus goes back to the element
 * that had it before (the opener). Call it in an injection context; it ends with the component.
 *
 * Unlike rct's (which asks `document`), the focused element is asked of the dialog's own root (the shadow root of an
 * embedded Magid, else the document), and the keys are taken on that root, so the rules hold inside a shadow root too.
 *
 * @author Mark-Marion Gondelman (Orchestration)
 * @author Code: Claude Code (agentic implementation)
 */
export function useDialogFocus(dialog: Signal<ElementRef<HTMLElement> | undefined>, onClose: () => void): void {
  let opener: HTMLElement | null = null;
  let keyRoot: Document | ShadowRoot | null = null;

  const active = (box: HTMLElement): Element | null => (box.getRootNode() as Document | ShadowRoot).activeElement;

  const onKey = (event: Event) => {
    const e = event as KeyboardEvent;
    const box = dialog()?.nativeElement;
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key !== 'Tab' || !box) return;
    const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    const focused = active(box);
    if (e.shiftKey && focused === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && focused === last) { e.preventDefault(); first.focus(); }
  };

  afterNextRender(() => {
    const box = dialog()?.nativeElement;
    if (!box) return;
    const focused = active(box);
    opener = focused instanceof HTMLElement ? focused : null;
    if (!box.contains(focused)) (box.querySelector<HTMLElement>(FOCUSABLE) ?? box).focus();
    keyRoot = box.getRootNode() as Document | ShadowRoot;
    keyRoot.addEventListener('keydown', onKey);
  });

  inject(DestroyRef).onDestroy(() => {
    keyRoot?.removeEventListener('keydown', onKey);
    if (opener && opener.isConnected) opener.focus();
  });
}
