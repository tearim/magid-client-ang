import { computed, inject, InjectionToken, signal, type Signal } from '@angular/core';
import { MagidClient, STORAGE_KEYS, type MagidClientState } from '@magiden/client-core';
import { createStore, type StoreApi } from './createStore';
import { createStylesheetSync, type StylesheetTarget } from '../lib/cssUtils';
import { CLIENT_TYPE, withBrowserCss } from '../api/magidClient';
import type { ClientConfig } from '../config/clientConfig';
import { DEFAULT_SERVER, serverAllowed, storyAllowed, type ResolvedMountOptions } from '../embed/options';
import { createPrefs, createUrlHistory, PREF_KEYS, storyHotkeysEnabled, type Prefs, type UrlHistory } from '../prefs/prefHelper';
import { HOTKEYS_NOTICE, sceneHasHotkeys } from '../lib/hotkeys';

// Angular adapter over @magiden/client-core's MagidClient: the protocol (session, scene/freshness recovery, config,
// detached elements, story loading) lives in the core. One MagidInstance per mount (embed/mountMagid.ts): its store
// mirrors the client's state for components (and into a signal, `state`) and adds what is UI only: toasts and the
// browser side effects (stylesheets, fullscreen), aimed at the instance's MagidHost instead of the page.

export interface Toast {
  id: string;
  message: string;
  // Something went wrong (the session, the connection, the server). In reading mode it offers the menu.
  problem?: boolean;
}

export type MenuState = 'expanded' | 'reading';

interface MagidActions {
  // Changes the server; a server the client's server freedom doesn't allow is refused (false), the server unchanged.
  setBaseUrl: (url: string) => boolean;
  // A reply to the story (button, `update-symbol`, '' for the current menu); the core sends it as `cmd=story-reply`.
  sendCommand: (cmd: string) => Promise<void>;
  // Arms a story (set-xml) in the current session; it shows with the next command. Needs a session. A story the
  // client's story freedom doesn't allow is refused (false), and so is beginStory's.
  selectStory: (xmlPath: string) => Promise<boolean>;
  // Begins a story as the player chose it: opens a session if there is none, arms `xmlPath` (none: the story the server
  // started with) and shows it, leaving the server lobby. False when the story couldn't be armed.
  beginStory: (xmlPath?: string) => Promise<boolean>;
  // Connects: a new session opens on the server lobby where the server lets the player choose a story, and otherwise
  // goes straight into the server's story; a stored session goes on where it was.
  connect: () => Promise<void>;
  // Starts the story the page's link names, without the lobby; a stored session that plays it goes on. False when the
  // client's freedom or the server doesn't allow it: the player is told, and the session is there.
  beginLinkedStory: (xmlPath: string) => Promise<boolean>;
  // The story-only startup: a new session starts `xmlPath` (none: the server's story), a stored one goes on.
  beginOperatorStory: (xmlPath?: string) => Promise<void>;
  // Holds a new session's first scene back and shows the server lobby instead, until a story is begun.
  enterLobby: () => void;
  resetStory: () => Promise<boolean>;
  refreshXmlList: () => Promise<void>;
  setUserInput: (name: string, value: string) => void;
  endSession: () => Promise<void>;
  can: (command: string) => boolean;
  // Whether the caller may use a command category ('restart', 'choose-story', 'monitor', …), as the server announced
  // it; everything until it has (client-core 0.9.2, mayUse). A control needs can(command) and mayUse(its category).
  mayUse: (category: string) => boolean;
  addToast: (message: string) => void;
  // A toast for something that went wrong; the same message isn't shown twice at a time.
  addProblem: (message: string) => void;
  // Shows or collapses the header, and remembers it.
  setMenu: (menu: MenuState) => void;
  dismissToast: (id: string) => void;
}

export type MagidState = MagidClientState & {
  toasts: Toast[];
  // The server lobby is shown (a story is to be chosen); the session's scene, if any, waits behind it.
  lobby: boolean;
  // A session or a story is being opened: no screen is shown yet, so none flashes by on the way to it.
  opening: boolean;
  menu: MenuState;
} & MagidActions;

// Where an instance's page-level effects go. The full app aims them at the page; an embedded instance at its element.
export interface MagidHost {
  // The app's root element (inside the shadow root, if there is one).
  root: HTMLElement;
  // Keyboard shortcuts (Escape skips typing) listen here.
  keyTarget: Window | HTMLElement;
  // What a story's `viewport: maximized` makes fullscreen; null: nothing.
  fullscreenTarget: HTMLElement | null;
  // Applies -mg-window-width/-height (px): to the page in the full app, to the Magid area when embedded.
  setWindowSize: (width: number | undefined, height: number | undefined) => void;
  // Fades render into this element (embedded); null: fixed over the window.
  overlayTarget: HTMLElement | null;
  // Whether Magid has a phone's width: the header starts collapsed there.
  isPhone: () => boolean;
  stylesheets: StylesheetTarget;
}

export interface MagidInstance {
  client: MagidClient;
  store: StoreApi<MagidState>;
  // The store's state as a signal: components read it through useMagidStore.
  state: Signal<MagidState>;
  prefs: Prefs;
  urlHistory: UrlHistory;
  options: ResolvedMountOptions;
  host: MagidHost;
  // The narrations being typed out now: Esc skips them before it does anything else.
  typingTexts: Set<object>;
  dispose(): void;
}

export function createMagidInstance(options: ResolvedMountOptions, host: MagidHost): MagidInstance {
  const prefs = createPrefs(options.storagePrefix);
  const client = new MagidClient({
    baseUrl: options.baseUrl ?? options.servers[0] ?? DEFAULT_SERVER,
    clientType: CLIENT_TYPE,
    fetch: withBrowserCss((url, init) => fetch(url, init)),
    storage: { get: (key) => prefs.get(key) || null, set: (key, value) => prefs.set(key, value) },
    disabledCommands: options.clientConfig.showResetServerButton ? [] : ['reload-xml'],
    // Streamed texts (the core's streams.ts): a server without them ignores the request and sends whole texts.
    streams: true,
  });

  const urlHistory = createUrlHistory(prefs);

  // The session the page came back to, if any: another id is a new session.
  const storedSession = client.getState().sessionId;

  let openings = 0;
  const opening = async <T>(task: () => Promise<T>): Promise<T> => {
    openings++;
    store.setState({ opening: true });
    try {
      return await task();
    } finally {
      if (--openings === 0) store.setState({ opening: false });
    }
  };
  const mayChooseStory = () => client.can('set-xml') && client.mayUse('choose-story');
  // A session's first answer may hold no scene: the first reply to the story ('') fetches it.
  const showScene = async () => {
    const { sessionId, elements, error, connectivityBlockedError } = client.getState();
    if (sessionId && elements.length === 0 && !error && !connectivityBlockedError) await client.send('');
  };

  const initialMenu = (): MenuState => {
    if (options.menus) return options.menus === 'minimize' ? 'reading' : 'expanded';
    const saved = prefs.get(PREF_KEYS.MENU);
    if (saved === 'expanded' || saved === 'reading') return saved;
    return host.isPhone() ? 'reading' : 'expanded';
  };

  const store: StoreApi<MagidState> = createStore<MagidState>((set) => ({
    ...client.getState(),
    toasts: [],
    lobby: false,
    opening: false,
    menu: initialMenu(),

    // The client's freedoms (mount options: config.json) are enforced here, whatever a link, a saved setting or a
    // control asks for; the screens only leave out what would be refused.
    setBaseUrl: (url) => {
      if (!serverAllowed(options, url)) return false;
      client.setBaseUrl(url);
      return true;
    },
    sendCommand: (cmd) => client.send(cmd),
    // a story armed on a server is remembered with it (the server lobby lists the last ones played)
    selectStory: async (xmlPath) => {
      if (!storyAllowed(options, xmlPath)) return false;
      const ok = await client.selectStory(xmlPath);
      if (ok) {
        const { baseUrl, xmlList } = client.getState();
        const entry = Array.isArray(xmlList) ? xmlList.find((x) => x.path === xmlPath) : undefined;
        urlHistory.addStory(baseUrl, xmlPath, entry?.name || undefined);
      }
      return ok;
    },
    beginStory: (xmlPath) => opening(async () => {
      if (xmlPath && !storyAllowed(options, xmlPath)) return false;
      prefs.setBoolean(PREF_KEYS.SESSION_ENDED, false);
      if (!client.getState().sessionId) await client.send('');
      if (xmlPath) {
        if (!await store.getState().selectStory(xmlPath)) return false;
        prefs.set(PREF_KEYS.STORY_XML, xmlPath);
        await client.send('');
      } else {
        await showScene();
      }
      set({ lobby: false });
      return true;
    }),
    connect: () => {
      const open = async () => {
        const isNew = !client.getState().sessionId;
        if (isNew) set({ lobby: true });  // before the answer, which may hold the scene
        await client.send('');
        if (!client.getState().sessionId) {
          set({ lobby: false });
        } else if (!mayChooseStory()) {
          await showScene();
          set({ lobby: false });
        }
      };
      // with a scene on screen (Refresh) it stays there until the answer replaces it
      return client.getState().elements.length > 0 ? open() : opening(open);
    },
    beginLinkedStory: (xmlPath) => opening(async () => {
      // the story last chosen in the session, as the core keeps it to load it again in a lost session's place
      if (storedSession && prefs.get(STORAGE_KEYS.STORY_PATH) === xmlPath) {
        await store.getState().connect();
        return true;
      }
      prefs.setBoolean(PREF_KEYS.SESSION_ENDED, false);
      await client.send('');
      if (!client.getState().sessionId) return false;

      const isNew = client.getState().sessionId !== storedSession;
      const refuse = () => store.getState().addProblem('The story this link opens is not offered here.');
      if (client.getState().xmlList.length === 0) await client.refreshXmlList();
      const { xmlList } = client.getState();
      const listed = xmlList.some((x) => x.path === xmlPath);
      if (!mayChooseStory()) {
        // a story-bound server plays its one story, which may be the link's
        const itsOnlyStory = listed && xmlList.length === 1;
        if (!itsOnlyStory) refuse();
        await showScene();
        return itsOnlyStory;
      }
      // Refused before it is sent: asking for a story drops the scene on screen. A list the server doesn't give
      // decides nothing.
      if (!storyAllowed(options, xmlPath) || (xmlList.length > 0 && !listed)) {
        refuse();
      } else if (await store.getState().selectStory(xmlPath)) {
        await client.send('');
        return true;
      }
      if (isNew) set({ lobby: true });
      return false;
    }),
    beginOperatorStory: (xmlPath) => opening(async () => {
      if (client.getState().elements.length === 0) await client.send('');
      const { sessionId } = client.getState();
      if (xmlPath && sessionId && sessionId !== storedSession && mayChooseStory()
          && await store.getState().selectStory(xmlPath)) {
        await client.send('');
      }
      await showScene();
    }),
    enterLobby: () => set({ lobby: true }),
    resetStory: () => client.resetStory(),
    refreshXmlList: () => client.refreshXmlList(),
    setUserInput: (name, value) => client.setUserInput(name, value),
    // The player ended the session: the client opens no new one by itself (no startup connect, no auto-loaded story)
    // until they connect again.
    endSession: async () => {
      await client.endSession();
      prefs.setBoolean(PREF_KEYS.SESSION_ENDED, true);
      set({ lobby: false });
    },
    can: (command) => client.can(command),
    mayUse: (category) => client.mayUse(category),

    addToast: (message) => {
      const id = crypto.randomUUID();
      set((s) => ({ toasts: [...s.toasts, { id, message }] }));
    },
    addProblem: (message) => {
      const id = crypto.randomUUID();
      set((s) => (s.toasts.some((t) => t.message === message) ? s
        : { toasts: [...s.toasts, { id, message, problem: true }] }));
    },

    setMenu: (menu) => {
      if (options.menus === 'always') return;
      prefs.set(PREF_KEYS.MENU, menu);
      set({ menu });
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
  }));

  const stylesheets = createStylesheetSync(host.stylesheets);
  // The first scene with hotkeys of each story the player begins (per session and chosen story; again after a reload)
  // tells them that the story uses the keyboard. Not on a phone, nor with the hotkeys switched off.
  const hotkeysAnnounced = new Set<string>();
  const announceHotkeys = (state: MagidClientState) => {
    if (!state.sessionId || host.isPhone() || !storyHotkeysEnabled(prefs) || !sceneHasHotkeys(state.elements)) return;
    const story = `${state.sessionId}|${prefs.get(PREF_KEYS.STORY_XML, '')}`;
    if (hotkeysAnnounced.has(story)) return;
    hotkeysAnnounced.add(story);
    store.getState().addToast(HOTKEYS_NOTICE);
  };
  const state = signal(store.getState());
  const unsubscribers = [
    store.subscribe((next) => state.set(next)),
    client.subscribe((state) => {
      store.setState(state);
      stylesheets.sync(state.stylesheets, state.baseUrl, state.fileRequestToken ?? undefined, state.sessionId ?? undefined);
      announceHotkeys(state);
    }),
    client.on('notice', ({ message }) => store.getState().addProblem(message)),
    client.on('viewport', ({ mode }) => {
      if (mode === 'maximized' && host.fullscreenTarget && !prefs.getBoolean(PREF_KEYS.VIEWPORT_IGNORE_MAXIMIZE)) {
        host.fullscreenTarget.requestFullscreen?.().catch(() => {});
      }
    }),
  ];

  return {
    client,
    store,
    state: state.asReadonly(),
    prefs,
    urlHistory,
    options,
    host,
    typingTexts: new Set(),
    dispose() {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      client.closeStreams();
      stylesheets.clear();
    },
  };
}

// The instance of the application it is provided in (mountMagid: one Angular application per mount).
export const MagidContext = new InjectionToken<MagidInstance>('MagidContext');

export function useMagidInstance(): MagidInstance {
  const instance = inject(MagidContext, { optional: true });
  if (!instance) throw new Error('Magid components need a MagidContext (mount them with mountMagid)');
  return instance;
}

const wholeState = (s: MagidState) => s;

// A signal of the state, or of what `selector` takes from it: it changes only when that does (Object.is).
export function useMagidStore(): Signal<MagidState>;
export function useMagidStore<T>(selector: (s: MagidState) => T): Signal<T>;
export function useMagidStore<T>(selector?: (s: MagidState) => T): Signal<T | MagidState> {
  const { state } = useMagidInstance();
  const select = (selector ?? wholeState) as (s: MagidState) => T | MagidState;
  return computed(() => select(state()));
}

// For reading the state outside rendering (event handlers, effects): useMagidStoreApi().getState().
export function useMagidStoreApi(): StoreApi<MagidState> {
  return useMagidInstance().store;
}

export function usePrefs(): Prefs {
  return useMagidInstance().prefs;
}

export function useUrlHistory(): UrlHistory {
  return useMagidInstance().urlHistory;
}

export function useMountOptions(): ResolvedMountOptions {
  return useMagidInstance().options;
}

export function useClientConfig(): ClientConfig {
  return useMagidInstance().options.clientConfig;
}

export function useMagidHost(): MagidHost {
  return useMagidInstance().host;
}
