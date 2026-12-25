import { Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MagidRoot } from './components/MagidRoot';
import { MagidKey } from './lib/key';
import { MagidPortal } from './lib/portal';
import { StoryErrorBoundary } from './components/StoryErrorBoundary';
import { WelcomePage } from './components/WelcomePage';
import { ServerLobbyPage } from './components/ServerLobbyPage';
import { OptionsModal } from './components/OptionsModal';
import { ServerStatsDashboard } from './components/ServerStatsDashboard';
import { MenuHint, MenuToggle } from './components/MenuToggle';
import { ToastContainer } from './components/ToastContainer';
import {
  useClientConfig, useMagidHost, useMagidStore, useMagidStoreApi, useMountOptions, usePrefs, useUrlHistory,
} from './store/magidStore';
import { useImpliedClasses } from './hooks/useImpliedClasses';
import { useShortcuts } from './hooks/useShortcuts';
import { useId } from './hooks/useId';
import { PREF_KEYS, shortcutsEnabled } from './prefs/prefHelper';
import { DEFAULT_SERVER, normalizeServer, serverAllowed, storyAllowed } from './embed/options';
import styles from './App.module.css';

const ICON = 'class="mg-btn__icon" viewBox="0 0 16 16" fill="none" stroke="currentColor"';

// The screens of one Magid, chosen from the store's state (no router), as rct's App.tsx.
@Component({
  selector: 'magid-app',
  imports: [NgTemplateOutlet, MagidRoot, MagidKey, MagidPortal, StoryErrorBoundary, WelcomePage, ServerLobbyPage, OptionsModal,
            ServerStatsDashboard, MenuHint, MenuToggle, ToastContainer],
  template: `
    <ng-template #storyView>
      <!-- the story on screen, one mount per scene (sceneSerial: an update of the scene, an async input's, is no new
           scene and keeps what is on screen, focus and typing included). An exception in it shows an error line in its
           place (keeping the header, so the player can Refresh or End session) until a scene replaces it. -->
      <ng-container *magidKey="state().sceneSerial">
        <div *magidStoryErrorBoundary="retry; busy: state().isLoading; className: styles.storyStatus"
             magidRoot [elements]="state().elements" [busy]="state().isLoading"></div>
      </ng-container>
    </ng-template>

    <ng-template #toggle>
      <button magidMenuToggle [expanded]="!reading()" [status]="status()" [controls]="actionsId"
              [takeFocus]="toggleTakesFocus()" [shortcuts]="shortcuts()" (toggle)="toggleMenu()"></button>
    </ng-template>

    <ng-template #blockedBanner>
      @if (blocked(); as blocked) {
        <div [attr.class]="styles.blockedBanner" role="alert">
          <strong>[{{ blocked.code }}]</strong> {{ blocked.message }}
        </div>
      }
    </ng-template>

    @if (storyChrome) {
      <div [attr.class]="styles.shell">
        <ng-container *ngTemplateOutlet="blockedBanner" />
        <main [attr.class]="storyMainClass()">
          @if (state().elements.length > 0) {
            <ng-container *ngTemplateOutlet="storyView" />
          } @else {
            <div [attr.class]="styles.storyStatus">{{ statusMsg() || (state().isLoading ? 'Loading…' : '') }}</div>
          }
        </main>
        @if (state().toasts.length > 0) { <div magidToastContainer></div> }
      </div>
    } @else {
      <div [attr.class]="styles.shell">
        <header #header class="mg-header mg-chrome" [attr.data-menu]="reading() ? 'reading' : 'expanded'"
                [attr.data-opened]="menuOpened() || null">
          <div class="mg-header__group" [id]="actionsId">
          <button class="mg-btn mg-ghost mg-btn--neutral" (click)="handleOptions()" aria-haspopup="dialog"
                  [attr.aria-keyshortcuts]="shortcuts() ? 'O Alt+O' : null"
                  [attr.title]="shortcuts() ? 'Options (O)' : null">
            <svg ${ICON} stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 4h6M11 4h3M2 12h3M8 12h6"/><circle cx="9.5" cy="4" r="1.5"/><circle cx="6.5" cy="12" r="1.5"/></svg>Options
          </button>

          @if (statusMsg()) { <span [attr.class]="styles.statusMsg">{{ statusMsg() }}</span> }
          @if (state().isLoading) { <span [attr.class]="styles.spinner" aria-label="Loading"></span> }

          <div class="mg-header__actions">
            @if (storyShown() && state().can('reload-xml') && state().mayUse('restart')) {
              <button class="mg-btn mg-ghost mg-btn--warm" (click)="handleResetServer()" [disabled]="state().isLoading"
                      title="Load the story's file again and start it from the beginning">
                <svg ${ICON} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3v10"/><path d="M12.5 3.5 6.5 8l6 4.5z"/></svg>Restart story
              </button>
            }
            @if (clientConfig.showConnectButton && !lobbyShown()) {
              <button class="mg-btn mg-ghost mg-btn--neutral" (click)="handleConnect()"
                      [disabled]="state().isLoading || connectDisabled()"
                      [attr.title]="connectDisabled() ? state().connectivityBlockedError?.message
                        : state().sessionId ? 'Fetch the current scene again' : null">
                <!-- with a session it fetches the current scene again; without one it opens one (the server lobby) -->
                @if (state().sessionId) {
                  <svg ${ICON} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.55"/><path d="M13 2.5v3h-3"/></svg>Refresh
                } @else {
                  <svg ${ICON} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v3M10 2v3"/><path d="M4.5 5h7v2.5a3.5 3.5 0 0 1-7 0z"/><path d="M8 11v3"/></svg>Connect
                }
              </button>
            }
            @if (lobbyShown() && state().sessionId && state().can('list-xmls') && state().can('set-xml') && state().mayUse('choose-story')) {
              <button class="mg-btn mg-ghost mg-btn--neutral" (click)="refreshXmlList()" [disabled]="state().isLoading"
                      title="Load the list of stories from the server again">
                <svg ${ICON} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.55"/><path d="M13 2.5v3h-3"/></svg>Refresh list
              </button>
            }
            @if (state().sessionId && serverFreedom !== 'bound') {
              @if (confirmEndSession()) {
                <span [attr.class]="styles.endSessionConfirm">
                  {{ endSessionLabel() }}?<button class="mg-btn mg-btn--sm mg-ghost mg-btn--danger" [disabled]="state().isLoading"
                          (click)="endSession()">Yes</button>
                  <button class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral" (click)="confirmEndSession.set(false)">No</button>
                </span>
              } @else {
                <button class="mg-btn mg-ghost mg-btn--danger" [disabled]="state().isLoading"
                        (click)="confirmEndSession.set(true)">
                  <svg ${ICON} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v6"/><path d="M4.6 4.6a5 5 0 1 0 6.8 0"/></svg>{{ endSessionLabel() }}
                </button>
              }
            }
          </div>
          </div>
          <span class="mg-status mg-header__status" [attr.data-state]="status()" role="status">
            {{ status() === 'error' ? 'Error' : state().connected ? 'Online' : 'Offline' }}
          </span>
          @if (!reading() && !menuFixed) { <ng-container *ngTemplateOutlet="toggle" /> }
        </header>
        <!-- beside the shell, not in it: the container of the kit's container queries may hold fixed elements back -->
        @if (reading() && !menuFixed) {
          <ng-container *magidPortal="host.root">
            <ng-container *ngTemplateOutlet="toggle" />
            <button *magidMenuHint="let close" type="button" class="mg-menu-hint mg-chrome" (click)="close()">
              <span role="status">Menu is here</span> <span aria-hidden="true">→</span>
            </button>
          </ng-container>
        }

        <ng-container *ngTemplateOutlet="blockedBanner" />

        <main [attr.class]="mainClass()">
          @if (state().opening) {
          } @else if (state().lobby && state().serverConnected) {
            <div magidServerLobbyPage></div>
          } @else if (state().elements.length > 0) {
            <ng-container *ngTemplateOutlet="storyView" />
          } @else if (state().isLoading) {
          } @else if (state().serverConnected) {
            <div magidServerLobbyPage></div>
          } @else {
            <div magidWelcomePage (connectFunction)="handleConnect()" (optionsFunction)="handleOptions()"
                 [connectDisabled]="connectDisabled()" [servers]="welcomeServers()"
                 [serversFixed]="serverFreedom !== 'open'" (connectTo)="handleConnectTo($event)"></div>
          }
        </main>

        @if (showOptions()) {
          <div magidOptionsModal [baseUrl]="state().baseUrl" (baseUrlChange)="handleBaseUrlChange($event)"
                               (close)="showOptions.set(false)" (message)="showMessage($event)"
                               (openStats)="showOptions.set(false); showStats.set(true)" [focusOnUrl]="focusOnUrl()"></div>
        }

        @if (showStats()) {
          <div magidServerStatsDashboard [baseUrl]="state().baseUrl" (close)="showStats.set(false)"></div>
        }

        @if (state().toasts.length > 0) { <div magidToastContainer></div> }
      </div>
    }
  `,
})
export class App {
  protected readonly styles = styles;
  protected readonly state = useMagidStore();
  private readonly storeApi = useMagidStoreApi();
  private readonly prefs = usePrefs();
  private readonly urlHistory = useUrlHistory();
  protected readonly clientConfig = useClientConfig();
  private readonly mountOptions = useMountOptions();
  protected readonly host = useMagidHost();
  private readonly impliedMenuClass = useImpliedClasses(() => this.state().menuClass);
  protected readonly storyChrome = this.mountOptions.chrome === 'story';
  protected readonly serverFreedom = this.mountOptions.serverFreedom;
  protected readonly reading = computed(() => this.mountOptions.chrome === 'full' && this.state().menu === 'reading');

  // rct reads the pref at each render: here at each change of the store's state
  private readonly debugAlwaysAllowConnectivity = computed(() => {
    this.state();
    return this.prefs.getBoolean(PREF_KEYS.DEBUG_ALWAYS_ALLOW_CONNECTIVITY);
  });
  protected readonly connectDisabled = computed(() =>
    !!this.state().connectivityBlockedError && !this.debugAlwaysAllowConnectivity());
  protected readonly blocked = computed(() =>
    this.debugAlwaysAllowConnectivity() ? null : this.state().connectivityBlockedError);

  protected readonly showOptions = signal(false);
  protected readonly showStats = signal(false);
  protected readonly focusOnUrl = signal(false);
  protected readonly confirmEndSession = signal(false);
  protected readonly statusMsg = signal('');
  private statusTimer: ReturnType<typeof setTimeout> | undefined;

  // "Show the scene again": the current scene, fetched again
  protected readonly retry = () => { void this.storeApi.getState().sendCommand(''); };

  // What the header offers follows the screen. Restart story and Refresh act on the story on screen; on the server
  // lobby there is none (▶ Begin starts one), and Connect has nothing left to do there either. A scene being fetched
  // counts as on screen, so the buttons don't blink between scenes.
  protected readonly lobbyShown = computed(() => {
    const { serverConnected, opening, lobby, elements, isLoading } = this.state();
    return serverConnected && !opening && (lobby || (elements.length === 0 && !isLoading));
  });
  protected readonly storyShown = computed(() => {
    const { lobby, elements, isLoading, opening, sessionId } = this.state();
    return !lobby && (elements.length > 0 || ((isLoading || opening) && !!sessionId));
  });
  // Ending the session from the server lobby ends no story: to the player it is leaving the server.
  protected readonly endSessionLabel = computed(() => (this.lobbyShown() ? 'Disconnect' : 'End session'));

  // The welcome page's servers: those connected to before; with closed or bound servers the client's own, each with
  // the name its session announced, if it has been visited.
  protected readonly welcomeServers = computed(() => {
    this.state();
    const visited = this.urlHistory.entries();
    if (this.serverFreedom === 'open') return visited;
    return this.mountOptions.servers.map((url) =>
      visited.find((entry) => normalizeServer(entry.url) === url) ?? { url, stories: [] });
  });

  protected readonly mainClass = computed(() =>
    [styles.main, this.reading() && styles.mainReading, !this.state().lobby && this.impliedMenuClass()]
      .filter(Boolean).join(' '));
  protected readonly storyMainClass = computed(() => [styles.main, this.impliedMenuClass()].filter(Boolean).join(' '));

  // The menu (magid-ui-kit.md §13). The toggle moves between the header and the story's corner; when the focus was in
  // the part that goes, it stays with the toggle.
  protected readonly actionsId = useId();
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  protected readonly toggleTakesFocus = signal(false);
  protected readonly menuOpened = signal(false);
  protected readonly menuFixed = this.mountOptions.menus === 'always';
  private readonly menuChanges = !this.menuFixed && this.mountOptions.chrome === 'full';
  // rct reads the pref at each render
  protected readonly shortcuts = computed(() => { this.state(); this.showOptions(); return shortcutsEnabled(this.prefs); });
  protected readonly status = computed(() => {
    const { connectivityBlockedError, connected } = this.state();
    return connectivityBlockedError ? 'error' : connected ? 'online' : 'offline';
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.statusTimer));
    const chrome = this.mountOptions.chrome;

    useShortcuts(() => ({
      toggleMenu: this.menuChanges ? () => this.toggleMenu() : undefined,
      collapseMenu: this.menuChanges ? () => this.changeMenu('reading') : undefined,
      openOptions: chrome === 'full' ? () => this.handleOptions() : undefined,
      dialogOpen: this.showOptions() || this.showStats(),
    }));

    // Show server errors in the status bar, each as it arrives; where no status bar is on screen, as a notice.
    destroyRef.onDestroy(this.storeApi.subscribe((state, previous) => {
      if (!state.error || state.error === previous.error) return;
      this.showMessage(state.error);
      if (chrome === 'story' ? state.elements.length > 0 : state.menu === 'reading') {
        state.addProblem(state.connected ? state.error : `Connection lost: ${state.error}`);
      }
    }));
    // Save the URL to history the first time a session is established, with the server's name once it is known.
    destroyRef.onDestroy(this.storeApi.subscribe((state, previous) => {
      if (state.sessionId && state.sessionId !== previous.sessionId) this.urlHistory.add(state.baseUrl);
      if (state.sessionId && state.serverName
          && (state.sessionId !== previous.sessionId || state.serverName !== previous.serverName)) {
        this.urlHistory.setName(state.baseUrl, state.serverName);
      }
    }));
    this.startup();
  }

  protected showMessage(text: string, durationMs = 5000): void {
    this.statusMsg.set(text);
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => this.statusMsg.set(''), durationMs);
  }

  // Startup sequence
  private startup(): void {
    const { prefs, mountOptions } = this;
    const store = this.storeApi.getState();
    const { chrome, baseUrl: mountBaseUrl, story, serverFreedom, defaultServer, linkStory, reloaded } = mountOptions;
    // On a reload the link's story isn't begun again: the session, or its end, stays as the player left it.
    const stored = store.sessionId;
    const linked = reloaded && (stored || prefs.getBoolean(PREF_KEYS.SESSION_ENDED)) ? undefined : linkStory;

    if (chrome === 'story') {
      // The operator (or the link) chose server and story; a stored session resumes where the player left off, and
      // only a new session loads the story: with closed stories and none named, the first of them.
      const savedServer = mountOptions.mode === 'app' ? prefs.get(PREF_KEYS.SERVER_ADDRESS) : '';
      store.setBaseUrl(mountBaseUrl ?? mountOptions.servers[0] ?? defaultServer ?? (savedServer || DEFAULT_SERVER));
      void (async () => {
        if (linked && await store.beginLinkedStory(linked)) return;
        await store.beginOperatorStory(story ?? mountOptions.stories?.[0]);
      })();
      return;
    }

    // A server the app was mounted with (the page link's) wins over the saved one and is saved, so the options show it
    // and the next visit without the parameter keeps it.
    // With closed servers, a saved server outside the pool gives way to the pool's first.
    if (mountBaseUrl) prefs.set(PREF_KEYS.SERVER_ADDRESS, mountBaseUrl);
    const savedUrl = prefs.get(PREF_KEYS.SERVER_ADDRESS, defaultServer ?? DEFAULT_SERVER);
    store.setBaseUrl(serverAllowed(mountOptions, savedUrl) ? savedUrl : mountOptions.servers[0]);

    const startup = async () => {
      const state = this.storeApi.getState();
      if (linked) {
        await state.beginLinkedStory(linked);
        return;
      }
      // A bound server always auto-connects; it has no welcome page to wait at.
      // After End session the client opens no session by itself: the welcome page waits for Connect.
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

  // Connect: opens a session (the store's connect); with one, the current scene is fetched again.
  private connect(): void {
    this.prefs.setBoolean(PREF_KEYS.SESSION_ENDED, false);
    void this.storeApi.getState().connect();
  }

  protected handleConnect(): void {
    if (!this.storeApi.getState().baseUrl) this.handleOptions(true);
    else this.connect();
  }

  // A remembered server (welcome page): connect to it.
  protected handleConnectTo(url: string): void {
    if (!this.storeApi.getState().setBaseUrl(url)) return;
    this.prefs.set(PREF_KEYS.SERVER_ADDRESS, url);
    this.connect();
  }

  protected async handleResetServer(): Promise<void> {
    const state = this.storeApi.getState();
    await state.resetStory();
    await this.storeApi.getState().sendCommand('');
  }

  protected refreshXmlList(): void {
    void this.storeApi.getState().refreshXmlList();
  }

  protected endSession(): void {
    this.confirmEndSession.set(false);
    void this.storeApi.getState().endSession();
  }

  protected handleBaseUrlChange(url: string): void {
    this.storeApi.getState().setBaseUrl(url);
  }

  protected handleOptions(focusOnUrl = false): void {
    this.focusOnUrl.set(focusOnUrl);
    this.showOptions.set(true);
  }

  protected toggleMenu(): void {
    this.changeMenu(this.reading() ? 'expanded' : 'reading');
  }

  private changeMenu(next: 'expanded' | 'reading'): void {
    if (next === this.state().menu) return;
    const focused = (this.host.root.getRootNode() as Document | ShadowRoot).activeElement;
    this.toggleTakesFocus.set(!!focused
      && (!!this.header()?.nativeElement.contains(focused) || focused.matches('.mg-menu-toggle')));
    this.menuOpened.set(next === 'expanded');
    this.storeApi.getState().setMenu(next);
  }
}
