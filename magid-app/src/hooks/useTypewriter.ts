import { computed, effect, signal, type Signal } from '@angular/core';
import { typingSchedule } from '@magiden/client-core';

interface TypewriterOptions {
  typeEachLetter?: boolean;
  typeEachWord?: boolean;
  typeElementMs?: number;
  animationResets?: number;
}

// Plays @magiden/client-core's typingSchedule (DCSTP_ offsets, typing by letter or word): a signal of the visible part
// of the clean (marker-free) text. A complete text equals resolveCleanText(raw), also when the timeline is skipped.
// Call it in an injection context: its timers end with the component.
export function useTypewriter(
  raw: () => string,
  skip: () => boolean,
  options: () => TypewriterOptions | undefined,
): Signal<string> {
  // How much of which schedule is shown: a new schedule (another text, another speed) starts from nothing.
  const shown = signal<{ steps: unknown; length: number } | null>(null);
  const typeEachLetter = computed(() => options()?.typeEachLetter === true);
  const typeEachWord = computed(() => options()?.typeEachWord === true);
  const typeElementMs = computed(() => {
    const ms = options()?.typeElementMs;
    return Number.isFinite(ms) ? Number(ms) : 0;
  });
  const schedule = computed(() => typingSchedule(
    raw(), { typeEachLetter: typeEachLetter(), typeEachWord: typeEachWord(), typeElementMs: typeElementMs() }, skip(),
  ));

  effect((onCleanup) => {
    const { steps } = schedule();
    if (steps.length === 0) return;
    const timers = steps.map((step) => setTimeout(() => shown.set({ steps, length: step.length }), step.at));
    onCleanup(() => {
      for (const t of timers) clearTimeout(t);
    });
  });

  return computed(() => {
    const { text, steps } = schedule();
    // Nothing to type: the whole text at once.
    if (steps.length === 0) return text;
    const current = shown();
    return current?.steps === steps ? text.slice(0, current.length) : '';
  });
}
