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

## Not yet checked (step 5 of the task)

- Parity over the four stories end to end, screenshots beside rct, the keyboard and automatic accessibility check, a
  sub-folder of a web server with `magid package`'s `config.json`, documents and the report.
- Streamed texts are checked by tests only: no story with streams could be played (`ollama-test` needs an Ollama
  server, which isn't running here).

## The floating toggle's place among the root's children

- **Where:** `App.ts` (`*magidPortal="host.root"`) beside rct's `createPortal(…, host.root)`.
- **What:** a client that starts in reading mode has rct's toggle and hint *before* the shell in the root (React
  inserts the portal while it commits the first tree), and this client's after it; switched to reading mode later,
  both put them after. Both are `position: fixed`, so nothing on screen differs; `e2e` comparisons of the root at a
  phone's width show it.
- **Fix:** none needed; noted so a difference in a snapshot isn't taken for a bug.
