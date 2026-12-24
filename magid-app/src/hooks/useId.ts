import { useMagidInstance } from '../store/magidStore';

// React's useId for one Magid: an id unique on the page (and in its shadow root), for a label's `for`. Each instance
// counts its own, under a prefix of its own, so two Magids never hand out the same id.
const counters = new WeakMap<object, { prefix: string; next: number }>();

export function useId(): string {
  const instance = useMagidInstance();
  let counter = counters.get(instance);
  if (!counter) {
    counter = { prefix: `mg${Math.random().toString(36).slice(2, 8)}`, next: 0 };
    counters.set(instance, counter);
  }
  return `${counter.prefix}-${++counter.next}`;
}
