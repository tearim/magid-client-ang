import { Component, computed, effect, input, output } from '@angular/core';
import { parseMagidCss, type CommandResponse } from '@magiden/client-core';
import { useMagidInstance, useMagidStore } from '../store/magidStore';
import { useImpliedClasses } from '../hooks/useImpliedClasses';
import { useMagidStyle } from '../lib/magidStyle';
import { storyHotkeysEnabled } from '../prefs/prefHelper';
import { hotkeysAria, hotkeysOf, hotkeysTitle, matchesHotkey, mayPickChoice } from '../lib/hotkeys';

// A choice of the story. Its host is rct's `button.magid-common-button`; a `command-defer` is waited for by whoever
// places it (*magidDefer), as rct shows the button only then. `send` is rct's onClick: the reply to send.
@Component({
  selector: 'button[magidCommandButton]',
  host: {
    '[attr.class]': 'classes()',
    '[disabled]': 'isLoading()',
    '[attr.aria-label]': "data()['command-description']",
    '[attr.aria-keyshortcuts]': 'aria()',
    '[attr.title]': 'title()',
    '(click)': 'send.emit(reply())',
  },
  template: `{{ data()['command-description'] }}`,
})
export class CommandButton {
  readonly data = input.required<CommandResponse>();
  readonly positionClass = input<string | undefined>(undefined);
  readonly send = output<string>();

  private readonly instance = useMagidInstance();
  protected readonly isLoading = useMagidStore((s) => s.isLoading);
  private readonly commandClass = useImpliedClasses(() => this.data()['command-class']);
  private readonly hotkeys = computed(() => hotkeysOf(this.data()));
  protected readonly reply = computed(
    () => this.data()['command-name'] ?? (this.data() as unknown as Record<string, string>)['command-text'] ?? '',
  );
  protected readonly classes = computed(() => ['magid-common-button', this.commandClass(), this.positionClass()]
    .filter(Boolean)
    .join(' '));
  protected readonly aria = computed(() => hotkeysAria(this.hotkeys()) ?? null);
  protected readonly title = computed(() => hotkeysTitle(this.hotkeys()) ?? null);

  constructor() {
    useMagidStyle(() => {
      const css = this.data()['command-css'];
      return css ? parseMagidCss(css) : undefined;
    });

    // The choice's hotkeys, while it is on screen. In the capture phase, so that they come before the client's own
    // letters (useShortcuts leaves a handled event alone). Options turns them off: Story hotkeys, or Keyboard shortcuts.
    const { host, prefs, store } = this.instance;
    effect((onCleanup) => {
      const hotkeys = this.hotkeys();
      if (hotkeys.length === 0) return;
      const onKey = (event: Event) => {
        const e = event as KeyboardEvent;
        if (!mayPickChoice(e) || !hotkeys.some((h) => matchesHotkey(e, h))) return;
        if (!storyHotkeysEnabled(prefs) || store.getState().isLoading) return;
        e.preventDefault();
        this.send.emit(this.reply());
      };
      host.keyTarget.addEventListener('keydown', onKey, true);
      onCleanup(() => host.keyTarget.removeEventListener('keydown', onKey, true));
    });
  }
}
