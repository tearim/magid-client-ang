import { afterNextRender, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { PREF_KEYS, shortcutsEnabled } from '../prefs/prefHelper';
import { useTheme } from '../ui/useTheme';
import { useDialogFocus } from '../ui/useDialogFocus';
import type { ThemePref } from '../ui/theme';
import { useMagidStore, useMagidStoreApi, useMountOptions, usePrefs, useUrlHistory } from '../store/magidStore';
import { storyAllowed } from '../embed/options';

const THEME_CHOICES: [ThemePref, string][] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

// The Options dialog: rct's OptionsModal, without forms: each control is bound to a signal and writes it on change.
@Component({
  selector: 'div[magidOptionsModal]',
  host: { class: 'mg-backdrop mg-chrome', '(click)': 'backdropClick($event)' },
  template: `
      <div #dialog class="mg-modal" role="dialog" aria-modal="true" aria-labelledby="mg-opt-title">
        <div class="mg-modal__body">
          <h2 id="mg-opt-title" class="mg-modal__title">Options</h2>

          @if (!serversFixed) {
            <label class="mg-field">
              <span class="mg-field__label">Server address</span>
              <input #url list="magid-url-history" type="text" [value]="serverAddr()" [attr.value]="serverAddr()"
                     (input)="serverAddr.set(value($event))" class="mg-input mg-ghost"
                     placeholder="http://localhost:8090" />
              <datalist id="magid-url-history">
                @for (u of urlHistoryList; track u) { <option [value]="u"></option> }
              </datalist>
            </label>
          }

          <!-- the theme (magid-ui-kit.md §3.4): saved at once; Cancel doesn't revert it -->
          <fieldset class="mg-segmented" role="radiogroup" aria-label="Theme">
            <legend class="mg-field__label">Theme</legend>
            @for (choice of themeChoices; track choice[0]) {
              <label [attr.class]="themePref() === choice[0] ? 'is-checked' : null">
                <input type="radio" name="mg-theme" [value]="choice[0]" [checked]="themePref() === choice[0]" [attr.checked]="opened.theme === choice[0] ? '' : null"
                       (change)="setThemePref(choice[0])" /> {{ choice[1] }}
              </label>
            }
          </fieldset>

          @if (canSelectStory()) {
            <div class="mg-field">
              <div class="mg-row" style="align-items: center">
                <label class="mg-field__label" for="mg-xml">Story XML</label>
                <button class="mg-btn mg-ghost mg-btn--icon mg-btn--neutral" (click)="refreshXmls()"
                        [disabled]="refreshingXmls()" title="Refresh XML list from server"
                        aria-label="Refresh XML list from server">{{ refreshingXmls() ? '…' : '↻' }}</button>
              </div>
              <select [value]="selectedXml()" (change)="selectedXml.set(value($event))" id="mg-xml"
                      class="mg-select mg-ghost">
                <option value="" [selected]="selectedXml() === ''">— none —</option>
                @for (x of offeredXmls(); track x.path) {
                  <option [value]="x.path" [selected]="selectedXml() === x.path">{{ x.name || x.path }}</option>
                }
              </select>
              <!-- Arm sets the story in the current session (it shows with the next scene); ▶ Begin connects if needed,
                   arms it and starts it -->
              <div class="mg-row">
                <button (click)="armXml()" [disabled]="!selectedXml() || armingXml() || !hasSession()"
                        [attr.title]="hasSession() ? null : 'Not connected: ▶ Begin connects first'"
                        class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral">{{ armingXml() ? 'Arming…' : 'Arm' }}</button>
                <button (click)="begin()" [disabled]="!selectedXml() || armingXml()"
                        class="mg-btn mg-btn--sm mg-ghost mg-btn--confirm">▶ Begin</button>
              </div>
              @if (!hasSession()) { <p class="mg-field__hint">Not connected: ▶ Begin connects first.</p> }
            </div>

            @if (selectedXml()) { <p class="mg-field__hint">Active XML: {{ selectedXml() }}</p> }

            <label class="mg-check">
              <input type="checkbox" [checked]="startupArm()" [attr.checked]="opened.startupArm ? '' : null" (change)="startupArm.set(checked($event))" />Auto-load XML on startup
            </label>
          }
          <label class="mg-check">
            <input type="checkbox" [checked]="ignoreTimelines()" [attr.checked]="opened.ignoreTimelines ? '' : null" (change)="ignoreTimelines.set(checked($event))" />Ignore narration timelines
          </label>
          <label class="mg-check">
            <input type="checkbox" [checked]="ignoreTextTL()" [attr.checked]="opened.ignoreTextTL ? '' : null" (change)="ignoreTextTL.set(checked($event))" />Ignore text timelines (skip typewriter)
          </label>
          <label class="mg-check">
            <input type="checkbox" [checked]="ignoreMaximize()" [attr.checked]="opened.ignoreMaximize ? '' : null" (change)="ignoreMaximize.set(checked($event))" />Ignore maximization requests
          </label>
          <label class="mg-check">
            <input type="checkbox" [checked]="shortcuts()" [attr.checked]="opened.shortcuts ? '' : null" (change)="shortcuts.set(checked($event))" />Keyboard shortcuts (M: menu, O: Options)
          </label>
          <label class="mg-check">
            <input type="checkbox" [checked]="storyHotkeys()" [attr.checked]="opened.storyHotkeys ? '' : null" [disabled]="!shortcuts()"
                   (change)="storyHotkeys.set(checked($event))" />Story hotkeys: keys a story gives its choices
          </label>
          <label class="mg-check">
            <input type="checkbox" [checked]="debugAlwaysAllowConnectivity()" [attr.checked]="opened.debugAlwaysAllowConnectivity ? '' : null"
                   (change)="debugAlwaysAllowConnectivity.set(checked($event))" />Debug mode: Always allow connectivity
          </label>

          <label class="mg-field">
            <span class="mg-field__label">Music volume ({{ round(volume() * 100) }}%)</span>
            <input type="range" min="0" max="1" step="0.01" [value]="volume()" [attr.value]="volume()"
                   (input)="volume.set(parseFloat(value($event)))" class="mg-slider" />
          </label>

          <div class="mg-modal__actions">
            @if (canShowStats()) {
              <button (click)="openStats.emit()" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral">Server Stats</button>
            }
            <button (click)="save()" class="mg-btn mg-btn--sm mg-ghost mg-btn--confirm">Save</button>
            <button (click)="close.emit()" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral">Cancel</button>
          </div>

          <p class="mg-modal__footer">Magid Angular client {{ appVersion }} · client core {{ coreVersion }}</p>
        </div>
      </div>
  `,
})
export class OptionsModal {
  readonly baseUrl = input.required<string>();
  readonly focusOnUrl = input(false);
  readonly baseUrlChange = output<string>();
  readonly close = output<void>();
  readonly message = output<string>();
  readonly openStats = output<void>();

  protected readonly themeChoices = THEME_CHOICES;
  protected readonly appVersion = __APP_VERSION__;
  protected readonly coreVersion = __CORE_VERSION__;
  protected readonly round = Math.round;
  protected readonly parseFloat = parseFloat;

  private readonly store = useMagidStoreApi();
  private readonly xmlList = useMagidStore((s) => s.xmlList);
  // the server's allowed-commands (can) and the caller's categories (mayUse) must both allow a control
  protected readonly canSelectStory = useMagidStore((s) => s.can('set-xml') && s.mayUse('choose-story'));
  protected readonly canShowStats = useMagidStore((s) => s.can('server-stats') && s.mayUse('monitor'));
  protected readonly hasSession = useMagidStore((s) => !!s.sessionId);
  private readonly prefs = usePrefs();
  private readonly mountOptions = useMountOptions();
  // With closed or bound servers (config.json) the client's servers are fixed: there is no address to set here. With
  // closed stories, only the client's are listed.
  protected readonly serversFixed = this.mountOptions.serverFreedom !== 'open';
  protected readonly offeredXmls = useMagidStore((s) =>
    (Array.isArray(s.xmlList) ? s.xmlList : []).filter((x) => storyAllowed(this.mountOptions, x.path)));

  private readonly theme = useTheme();
  protected readonly themePref = this.theme[0];
  protected readonly setThemePref = this.theme[1];
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private readonly urlInput = viewChild<ElementRef<HTMLInputElement>>('url');

  protected readonly serverAddr = signal('');
  protected readonly selectedXml = signal((() => {
    const saved = this.prefs.get(PREF_KEYS.STORY_XML);
    return saved && storyAllowed(this.mountOptions, saved) ? saved : '';
  })());
  protected readonly startupArm = signal(this.prefs.getBoolean(PREF_KEYS.STARTUP_ARM_XML));
  protected readonly ignoreTimelines = signal(this.prefs.getBoolean(PREF_KEYS.NARRATION_IGNORE_TIMELINES));
  protected readonly ignoreTextTL = signal(this.prefs.getBoolean(PREF_KEYS.NARRATION_IGNORE_TEXT_TL));
  protected readonly ignoreMaximize = signal(this.prefs.getBoolean(PREF_KEYS.VIEWPORT_IGNORE_MAXIMIZE));
  protected readonly debugAlwaysAllowConnectivity = signal(this.prefs.getBoolean(PREF_KEYS.DEBUG_ALWAYS_ALLOW_CONNECTIVITY));
  protected readonly shortcuts = signal(shortcutsEnabled(this.prefs));
  protected readonly storyHotkeys = signal(this.prefs.get(PREF_KEYS.STORY_HOTKEYS, 'true') !== 'false');
  protected readonly volume = signal((() => {
    const raw = parseFloat(this.prefs.get(PREF_KEYS.MUSIC_VOLUME, ''));
    return isNaN(raw) ? 0.8 : raw;
  })());
  // The checked attributes keep what the dialog opened with (React writes them once, then only the property).
  protected readonly opened = {
    startupArm: this.startupArm(), ignoreTimelines: this.ignoreTimelines(), ignoreTextTL: this.ignoreTextTL(),
    ignoreMaximize: this.ignoreMaximize(), shortcuts: this.shortcuts(), storyHotkeys: this.storyHotkeys(),
    debugAlwaysAllowConnectivity: this.debugAlwaysAllowConnectivity(), theme: this.themePref(),
  };
  protected readonly refreshingXmls = signal(false);
  protected readonly armingXml = signal(false);
  protected readonly urlHistoryList = useUrlHistory().get();

  constructor() {
    // focus inside, Tab trapped, Esc closes, focus back to the opener (magid-ui-kit.md §5.11)
    useDialogFocus(this.dialog, () => this.close.emit());
    // the address once the input is known; the URL input focused once, if asked
    queueMicrotask(() => this.serverAddr.set(this.prefs.get(PREF_KEYS.SERVER_ADDRESS, this.baseUrl())));
    afterNextRender(() => { if (this.focusOnUrl()) this.urlInput()?.nativeElement.focus(); });
  }

  // A click on the backdrop itself closes the dialog. (A listener that returns false cancels the event in Angular: a
  // `target === currentTarget && close()` expression would cancel every click inside the dialog, a checkbox's too.)
  protected backdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) this.close.emit();
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  protected async refreshXmls(): Promise<void> {
    this.refreshingXmls.set(true);
    await this.store.getState().refreshXmlList();
    this.refreshingXmls.set(false);
  }

  protected async armXml(): Promise<void> {
    const selectedXml = this.selectedXml();
    if (!selectedXml) return;
    this.armingXml.set(true);
    try {
      const ok = await this.store.getState().selectStory(selectedXml);
      if (!ok) {
        // Server rejected the XML (e.g. a parse error) — the resulting message/block
        // state is already surfaced by the store; stay open so the user can pick another.
        this.armingXml.set(false);
        return;
      }

      this.prefs.set(PREF_KEYS.STORY_XML, selectedXml);

      const entry = this.xmlList().find((x) => x.path === selectedXml);
      const fileName = selectedXml.split(/[\\/]/).pop() || selectedXml;
      const fullAddress = entry?.absolutePath || selectedXml;
      this.message.emit(`XML armed: ${entry?.name || fileName} (${fullAddress})`);
      this.close.emit();
    } catch {
      this.message.emit('Failed to arm XML');
      this.armingXml.set(false);
    }
  }

  // ▶ Begin: connect if needed, arm the story and show it (the store's beginStory)
  protected async begin(): Promise<void> {
    const selectedXml = this.selectedXml();
    if (!selectedXml) return;
    this.armingXml.set(true);
    try {
      if (!await this.store.getState().beginStory(selectedXml)) { this.armingXml.set(false); return; }
      const entry = this.xmlList().find((x) => x.path === selectedXml);
      this.message.emit(`Story begun: ${entry?.name || selectedXml.split(/[\\/]/).pop() || selectedXml}`);
      this.close.emit();
    } catch {
      this.message.emit('Failed to begin the story');
      this.armingXml.set(false);
    }
  }

  protected save(): void {
    const { prefs } = this;
    if (!this.serversFixed) prefs.set(PREF_KEYS.SERVER_ADDRESS, this.serverAddr());
    prefs.set(PREF_KEYS.STORY_XML, this.selectedXml());
    prefs.setBoolean(PREF_KEYS.STARTUP_ARM_XML, this.startupArm());
    prefs.setBoolean(PREF_KEYS.NARRATION_IGNORE_TIMELINES, this.ignoreTimelines());
    prefs.setBoolean(PREF_KEYS.NARRATION_IGNORE_TEXT_TL, this.ignoreTextTL());
    prefs.setBoolean(PREF_KEYS.VIEWPORT_IGNORE_MAXIMIZE, this.ignoreMaximize());
    prefs.setBoolean(PREF_KEYS.DEBUG_ALWAYS_ALLOW_CONNECTIVITY, this.debugAlwaysAllowConnectivity());
    prefs.setBoolean(PREF_KEYS.SHORTCUTS, this.shortcuts());
    prefs.setBoolean(PREF_KEYS.STORY_HOTKEYS, this.storyHotkeys());
    prefs.setDouble(PREF_KEYS.MUSIC_VOLUME, this.volume());
    if (!this.serversFixed) this.baseUrlChange.emit(this.serverAddr());
    this.close.emit();
  }
}
