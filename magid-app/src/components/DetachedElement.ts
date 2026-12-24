import type { Type } from '@angular/core';
import type { DetachedElementResponse } from '@magiden/client-core';
import type { HostedComponents } from '../lib/hostedComponents';
import type { VHost } from '../lib/renderHtml';
import { InputElement, INPUT_TYPES } from './InputElement';
import { MagidImage } from './MagidImage';

interface DetachedRenderer {
  component: Type<unknown>;
  // The element the component draws, and is: no wrapper of Angular's around it (lib/hostedComponents.ts).
  hostTag: string;
  // Whether it can draw this element at all (rct's renderers return null otherwise).
  accepts: (data: DetachedElementResponse) => boolean;
}

// Single source of truth: maps element-type → renderer. Add new element types here only.
export const DETACHED_ELEMENT_RENDERERS: Record<string, DetachedRenderer> = {
  input: {
    component: InputElement,
    hostTag: 'span',
    accepts: (data) => {
      const inputType = data['input-type'] ?? 'text';
      if (INPUT_TYPES.includes(inputType)) return true;
      console.warn(`[magid] Unknown input-type: ${inputType}`);
      return false;
    },
  },
  image: { component: MagidImage, hostTag: 'img', accepts: (data) => !!data.image },
};

// rct's <DetachedElement data={…} />: the renderer for the element's type, placed where `key` says (an anchor, a menu's
// prepend or append). Nothing for a type no renderer knows.
export function DetachedElement(hosted: HostedComponents, key: string, data: DetachedElementResponse): VHost | null {
  const renderer = DETACHED_ELEMENT_RENDERERS[data['element-type']];
  if (!renderer) {
    console.warn(`[magid] Unknown detached element-type: ${data['element-type']}`);
    return null;
  }
  if (!renderer.accepts(data)) return null;
  return hosted.host(`${key}|${data['element-type']}`, renderer.component, renderer.hostTag, { data });
}
