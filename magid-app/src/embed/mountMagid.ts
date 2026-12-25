import { destroyPlatform, ErrorHandler, getPlatform, provideZonelessChangeDetection, type ApplicationRef } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import '../index.css';
// the Magid visual language (magid-ui-kit.md): the one global stylesheet; the fonts go to the page (addMagidFonts)
import '../ui/magid-ui.css';
import { addMagidFonts } from '../ui/fonts';
import { App } from '../App';
import { MagidErrorHandler, StoryErrors } from '../components/StoryErrorBoundary';
import { createMagidInstance, MagidContext, type MagidHost } from '../store/magidStore';
import { resolveMountOptions, type MagidMountOptions } from './options';

export interface MagidHandle {
  unmount(): void;
}

// The shadow root's own rules: the page's inherited styles (font, colour, …) stop at the border.
const HOST_CSS = ':host { all: initial; display: block; position: relative; }';

// The UI kit's phone breakpoint (magid-ui-kit.md §7.2), in px.
const PHONE_MAX_WIDTH = 600;

// Numbers the scopes of isolation 'none' ([data-magid-mount="N"]): page-wide, so that they are unique on the page.
let mountCount = 0;

// Magids mounted on this page and not yet unmounted. Angular keeps one platform per page (its copy of Angular: the
// embed bundle has its own) under all applications; it goes with the last Magid, so that nothing of Angular stays
// (in a development build it listens on the window).
let liveMounts = 0;
function releasePlatform(): void {
  // destroyPlatform, not PlatformRef.destroy: only it also takes away the development build's listener on the window
  if (liveMounts === 0 && getPlatform()) destroyPlatform();
}

// Mounts a Magid instance into `element`: one Angular application of its own (createApplication), with the instance
// in its injector, so that nothing is shared with another mount. The full app (main.ts) uses mode 'app' on #root;
// anything else embeds Magid into one element of a page that isn't Magid's own (see rct's EMBEDDING-PLAN.md).
export function mountMagid(element: HTMLElement, options: MagidMountOptions = {}): MagidHandle {
  const resolved = resolveMountOptions(options);
  addMagidFonts();
  const embedded = resolved.mode === 'embedded';
  const cleanups: (() => void)[] = [];

  const root = document.createElement('div');
  root.className = embedded ? 'magid-app-root magid-embedded' : 'magid-app-root';

  let host: MagidHost;
  if (!embedded) {
    element.appendChild(root);
    host = {
      root,
      keyTarget: window,
      fullscreenTarget: document.documentElement,
      setWindowSize: (width, height) => sizeElement(document.documentElement, width, height),
      overlayTarget: null,
      isPhone: () => window.innerWidth < PHONE_MAX_WIDTH,
      stylesheets: { container: document.head, scope: null },
    };
  } else {
    // Focusable, so its keyboard shortcuts only react while Magid has focus.
    root.tabIndex = 0;
    let container: HTMLElement | ShadowRoot;
    let scope: string;
    if (resolved.isolation === 'shadow') {
      const shadow = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
      const hostStyle = document.createElement('style');
      hostStyle.textContent = HOST_CSS;
      shadow.appendChild(hostStyle);
      cleanups.push(() => hostStyle.remove());
      cleanups.push(addAppStyles(shadow));
      container = shadow;
      scope = ':host';
    } else {
      const id = String(++mountCount);
      element.setAttribute('data-magid-mount', id);
      cleanups.push(() => element.removeAttribute('data-magid-mount'));
      cleanups.push(addAppStyles(document.head));
      container = document.head;
      scope = `[data-magid-mount="${id}"]`;
    }
    (container === document.head ? element : (container as ShadowRoot)).appendChild(root);
    host = {
      root,
      keyTarget: root,
      fullscreenTarget: resolved.fullscreen === 'element' ? element : null,
      setWindowSize: (width, height) => sizeElement(root, width, height),
      overlayTarget: root,
      isPhone: () => element.clientWidth > 0 && element.clientWidth < PHONE_MAX_WIDTH,
      stylesheets: { container, scope },
    };
  }

  const instance = createMagidInstance(resolved, host);
  // Angular's createApplication is asynchronous: an unmount that comes first ends the application once it is there.
  // App's host is the root itself, so the DOM is rct's: root > div.shell.
  let app: ApplicationRef | null = null;
  let unmounted = false;
  liveMounts++;
  const ready = createApplication({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MagidContext, useValue: instance },
      // the application's errors go to the story's error line (components/StoryErrorBoundary.ts)
      StoryErrors,
      { provide: ErrorHandler, useFactory: (errors: StoryErrors) => new MagidErrorHandler(errors), deps: [StoryErrors] },
    ],
  }).then((appRef) => {
    if (unmounted) {
      appRef.destroy();
      releasePlatform();
      return;
    }
    app = appRef;
    appRef.bootstrap(App, root);
  }).catch((error: unknown) => console.error('[magid] could not start', error));

  return Object.assign({
    unmount() {
      if (unmounted) return;
      unmounted = true;
      liveMounts--;
      app?.destroy();
      instance.dispose();
      root.remove();
      cleanups.forEach((cleanup) => cleanup());
      if (app) releasePlatform();
    },
  }, { ready });
}

function sizeElement(element: HTMLElement, width: number | undefined, height: number | undefined): void {
  if (width !== undefined) element.style.width = `${width}px`;
  if (height !== undefined) element.style.height = `${height}px`;
}

// The app's own CSS (index.css, CSS modules, the UI kit) for an embedded instance. In the embed build it's one file
// next to the script (magid-embed.css); in dev, Vite injects <style data-vite-dev-id> into the page's <head>, which a
// shadow root doesn't see, so they're mirrored into it (with HMR updates). Returns a cleanup.
function addAppStyles(target: HTMLElement | ShadowRoot): () => void {
  if (import.meta.env.MODE === 'embed') {
    const href = new URL('./magid-embed.css', import.meta.url).href;
    if (target === document.head && document.head.querySelector(`link[href="${href}"]`)) return () => {};
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    target.appendChild(link);
    return () => link.remove();
  }
  if (!import.meta.env.DEV || target === document.head) return () => {};

  const copies = new Map<Element, HTMLStyleElement>();
  const mirror = () => {
    const sources = Array.from(document.head.querySelectorAll('style[data-vite-dev-id]'));
    for (const source of sources) {
      let copy = copies.get(source);
      if (!copy) {
        copy = document.createElement('style');
        copies.set(source, copy);
        target.appendChild(copy);
      }
      if (copy.textContent !== source.textContent) copy.textContent = source.textContent;
    }
    for (const [source, copy] of copies) {
      if (!sources.includes(source)) { copy.remove(); copies.delete(source); }
    }
  };
  mirror();
  const observer = new MutationObserver(mirror);
  observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  return () => {
    observer.disconnect();
    copies.forEach((copy) => copy.remove());
  };
}
