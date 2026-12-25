import {
  afterNextRender, Component, computed, DestroyRef, Directive, ElementRef, inject, input, output, TemplateRef, ViewContainerRef,
} from '@angular/core';
import { PREF_KEYS } from '../prefs/prefHelper';
import { usePrefs } from '../store/magidStore';

const HINT_MS = 8000;

/**
 * The menu toggle (magid-ui-kit.md §13): at the header's right edge, and alone over the story in reading mode, with the
 * status as a dot on it. The host is rct's button.
 */
@Component({
  selector: 'button[magidMenuToggle]',
  host: {
    type: 'button',
    '[attr.class]': 'classes()',
    '[attr.data-state]': 'status()',
    '[attr.aria-expanded]': 'expanded()',
    '[attr.aria-controls]': 'controls()',
    '[attr.aria-label]': 'label()',
    '[attr.aria-description]': "!expanded() && status() !== 'online' ? 'Status: ' + status() : null",
    '[attr.aria-keyshortcuts]': "shortcuts() ? 'M Alt+M' : null",
    '[attr.title]': "shortcuts() ? label() + ' (M)' : label()",
    '(click)': 'toggle.emit()',
  },
  template: `
    <span [attr.class]="'mg-corner mg-corner--' + (expanded() ? 'in' : 'out')" aria-hidden="true">
      <span class="mg-corner__box"></span><span class="mg-corner__line"></span>
    </span>
  `,
})
export class MenuToggle {
  readonly expanded = input.required<boolean>();
  readonly status = input.required<'online' | 'offline' | 'error'>();
  /** The id of the header's region it shows and hides. */
  readonly controls = input.required<string>();
  /** Takes the focus when it appears: the toggle changes its place with the menu, and the focus goes with it. */
  readonly takeFocus = input(false);
  /** Names the shortcut in the tooltip. */
  readonly shortcuts = input(false);
  readonly toggle = output<void>();
  protected readonly label = computed(() => (this.expanded() ? 'Hide menu' : 'Show menu'));
  protected readonly classes = computed(() =>
    `mg-btn mg-ghost mg-btn--icon mg-btn--neutral mg-menu-toggle${this.expanded() ? '' : ' mg-menu-toggle--floating mg-chrome'}`);

  constructor() {
    const button = inject(ElementRef).nativeElement as HTMLButtonElement;
    afterNextRender(() => { if (this.takeFocus()) button.focus(); });
  }
}

/**
 * "Menu is here", beside the floating toggle, the first time reading mode is entered, and never again. A structural
 * directive on the hint's own button (`*magidMenuHint="let close"`), so nothing is left on the page once it goes.
 */
@Directive({ selector: '[magidMenuHint]' })
export class MenuHint {
  constructor() {
    const prefs = usePrefs();
    const template = inject(TemplateRef<{ $implicit: () => void }>);
    const container = inject(ViewContainerRef);
    if (prefs.getBoolean(PREF_KEYS.MENU_HINT_SHOWN)) return;
    prefs.setBoolean(PREF_KEYS.MENU_HINT_SHOWN, true);
    const close = () => { clearTimeout(timer); container.clear(); };
    const timer = setTimeout(close, HINT_MS);
    // after the first drawing: in a portal (App's reading mode), the place it goes in is moved there only then
    afterNextRender(() => container.createEmbeddedView(template, { $implicit: close }).detectChanges());
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
