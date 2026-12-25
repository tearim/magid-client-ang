# Open issues

Problems in this client: where, why it matters, suggested fix. Remove an entry once it is resolved.

## Story CSS of the browser family (temporary rewrite)

- **Where:** `magid-app/src/api/magidClient.ts` (`withBrowserCss`, `mergeFamilyCss`), used by `store/magidStore.ts`.
- **Why:** the owner decided (2026-12-24) that `css-files-browser` is for all web clients and `css-files-{type}` only
  adds to it. The core (0.10.0, `client.ts` `applyConfig`) takes `css-files-{clientType}` *instead of* `css-files` and
  knows no family, and today's stories list `client-type="browser,react"`, so `angular` would get no story CSS. Until
  the core does it, this client rewrites the server's answers before the core reads them: protocol knowledge in the
  app, which the rules forbid.
- **Fix:** the core loads `css-files-browser` and then `css-files-{clientType}` for web clients; then remove the rewrite.

## Not checked in a browser

- **Streamed texts** are checked by tests only: no story with streams could be played (`ollama-test` needs an Ollama
  server, which wasn't running). **Fix:** run `e2e/compare.mjs` on `ollama-test` with an Ollama server.

## Accessibility problems shared with rct (axe-core, `e2e/a11y.mjs`)

The same in both clients, so they belong to the shared design (magid-ui-kit) and to rct as much as here; change them
in both, or they stop being the same.
- **Server Stats:** the "OK" card values (`.cardValue.ok` in `ServerStatsDashboard.module.css`, `--mg-status-online` `#22c55e` on the light paper) have a
  contrast of 2.2:1; the last column of the sessions table has an empty `<th>` (the buttons' column). **Fix:** a darker
  green in light mode; a visually hidden header text ("Actions").
- **Dark theme:** the story count in the lobby (`.storyCount`, Crimson `#c80024` on `#090a0a`) has 3.3:1. **Fix:** a
  lighter Crimson tone for text in dark mode.
- **The primer** has no `<h1>`: that is the story's (its title is no heading); nothing for the client to do.

## Options footer: "80%" drawn one pixel off

- **Where:** `components/OptionsModal.ts` (the volume's value) beside rct's `{Math.round(volume * 100)}%`.
- **What:** React writes the number and the `%` as separate text nodes, this client as one; text shaping differs by a
  few pixels (`e2e/screens.mjs`: ~1,600 px in Options, together with the footer's own text). Not visible to a reader.
- **Fix:** none needed; noted so the pixel count isn't taken for a bug.

## The floating toggle's place among the root's children

- **Where:** `App.ts` (`*magidPortal="host.root"`) beside rct's `createPortal(…, host.root)`.
- **What:** a client that starts in reading mode has rct's toggle and hint *before* the shell in the root (React
  inserts the portal while it commits the first tree), and this client's after it; switched to reading mode later,
  both put them after. Both are `position: fixed`, so nothing on screen differs; `e2e` comparisons of the root at a
  phone's width show it.
- **Fix:** none needed; noted so a difference in a snapshot isn't taken for a bug.
