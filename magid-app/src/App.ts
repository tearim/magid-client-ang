import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MagidRoot } from './components/MagidRoot';
import { MagidKey } from './lib/key';
import { StoryErrorBoundary } from './components/StoryErrorBoundary';
import {
  useMagidStore, useMagidStoreApi, useMountOptions, usePrefs, useUrlHistory,
} from './store/magidStore';
import { useImpliedClasses } from './hooks/useImpliedClasses';
import { PREF_KEYS } from './prefs/prefHelper';
import { DEFAULT_SERVER, serverAllowed, storyAllowed } from './embed/options';
import styles from './App.module.css';

// The screens of one Magid, chosen from the store's state (no router), as rct's App.tsx.
// Step 1 of the port: the startup and the story. The header, lobbies, Options, Stats and toasts follow (step 3).
@Component({
  selector: 'magid-app',
  imports: [MagidRoot, MagidKey, StoryErrorBoundary],
  template: `
    <div [attr.class]="styles.shell">
      @if (blocked(); as blocked) {
        <div [attr.class]="styles.blockedBanner" role="alert">
          <strong>[{{ blocked.code }}]</strong> {{ blocked.message }}
        </div>
      }
      <main [attr.class]="mainClass()">
        @if (state().elements.length > 0) {
          <!-- each scene afresh (the core's sceneSerial); an update of the scene keeps it -->
          <ng-container *magidKey="state().sceneSerial">
            <div *magidStoryErrorBoundary="retry; busy: state().isLoading; className: styles.storyStatus"
                 magidRoot [elements]="state().elements" [busy]="state().isLoading"></div>
          </ng-container>
        } @else if (!state().opening) {
          <div [attr.class]="styles.storyStatus">{{ statusMsg() || (state().isLoading ? 'Loading…' : '') }}</div>
        }
      </main>
    </div>
  `,
})
export class App {
  protected readonly styles = styles;
  protected readonly state = useMagidStore();
  private readonly storeApi = useMagidStoreApi();
  private readonly prefs = usePrefs();
  private readonly urlHistory = useUrlHistory();
  private readonly mountOptions = useMountOptions();
  private readonly impliedMenuClass = useImpliedClasses(() => this.state().menuClass);
  protected readonly statusMsg = signal('');
  // "Show the scene again": the current scene, fetched again
  protected readonly retry = () => { void this.storeApi.getState().sendCommand(''); };
  private statusTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly blocked = computed(() => {
    const debugAlwaysAllowConnectivity = this.prefs.getBoolean(PREF_KEYS.DEBUG_ALWAYS_ALLOW_CONNECTIVITY);
    return debugAlwaysAllowConnectivity ? null : this.state().connectivityBlockedError;
  });
  protected readonly mainClass = computed(() => [styles.main, !this.state().lobby && this.impliedMenuClass()]
    .filter(Boolean).join(' '));

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.statusTimer));
    const chrome = this.mountOptions.chrome;
    destroyRef.onDestroy(this.storeApi.subscribe((state, previous) => {
      if (!state.error || state.error === previous.error) return;
      this.showMessage(state.error);
      if (chrome === 'story' ? state.elements.length > 0 : state.menu === 'reading') {
        state.addProblem(state.connected ? state.error : `Connection lost: ${state.error}`);
      }
    }));
    let lastSession: string | null = null;
    destroyRef.onDestroy(this.storeApi.subscribe((state) => {
      if (state.sessionId && state.sessionId !== lastSession) this.urlHistory.add(state.baseUrl);
      if (state.sessionId && state.serverName) this.urlHistory.setName(state.baseUrl, state.serverName);
      lastSession = state.sessionId;
    }));
    this.startup();
  }

  private showMessage(text: string, durationMs = 5000): void {
    this.statusMsg.set(text);
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => this.statusMsg.set(''), durationMs);
  }

  private startup(): void {
    const { prefs, mountOptions } = this;
    const store = this.storeApi.getState();
    const { chrome, baseUrl: mountBaseUrl, story, serverFreedom, defaultServer, linkStory, reloaded } = mountOptions;
    const stored = store.sessionId;
    const linked = reloaded && (stored || prefs.getBoolean(PREF_KEYS.SESSION_ENDED)) ? undefined : linkStory;

    if (chrome === 'story') {
      const savedServer = mountOptions.mode === 'app' ? prefs.get(PREF_KEYS.SERVER_ADDRESS) : '';
      store.setBaseUrl(mountBaseUrl ?? mountOptions.servers[0] ?? defaultServer ?? (savedServer || DEFAULT_SERVER));
      void (async () => {
        if (linked && await store.beginLinkedStory(linked)) return;
        await store.beginOperatorStory(story ?? mountOptions.stories?.[0]);
      })();
      return;
    }

    if (mountBaseUrl) prefs.set(PREF_KEYS.SERVER_ADDRESS, mountBaseUrl);
    const savedUrl = prefs.get(PREF_KEYS.SERVER_ADDRESS, defaultServer ?? DEFAULT_SERVER);
    store.setBaseUrl(serverAllowed(mountOptions, savedUrl) ? savedUrl : mountOptions.servers[0]);

    const startup = async () => {
      const state = this.storeApi.getState();
      if (linked) {
        await state.beginLinkedStory(linked);
        return;
      }
      if (prefs.getBoolean(PREF_KEYS.SESSION_ENDED) && serverFreedom !== 'bound') return;
      const storyXml = prefs.get(PREF_KEYS.STORY_XML);
      if (prefs.getBoolean(PREF_KEYS.STARTUP_ARM_XML) && storyXml && storyAllowed(mountOptions, storyXml)) {
        if (stored) await state.sendCommand('');  // the stored session may be gone; this replaces it
        if (await state.beginStory(storyXml)) return;
        state.addProblem('Failed to load saved XML');
      }
      await state.connect();
    };

    void startup();
  }
}
