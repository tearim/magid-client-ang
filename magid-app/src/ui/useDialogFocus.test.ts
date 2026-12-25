import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { useDialogFocus } from './useDialogFocus';
import { act } from '../test/act';

// rct's test dialog: two buttons, Esc counted as a close
const closed = signal(0);

@Component({
  selector: 'magid-test-dialog',
  template: '<div #dialog role="dialog"><button>first</button><button>last</button></div>',
})
class Dialog {
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  constructor() {
    useDialogFocus(this.dialog, () => closed.update((n) => n + 1));
  }
}

@Component({
  selector: 'magid-test-host',
  imports: [Dialog],
  template: '@if (open()) { <magid-test-dialog /> }',
})
class Host {
  readonly open = signal(false);
}

describe('useDialogFocus', () => {
  let fixture: ComponentFixture<Host>;
  let container: HTMLElement;
  let opener: HTMLButtonElement;

  beforeEach(() => {
    opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(Host);
    container = fixture.nativeElement as HTMLElement;
    document.body.appendChild(container);
    closed.set(0);
  });

  afterEach(() => {
    fixture.destroy();          // each test's dialog goes, with its key listener
    container.remove();
    opener.remove();
  });

  const open = () => act(() => { fixture.componentInstance.open.set(true); });
  const key = (k: string, shiftKey = false) =>
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true })); });

  it('moves focus into the dialog when it opens', async () => {
    await open();

    expect(document.activeElement?.textContent).toBe('first');
  });

  it('Tab from the last control goes back to the first', async () => {
    await open();
    (container.querySelectorAll('button')[1] as HTMLElement).focus();

    await key('Tab');

    expect(document.activeElement?.textContent).toBe('first');
  });

  it('Shift+Tab from the first control goes to the last', async () => {
    await open();

    await key('Tab', true);

    expect(document.activeElement?.textContent).toBe('last');
  });

  it('Esc closes the dialog', async () => {
    await open();

    await key('Escape');

    expect(closed()).toBe(1);
  });

  it('closing gives focus back to the opener', async () => {
    await open();

    await act(() => { fixture.componentInstance.open.set(false); });

    expect(document.activeElement).toBe(opener);
  });
});
