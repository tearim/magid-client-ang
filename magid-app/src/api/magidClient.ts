// Angular-app side of @magiden/client-core's transport. Story commands go through the core client (see store/magidStore.ts);
// only the admin stats view still calls the server directly.
import * as core from '@magiden/client-core';
import type { FetchLike, ServerStats } from '@magiden/client-core';

export { javaHashCode } from '@magiden/client-core';

// Announced to the server as `client-type`; selects a story's `css-files-angular`.
export const CLIENT_TYPE = 'angular';

// The family every web client belongs to (owner, 2026-12-24): a story's `<link client-type="browser">` sheets are for
// react, vanilla and angular alike, and `css-files-angular` only adds to them.
export const CLIENT_FAMILY = 'browser';

export function fetchServerStats(baseUrl: string, sessionId?: string): Promise<ServerStats> {
  return core.fetchServerStats({ baseUrl, sessionId, clientType: CLIENT_TYPE });
}

// TEMPORARY (OPEN-ISSUES.md, "Story CSS of the browser family"): the core takes `css-files-{clientType}` instead of
// `css-files`, and knows no family. Until it does, the answers are rewritten before the core reads them: an object
// with `css-files-browser` gets `css-files-angular` = the browser sheets, then the angular ones. Remove this once the
// core loads the family itself.
export function withBrowserCss(fetchImpl: FetchLike): FetchLike {
  return async (url, init) => {
    const res = await fetchImpl(url, init);
    return {
      ok: res.ok,
      status: res.status,
      text: async () => {
        const text = await res.text();
        if (!text.includes(`css-files-${CLIENT_FAMILY}`)) return text;
        try {
          return JSON.stringify(mergeFamilyCss(JSON.parse(text)));
        } catch {
          return text;
        }
      },
    };
  };
}

export function mergeFamilyCss(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(mergeFamilyCss);
  if (!value || typeof value !== 'object') return value;
  const object: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) object[key] = mergeFamilyCss(child);
  const family = object[`css-files-${CLIENT_FAMILY}`];
  if (typeof family === 'string') {
    const own = object[`css-files-${CLIENT_TYPE}`];
    object[`css-files-${CLIENT_TYPE}`] = typeof own === 'string' && own.trim() ? `${family};${own}` : family;
  }
  return object;
}
