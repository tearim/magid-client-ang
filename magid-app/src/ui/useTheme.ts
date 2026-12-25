import { effect, signal, type Signal } from '@angular/core';
import { applyTheme, followSystemTheme, getThemePref, setThemePref, type ThemePref } from './theme';

/**
 * The theme preference (magid-ui-kit.md §3.3): `[pref, setPref]`. Setting it stores and applies it at once; while the
 * component lives, "system" follows the OS. Call it in an injection context.
 *
 * @author Mark-Marion Gondelman (Orchestration)
 * @author Code: Claude Code (agentic implementation)
 */
export function useTheme(): [Signal<ThemePref>, (pref: ThemePref) => void] {
  const pref = signal<ThemePref>(getThemePref());

  effect((onCleanup) => {
    applyTheme(pref());
    onCleanup(followSystemTheme());
  });

  const choose = (next: ThemePref) => {
    setThemePref(next);
    pref.set(next);
  };

  return [pref.asReadonly(), choose];
}
