import { effect } from '@angular/core';

const clampVolume = (volume: number) => Math.max(0, Math.min(1, volume));

// Loops `src` as background music for as long as it stays the same; `volume` (0..1) follows without restarting it.
// Call it in an injection context: the music stops with the component.
export function useAudio(src: () => string | undefined, volume: () => number): void {
  let audio: HTMLAudioElement | null = null;

  effect((onCleanup) => {
    const current = src();
    if (!current) return;

    const playing = new Audio(current);
    playing.loop = true;
    audio = playing;
    // play() rejects where autoplay is blocked, returns nothing in older browsers, and may throw: music is never
    // worth an error.
    try {
      void Promise.resolve(playing.play()).catch(() => {});
    } catch { /* no music */ }

    onCleanup(() => {
      playing.pause();
      audio = null;
    });
  });

  // After the effect above, so a new track starts at the current volume.
  effect(() => {
    src();
    const level = clampVolume(volume());
    if (audio) audio.volume = level;
  });
}
