// A minimal stand-in for zustand's vanilla store (rct uses zustand's createStore): state plus actions in one object,
// shallow-merged updates, and listeners told (state, previous). Framework-free; magidStore.ts mirrors it into a signal.

export type SetState<S> = (patch: Partial<S> | ((state: S) => Partial<S> | S)) => void;

export interface StoreApi<S> {
  getState(): S;
  setState: SetState<S>;
  subscribe(listener: (state: S, previous: S) => void): () => void;
}

export function createStore<S>(init: (set: SetState<S>, get: () => S) => S): StoreApi<S> {
  let state: S;
  const listeners = new Set<(state: S, previous: S) => void>();
  const setState: SetState<S> = (patch) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    if (Object.is(next, state)) return;
    const previous = state;
    state = Object.assign({}, state, next);
    for (const listener of [...listeners]) listener(state, previous);
  };
  state = init(setState, () => state);
  return {
    getState: () => state,
    setState,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
