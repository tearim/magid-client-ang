# CLAUDE.md

Guidance for Claude Code (claude.ai/code) in this repository.

## What this is

**magid-client-ang**: the Angular client for the Magid server, on `@magiden/client-core`. It has the same screens,
behaviour and look as **magid-client-rct** (`../magid-client-rct`, React), which is the reference: **its code
wins over every document**, this one included. When rct changes, this client follows; note deliberate differences here.

- **Protocol, parsing, typing and HTML rules live in the core** (`../magid-client-core`, npm
  `@magiden/client-core`). Never build them again here; if the core lacks something, it goes there first.
- **The server** (`../com.zarterstein`) is the source of truth for the wire protocol; don't change it from here.
- `clientType` is `angular` (`api/magidClient.ts`). Story CSS: `browser` is the family of all web clients (owner,
  2026-12-24), `css-files-angular` only adds to it; see OPEN-ISSUES.md for the temporary rewrite until the core does it.

## Working with the owner

- **Report problems; don't fix them unasked.** Problems in this client go to `OPEN-ISSUES.md` (where, why it matters,
  suggested fix); problems found elsewhere go into your reply, with file and line. Fix only what the task covers.
- **Assess requests before implementing**; say why if something looks like a bad idea.
- **Tests specify correct behaviour**, with neutral names (no "BUG", "currently fails", …). Never weaken one to make it
  pass. Check a failing test's own premise before trusting it.
- **No new lint or type errors** (`npm run lint`, `npm run typecheck`).
- **Any new library: ask the owner first.**

## Rules of this port

- **Same names as rct** for components, files, classes and options, so that a change there is easy to follow here.
- **Angular**: 22 (TypeScript 6.0), strict, standalone components, signals, zoneless (`provideZonelessChangeDetection`),
  no router, no UI library, RxJS only where Angular itself needs it.
- **Never `innerHTML`**, never a bypass of Angular's sanitizer. Texts are built from the core's tree (`lib/renderHtml.ts`).
- **Nothing is shared between two mounts**: one Angular application per `mountMagid` (`createApplication`), the instance
  in its injector (`MagidContext`), everything ended by `unmount()`. The only page-wide value is `mountMagid`'s scope
  counter, which has to be unique on the page.
- Components never touch `window` or `document`, only the `MagidHost` (`useMagidHost()`), as in rct.

## Copied unchanged from rct

From rct commit `6ad3bd4` (2026-12-24), with their tests; only import paths may change. Change them in rct and copy
them here:
`lib/hotkeys.ts`, `ui/theme.ts`, `ui/fonts.ts` (Vite `?inline` imports: needs Vite, not React), `ui/serverTints.ts`,
`config/runtimeConfig.ts`, `config/pageLink.ts`, `config/clientConfig.ts`, `prefs/prefHelper.ts`, `lib/cssUtils.ts`,
`embed/options.ts`, `embed/index.ts`, `startApp.ts`, `ui/magid-ui.css`, `index.css`, `app-page.css`, `App.css`, the CSS
modules (`App.module.css`, `components/*.module.css`), `assets/icons/*`, `public/*`, `examples/embed.html` (the host
page with aggressive CSS; `?built` loads `../dist-embed/magid-embed.js`).

## Commands

Install once from the repository root; root scripts run in the `magid-app` workspace:

```sh
npm install
npm run dev          # http://localhost:5173 (use --port to run beside rct)
npm run build        # typecheck + vite build → magid-app/dist/
npm run build:embed  # typecheck + vite build --mode embed → magid-app/dist-embed/
npm test             # vitest + jsdom + Angular TestBed, through scripts/vitest.mjs
npm run typecheck    # ngc (templates included) + tsc for the tests and vite.config.ts
npm run lint
```

`npm test` starts Vitest through `scripts/vitest.mjs`, from the project's real path (on Windows a terminal may spell the
drive `c:\`, and Vitest then loads itself twice). Pass arguments with `npm test -- <args>`.

The repository is public (Apache-2.0, `LICENSE`); `package.json` stays `private` (nothing is published to npm).
`.github/workflows/ci.yml` runs `npm ci`, tests, lint and both builds on Ubuntu with Node 22. The lockfile lists the
native packages of every platform with their `libc` (glibc/musl); npm 10 drops those fields when it rewrites the
lockfile, so update it with npm 11 (`npx npm@11 install`) or check that the `libc` lines survive. The README's
picture is `docs/screenshot.png` (the primer; nothing from a story that isn't ours).

Angular's compiler runs as a Vite plugin (`@analogjs/vite-plugin-angular`, with `@angular/build` underneath), so the
build is rct's `vite.config.ts`: `?inline` CSS, CSS modules, a library build for the embed. The plugin compiles what
`tsconfig.app.json` includes; that file must not say `noEmit` (the modules would be served empty). Analog takes the
embed's library build for an Angular library and writes `.d.ts` files beside it; `vite.config.ts` removes them after
the build, so `dist-embed/` holds what rct's does.

`e2e/` (Playwright, Node scripts, not part of `npm test`): `compare.mjs` plays a story in rct and here side by side and
prints what differs on screen (`snapshot.mjs`); `chrome.mjs` does the same for the app around the story (lobbies,
Options, reading mode, welcome page); `focus.mjs` types into an async input while the story updates the scene; `embed.mjs` mounts two Magids with
different stories on a page with aggressive CSS (in both clients; `ISOLATION=none`, `BUILT=` for the embed bundle) and
checks that neither touches the page or the other and that `unmount()` leaves no listener, timer, animation frame,
stream connection or style (the fonts' style stays on purpose, as in rct); `screens.mjs` takes screenshots of both
(light and dark at 390, 820, 1440 and 3440 px: lobby, primer, Options) and counts the pixels that differ; `a11y.mjs`
runs axe-core on both (lobby, welcome page, primer, Options, Stats; light and dark) and walks the primer with the
keyboard only; `probe.mjs` and `dump.mjs` look at one client. Compare against an rct
dev server started with a fresh dependency cache (`vite --force`): a stale one serves an old core.

## Architecture (`magid-app/src/`)

As rct (read its CLAUDE.md); what differs because of Angular:

- **Store** (`store/magidStore.ts`): rct's, with zustand's vanilla store replaced by `store/createStore.ts` (the same
  API) and the state mirrored into a signal (`instance.state`). `useMagidStore(selector)` returns a `computed` signal;
  the other `use…` helpers are functions that `inject(MagidContext)`. Call them in an injection context (field
  initializers). Hooks keep rct's file and function names (`useTypewriter`, `useImpliedClasses`, …) and take getter
  functions instead of values.
- **No wrapper elements.** An Angular component always has a host element. To keep rct's DOM, every component's host
  *is* the element rct renders: attribute selectors on it (`div[magidNarrationText]`, `button[magidCommandButton]`,
  `img[magidImage]`, `span[magidInputElement]`, …). Classes are bound with `[attr.class]`, not `[class]` (which sorts
  the class names). What rct renders conditionally from inside a component (`if (!visible) return null`) is decided by
  the parent: `*magidDefer` (`lib/defer.ts`) for `defer` / `command-defer`.
- **Texts** (`lib/renderHtml.ts`): `renderHtml` turns the core's tree into a small VNode tree, `patchChildren` makes the
  element's children match it through `Renderer2`, position by position (as React reconciles), at every typing step.
  Detached elements and streams are components made once per key (`lib/hostedComponents.ts`, `createComponent` with a
  host element of the right tag) and moved into place, so a field keeps focus and text. `lib/renderText.ts` is rct's
  `renderWithBreaks`, drawing VNodes, with the `animation-resets` bookkeeping per text (`createTextResets`), not per
  module as in rct.
- **MagidRoot** draws rct's MagidRoot, MagidElement and ResponsesContainer in one flat list (`items`): a `responses`
  element is a fragment in rct and would get a host element here. `ResponsesContainer.ts` is its reveal state (a class,
  one per `responses` element by position). A new scene is a new MagidRoot (`*magidKey="sceneSerial"`, `lib/key.ts`).
- **Inline styles**: `useMagidStyle` / `[magidStyle]` (`lib/magidStyle.ts`) set the core's `parseMagidCss` object on
  the element as React's `style` prop does.
- **The error line** (`components/StoryErrorBoundary.ts`): Angular has no error boundaries and its ErrorHandler doesn't
  say where an error came from. mountMagid provides `MagidErrorHandler`, which hands every error of the application to
  the scene's boundary (`*magidStoryErrorBoundary`, one per scene) while a scene is shown. Angular starts no new change
  detection after one that failed, so the boundary swaps the scene for the line by hand, on the next turn.
- **Portals** (`lib/portal.ts`, `*magidPortal="host.root"`): React's createPortal, for the floating menu toggle and its
  hint; the view's own nodes are moved to the target, without a wrapper.
- **Views made in an effect are made `untracked`** (`key.ts`, `defer.ts`, `portal.ts`): otherwise every signal the new
  content reads becomes the effect's, and the content is made anew when it changes (the menu hint, which shows once,
  never showed).
- **A listener that returns `false` cancels the event** (Angular calls preventDefault): write `(click)="method($event)"`,
  not `(click)="a === b && close()"` (that undid every click in the Options' checkboxes).
- **Whitespace**: JSX drops the whitespace at a line break and Angular keeps one space. Where rct's text touches an icon
  or a child element (`<svg …/>Options`, `{title}<span>`), the template writes it tight, so the DOM is the same.
- **Tests** run components JIT in TestBed (`test/magidTestInstance.ts`: `withMagid(instance, template, imports, ctx)`);
  rct's tests of a component that rct renders on its own are placed here as the app places it (a deferred narration in
  a MagidRoot, an input at its anchor in a menu), and say so. `test/act.ts` stands in for React's `act`: it does the
  action and lets Angular's scheduler draw; always `await` it. Every rct test file has a counterpart with as many
  cases; a case of this client's own says "not in rct". `tsconfig.app.json` leaves the tests out (ngc can't
  compile the test hosts made at run time); `tsconfig.spec.json` type-checks them with tsc.
- **mountMagid** (`embed/mountMagid.ts`): rct's host and isolation, then `createApplication` (asynchronous; an early
  `unmount()` ends the application once it is there) and `bootstrap(App, root)`: App's host is the root. Angular keeps
  one platform per page under all applications; the last `unmount()` ends it with `destroyPlatform()` (not
  `PlatformRef.destroy()`, which leaves the development build's listener on the window). The count of live mounts is
  the one thing two Magids share, besides rct's `mountCount` and the fonts.
