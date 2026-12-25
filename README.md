# Magid Angular Client

Web client for the Magid server, written in Angular. It is the Angular counterpart of
[magid-client-rct](https://github.com/tearim/magid-client-rct) (React): the same screens, behaviour and look, on the
same framework-free core, [`@magiden/client-core`](https://www.npmjs.com/package/@magiden/client-core).

<img width="80%" alt="The Magid Angular client playing the primer, The Lantern on the Hill" src="docs/screenshot.png" />

> Status: prototype. The Magid server is not yet publicly available, so running this client needs a Magid server of
> your own.

## What is Magid?

Magid is a declarative storytelling engine: stories are written in XML or Markdown. The server exposes an HTTP API
(`GET {server}?cmd=…`) and answers each request with JSON describing what to show: narration, menus and choices,
input fields, images, visual transitions, the story's CSS and background music. The client renders it and sends the
player's replies back. Everything about the protocol (parsing, typing schedules, HTML rules, session recovery) lives
in `@magiden/client-core`; this repository holds the Angular UI around it.

## What this repository contains

- **`magid-app/`**: the Angular application (Angular 22, standalone components, signals, zoneless; built with Vite
  through `@analogjs/vite-plugin-angular`).
  - `src/components/`: the story's renderers (`MagidRoot`, `MenuScene`, `NarrationText`, `CommandButton`,
    `InputElement`, `VisualFade`, …) and the app around it (`WelcomePage`, `ServerLobbyPage`, `OptionsModal`,
    `ServerStatsDashboard`, `ToastContainer`).
  - `src/store/`: one store per mounted Magid, over its own core client, mirrored into a signal.
  - `src/embed/`: `mountMagid`, which mounts the full app or an embedded story into any element.
  - `src/ui/`: the Magid UI kit (tokens and components, light and dark themes, self-hosted fonts).
  - `e2e/`: Playwright scripts that compare this client with magid-client-rct (not part of `npm test`).
- **`CLAUDE.md`**: how the code is organized and where it differs from the React client because of Angular.
- **`OPEN-ISSUES.md`**: known problems.

> This client was written with Claude under close human supervision.

## Requirements

- **Node.js** `22.22.3+` or `24.15+` (what Angular 22 requires)
- **npm** `10+`

## Install, run, test

From the repository root (`magid-app` is an npm workspace):

```sh
npm install
npm run dev          # http://localhost:5173
npm test             # Vitest + jsdom
npm run lint
npm run typecheck
npm run build        # → magid-app/dist/
npm run build:embed  # → magid-app/dist-embed/magid-embed.js + magid-embed.css
```

The dev server proxies `/magid` to a Magid server on `http://localhost:8090`; a link can name it (`?server=/magid`),
e.g. through a tunnel. `npm test -- <args>` passes arguments on to Vitest (`npm test -- -t "parses a menu"`).

### Sharing a story: the link

```
https://host/?server=/magid&story=primer/primer.xml&menus=none&theme=dark
```

| Parameter | Values | |
|---|---|---|
| `server` | an address, absolute or relative to the page | the server; it replaces the saved one |
| `story` | a story's id, as the server lists it | begins at once, without the lobby; reloading the page never begins it again |
| `menus` | `none`, `minimize`, `full`, `always` | the story alone; the header collapsed to its toggle; shown; shown without a toggle |
| `theme` | `light`, `dark`, `default` (the system's) | for this visit; the player's saved theme stays |

A link only asks: `config.json` (below) comes first, then the server.

## Deploying: sub-folders and `config.json`

The build uses relative paths, so `magid-app/dist/` can be served from any folder of a web server.

A `config.json` beside `index.html` decides, when the app starts, which servers and stories the player may reach.
Magid's packaging tool (`magid package`) writes it; without it the player chooses servers and stories freely.

```json
{
  "client-servers-freedom": "bound",
  "client-server": "/magid",
  "client-story-freedom": "bound",
  "client-story": "primer/primer.xml"
}
```

- `client-servers-freedom`, `client-story-freedom`: `open` (the default), `closed` or `bound`. A bound story needs a
  bound server.
- `client-server`: the one server (bound) or the one to start on (open). `client-servers`: the pool (closed).
- `client-story`: the one story (bound; optional). `client-stories`: the stories the player may begin (closed).
- `client-controls`: `full` (the default) or `story-only` (the story without header, lobby or Options).

The rules are the same as in the React client; its README describes them in full.

## Embedding Magid in a page

```html
<section id="story" style="height: 600px"></section>
<script type="module">
  import { mountMagid } from './magid-embed.js';   // with magid-embed.css beside it
  const magid = mountMagid(document.getElementById('story'), {
    baseUrl: 'https://stories.example.org',
    story: 'primer/primer.xml',   // loaded for a new session; a returning player resumes their session
  });
  // magid.unmount();
</script>
```

Each `mountMagid` starts its own Angular application. By default the story renders into a shadow root of the element,
so the page's CSS and the story's CSS don't affect each other, and only the story is shown. Options: `chrome: 'full'`,
`isolation: 'none'`, `fullscreen: 'element'`, `storagePrefix`, `clientConfig`. Several Magids can share a page, and
`unmount()` leaves no listener, timer, connection or style behind. The page's origin must be in the server's
`magid.server.allowed-cors-origins`. Try it in dev at `http://localhost:5173/examples/embed.html`.

## Comparing with the React client

The scripts in `magid-app/e2e/` drive both clients side by side with Playwright: `compare.mjs` (a story, step by step),
`chrome.mjs` (lobbies, Options, reading mode), `screens.mjs` (screenshots and a pixel count), `embed.mjs` (two
embedded Magids on a hostile page), `a11y.mjs` (axe-core and a keyboard walk), `focus.mjs`. They expect this client on
`http://localhost:5174` (`npx -w magid-app vite --port 5174`), magid-client-rct on `http://localhost:5175` and a Magid
server on `http://localhost:8090`; the variables `ANG`, `RCT` and `SERVER` change that. Install a browser once with
`npx playwright install chromium`.

## Licence

[Apache License 2.0](LICENSE).
