import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { magidTestInstance } from '../test/magidTestInstance';
import { PREF_KEYS } from '../prefs/prefHelper';

const SERVER = 'http://stories.test';
const session = { 'session-id': 'sess-1', 'file-request-token': 'tok-1', 'server-name': 'Magid' };
const menu = { menu: 'inn', 'menu-description': 'You are at the inn.', 'menu-options': [] };

function fakeServer() {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify({ responses: [session, menu] }), { status: 200 });
  }));
  return () => urls.map((u) => new URL(u).searchParams.get('cmd'));
}

describe('magid store: stories and sessions', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('selectStory arms the story in the current session', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });
    await magid.store.getState().sendCommand('');

    const ok = await magid.store.getState().selectStory('oasis/oasis.xml');

    expect(ok).toBe(true);
    expect(commands()).toEqual(['', 'set-xml']);
  });

  it('selectStory opens no session of its own', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });

    await magid.store.getState().selectStory('oasis/oasis.xml');

    expect(commands()).toEqual(['set-xml']);
  });

  it('beginStory without a session opens one, arms the story and shows it', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });

    const ok = await magid.store.getState().beginStory('oasis/oasis.xml');

    expect(ok).toBe(true);
    expect(commands()).toEqual(['', 'set-xml', '']);
  });

  it('beginStory with no story leaves the lobby for the scene the session started with', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });
    await magid.store.getState().sendCommand('');
    magid.store.getState().enterLobby();

    await magid.store.getState().beginStory();

    expect(magid.store.getState().lobby).toBe(false);
    expect(commands()).toEqual(['']);
  });

  it('remembers the armed story with its server', async () => {
    fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });
    magid.urlHistory.add(SERVER);
    await magid.store.getState().sendCommand('');

    await magid.store.getState().selectStory('oasis/oasis.xml');

    expect(magid.urlHistory.entries()[0].stories).toEqual([{ path: 'oasis/oasis.xml' }]);
  });

  it('End session is remembered until a story is begun', async () => {
    fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER });
    await magid.store.getState().sendCommand('');

    await magid.store.getState().endSession();
    expect(magid.prefs.getBoolean(PREF_KEYS.SESSION_ENDED)).toBe(true);

    await magid.store.getState().beginStory();
    expect(magid.prefs.getBoolean(PREF_KEYS.SESSION_ENDED)).toBe(false);
  });
});

describe('magid store: the client\'s freedoms', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  const OTHER = 'http://other.test';

  it('setBaseUrl takes a server of the closed pool', () => {
    const magid = magidTestInstance({ serverFreedom: 'closed', servers: [SERVER, OTHER] });

    expect(magid.store.getState().setBaseUrl(OTHER)).toBe(true);
    expect(magid.store.getState().baseUrl).toBe(OTHER);
  });

  it('setBaseUrl compares the pool addresses without a trailing slash', () => {
    const magid = magidTestInstance({ serverFreedom: 'closed', servers: [SERVER, `${OTHER}/`] });

    expect(magid.store.getState().setBaseUrl(OTHER)).toBe(true);
  });

  it('setBaseUrl refuses a server outside the closed pool and keeps the server', () => {
    const magid = magidTestInstance({ serverFreedom: 'closed', servers: [SERVER, OTHER] });

    expect(magid.store.getState().setBaseUrl('http://elsewhere.test')).toBe(false);
    expect(magid.store.getState().baseUrl).toBe(SERVER);
  });

  it('setBaseUrl refuses any other server when the server is bound', () => {
    const magid = magidTestInstance({ serverFreedom: 'bound', baseUrl: SERVER });

    expect(magid.store.getState().setBaseUrl(OTHER)).toBe(false);
    expect(magid.store.getState().baseUrl).toBe(SERVER);
  });

  it('starts on the first server of a closed pool when none is given', () => {
    const magid = magidTestInstance({ serverFreedom: 'closed', servers: [OTHER, SERVER] });

    expect(magid.store.getState().baseUrl).toBe(OTHER);
  });

  it('selectStory refuses a story outside the closed stories and sends nothing', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER, stories: ['oasis/oasis.xml'] });
    await magid.store.getState().sendCommand('');

    const ok = await magid.store.getState().selectStory('hola/hola.xml');

    expect(ok).toBe(false);
    expect(commands()).toEqual(['']);
  });

  it('beginStory refuses a story outside the closed stories and opens no session', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER, stories: ['oasis/oasis.xml'] });

    const ok = await magid.store.getState().beginStory('hola/hola.xml');

    expect(ok).toBe(false);
    expect(commands()).toEqual([]);
  });

  it('beginStory begins a story of the closed stories', async () => {
    const commands = fakeServer();
    const magid = magidTestInstance({ baseUrl: SERVER, stories: ['oasis/oasis.xml'] });

    const ok = await magid.store.getState().beginStory('oasis/oasis.xml');

    expect(ok).toBe(true);
    expect(commands()).toEqual(['', 'set-xml', '']);
  });
});
