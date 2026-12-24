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

## Not yet ported (steps 3–5 of the task)

- The header and reading mode, both lobbies, Options, Server Stats, toasts, shortcuts, the embed build and its example
  page. `src/storyError.test.ts` (rct's, ported) waits for the header: it is committed with step 3.
- rct's tests of those parts (`App`, `menu`, `startup`, `OptionsModal`, `useDialogFocus`, `mountMagid`).
- Streamed texts are checked by tests only: no story with streams could be played (`ollama-test` needs an Ollama
  server, which isn't running here).
