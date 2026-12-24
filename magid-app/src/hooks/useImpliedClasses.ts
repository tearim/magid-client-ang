import { computed, type Signal } from '@angular/core';
import { applyImpliedClasses } from '@magiden/client-core';
import { useMagidStore } from '../store/magidStore';

// className plus the classes implied by the server's `implied-classes-of:` vars; follows var changes.
// Call it in an injection context (a component's field initializer).
export function useImpliedClasses(className: () => string | undefined): Signal<string | undefined> {
  const envVars = useMagidStore((s) => s.envVars);
  return computed(() => applyImpliedClasses(className(), envVars()));
}
