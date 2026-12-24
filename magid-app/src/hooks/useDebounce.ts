import { computed, effect, signal, type Signal } from '@angular/core';

const UNSET = Symbol('unset');

// A signal that follows `value` once it has stayed the same for `delay` ms; it starts as `value` is first read (an
// input isn't there before the component's first check, so not at construction). Call it in an injection context.
export const useDebounce = <T>(value: () => T, delay: number): Signal<T> => {
    const debouncedValue = signal<T | typeof UNSET>(UNSET);
    effect((onCleanup) => {
        const next = value();
        if (debouncedValue() === UNSET) {
            debouncedValue.set(next);
            return;
        }
        const handler = setTimeout(() => {
            debouncedValue.set(next);
        }, delay);
        onCleanup(() => {
            clearTimeout(handler);
        });
    });
    return computed(() => {
        const current = debouncedValue();
        return current === UNSET ? value() : current;
    });
}
