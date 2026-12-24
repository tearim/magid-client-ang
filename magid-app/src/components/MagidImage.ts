import { Component, computed, input, output, afterNextRender } from '@angular/core';
import { parseMagidCss, withFileRequestToken, type ImageResponse, type MagidStyle } from '@magiden/client-core';
import { useMagidStore } from '../store/magidStore';
import { useImpliedClasses } from '../hooks/useImpliedClasses';
import { useMagidStyle } from '../lib/magidStyle';

export type ImageData = Pick<ImageResponse, 'alt' | 'width' | 'height' | 'class' | 'css'> & { image?: string };

// An author's <img>, detached (at its anchor in a text) or on its own. Its class and css belong to the image itself.
// Files from the server need the session's token, which can change, so it is added here, at render time.
// The host is the <img>; whoever places it leaves it out when there is no `image` (rct renders nothing then).
@Component({
  selector: 'img[magidImage]',
  host: {
    '[attr.class]': 'className()',
    '[attr.src]': 'src()',
    '[attr.alt]': "data().alt ?? ''",
  },
  template: '',
})
export class MagidImage {
  readonly data = input.required<ImageData>();
  private readonly baseUrl = useMagidStore((s) => s.baseUrl);
  private readonly fileRequestToken = useMagidStore((s) => s.fileRequestToken);
  private readonly impliedClass = useImpliedClasses(() => this.data().class);
  protected readonly className = computed(() => ['magid-image', this.impliedClass()].filter(Boolean).join(' '));
  protected readonly src = computed(() => {
    const image = this.data().image;
    return image ? withFileRequestToken(image, this.baseUrl(), this.fileRequestToken()) : null;
  });

  constructor() {
    useMagidStyle((): MagidStyle => {
      const data = this.data();
      return {
        ...(data.css ? parseMagidCss(data.css) : undefined),
        ...(data.width ? { width: cssLength(data.width) } : undefined),
        ...(data.height ? { height: cssLength(data.height) } : undefined),
      };
    });
  }
}

// A standalone image takes its turn among the narrations: it waits for its `defer` (MagidRoot: *magidDefer), then
// reports itself complete. Its host is rct's `div.magid-default-image`.
@Component({
  selector: 'div[magidImageElement]',
  imports: [MagidImage],
  host: { class: 'magid-default-image' },
  template: `@if (data().image) { <img magidImage [data]="data()" /> }`,
})
export class ImageElement {
  readonly data = input.required<ImageResponse>();
  readonly complete = output<void>();

  constructor() {
    afterNextRender(() => this.complete.emit());
  }
}

// `width="200"` means pixels, as in HTML; anything else (`50%`, `12em`) is a CSS length already.
function cssLength(value: string): string {
  return /^\d+(\.\d+)?$/.test(value.trim()) ? `${value.trim()}px` : value;
}
