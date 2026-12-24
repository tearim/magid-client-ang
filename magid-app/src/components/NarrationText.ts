import {
  Component, computed, DestroyRef, effect, ElementRef, inject, input, output, Renderer2, signal, untracked,
} from '@angular/core';
import {
  getConsequentalTypingConfig, parseMagidCss, prepareDisplayText, resolveCleanText, truncateHtml,
  type NarrationResponse,
} from '@magiden/client-core';
import { useTypewriter } from '../hooks/useTypewriter';
import { PREF_KEYS } from '../prefs/prefHelper';
import { createTextResets, renderWithBreaks, TypingStyle } from '../lib/renderText';
import { patchChildren, renderHtml, type VNode } from '../lib/renderHtml';
import { useHostedComponents } from '../lib/hostedComponents';
import { useMagidStyle } from '../lib/magidStyle';
import { deferMsOf } from '../lib/defer';
import { useMagidHost, useMagidInstance, useMagidStore, usePrefs } from '../store/magidStore';
import { useImpliedClasses } from '../hooks/useImpliedClasses';
import { DetachedElement } from './DetachedElement';
import { MagidImage } from './MagidImage';
import { StreamText } from './StreamText';

// A narration, typed out. Its host is rct's `div.magid-default-narration`; its content is the core's tree, patched
// into the host at each typing step (lib/renderHtml.ts), with detached elements and streams as components at their
// nodes. A deferred narration is placed by MagidRoot once its wait is over (*magidDefer), as rct shows it then.
@Component({
  selector: 'div[magidNarrationText]',
  host: { '[attr.class]': 'classes()' },
  template: '',
})
export class NarrationText {
  readonly data = input.required<NarrationResponse>();
  readonly complete = output<void>();

  private readonly prefs = usePrefs();
  private readonly host = useMagidHost();
  private readonly typingTexts = useMagidInstance().typingTexts;
  private readonly hosted = useHostedComponents();
  private readonly resets = createTextResets();
  private readonly rawText = computed(() => this.data().narration ?? this.data().text ?? '');
  private readonly deferMs = computed(() => deferMsOf(this.data().defer));
  private readonly skipTimelines = signal(this.prefs.getBoolean(PREF_KEYS.NARRATION_IGNORE_TEXT_TL));
  private readonly className = useImpliedClasses(() => this.data().class);
  private readonly htmlPolicy = useMagidStore((s) => s.htmlPolicy);
  private readonly baseUrl = useMagidStore((s) => s.baseUrl);
  private readonly fileRequestToken = useMagidStore((s) => s.fileRequestToken);
  // Detached elements (e.g. an <img> inside the text) go where their anchor is.
  private readonly detached = computed(() => this.data()['detached-elements']);
  private readonly anchors = computed(() => (this.detached() ?? []).map((d) => d['text-anchor'] ?? ''));
  // Tags and anchors are parsed once; the typewriter only sees the visible text, so they appear whole, never typed out.
  private readonly prepared = computed(() => prepareDisplayText(
    this.rawText(), this.htmlPolicy(), { baseUrl: this.baseUrl(), fileRequestToken: this.fileRequestToken(), anchors: this.anchors() },
  ));
  private readonly typingConfig = computed(() => getConsequentalTypingConfig(this.className()));
  private readonly displayed = useTypewriter(
    () => this.prepared().timeline, () => this.skipTimelines(), () => this.typingConfig(),
  );
  private readonly cleanText = computed(() => resolveCleanText(this.prepared().timeline));
  private readonly typing = computed(() => this.displayed() !== this.cleanText());
  private readonly completed = computed(() => this.deferMs() === 0 && this.displayed() === this.cleanText());
  protected readonly classes = computed(() => ['magid-default-narration', this.className()].filter(Boolean).join(' '));

  private readonly typingStyle = computed((): TypingStyle | undefined => {
    const config = this.typingConfig();
    const className = this.className();
    let typingStyle: TypingStyle | undefined = undefined;
    if ( config.typeEachLetter ) {
      typingStyle = TypingStyle.byLetter;
    }
    if ( config.typeEachLetter && className?.includes(("animate-independent") ) ) {
      typingStyle = TypingStyle.byLetterIsolating;
    }
    if ( config.typeEachWord ) {
      typingStyle = TypingStyle.byWord;
    }
    if ( config.typeEachWord && className?.includes(("animate-independent") ) ) {
      typingStyle = TypingStyle.byWordIsolating;
    }
    return typingStyle;
  });

  constructor() {
    const element = inject(ElementRef).nativeElement as HTMLElement;
    const renderer = inject(Renderer2);
    useMagidStyle(() => {
      const css = this.data().css;
      return css ? parseMagidCss(css) : undefined;
    });

    // The window in the full app; the Magid area (while it has focus) when embedded.
    const keyTarget = this.host.keyTarget;
    const handler = (e: Event) => {
      // an Esc that closes a dialog skips nothing
      const target = e.composedPath()[0];
      if (e.defaultPrevented || (target instanceof Element && target.closest('[role="dialog"]'))) return;
      if ((e as KeyboardEvent).key === 'Escape') this.skipTimelines.set(true);
    };
    keyTarget.addEventListener('keydown', handler);
    inject(DestroyRef).onDestroy(() => keyTarget.removeEventListener('keydown', handler));

    // Known to the shortcuts (useShortcuts): Esc skips this text before it collapses the menu.
    effect((onCleanup) => {
      if (!this.typing()) return;
      const text = {};
      this.typingTexts.add(text);
      onCleanup(() => { this.typingTexts.delete(text); });
    });

    let completionReported = false;
    effect(() => {
      if (!this.completed() || completionReported) return;
      completionReported = true;
      untracked(() => this.complete.emit());
    });

    effect(() => {
      const data = this.data();
      const nodes = truncateHtml(this.prepared().nodes, this.displayed().length);
      const typingStyle = this.typingStyle();
      const animationResets = this.typingConfig().animationResets;
      const detached = this.detached();
      untracked(() => {
        const vnodes: VNode[] = [];
        // `<show image="…">`: the narration's own image; its class and css stay on the narration.
        if (data.image) {
          vnodes.push({
            tag: 'div', attributes: { class: 'magid-narration-image' },
            children: [this.hosted.host('narration-image', MagidImage, 'img', { data: { image: data.image } })],
          });
        }
        vnodes.push(...renderHtml(
          nodes,
          (text, isLast) =>
            // The reveal effects (last letters/words) belong at the reveal edge; the isolating ones apply everywhere.
            isLast || typingStyle === TypingStyle.byLetterIsolating || typingStyle === TypingStyle.byWordIsolating
              ? renderWithBreaks(text, typingStyle, animationResets, this.resets)
              : renderWithBreaks(text),
          (anchor) => {
            const d = detached?.find((e) => e['text-anchor'] === anchor);
            return d && DetachedElement(this.hosted, `anchor|${anchor}`, d);
          },
          (id) => this.hosted.host(`stream|${id}`, StreamText, 'span', { id }),
        ));
        patchChildren(renderer, element, vnodes);
        this.hosted.sweep();
      });
    });
  }
}
