import { Component, computed, effect, type ElementRef, input, Renderer2, inject, untracked, viewChild } from '@angular/core';
import {
  getConsequentalTypingConfig, prepareDisplayText, resolveCleanText, truncateHtml, type CommandResponse,
  type MenuResponse,
} from '@magiden/client-core';
import { CommandButton } from './CommandButton';
import { DetachedElement } from './DetachedElement';
import { StreamText } from './StreamText';
import { useAudio } from '../hooks/useAudio';
import { useTypewriter } from '../hooks/useTypewriter';
import { PREF_KEYS } from '../prefs/prefHelper';
import { useMagidCommand } from '../hooks/useMagidCommand';
import { useMagidHost, useMagidStore, usePrefs } from '../store/magidStore';
import { renderWithBreaks } from '../lib/renderText';
import { patchChildren, renderHtml, type VNode } from '../lib/renderHtml';
import { useHostedComponents } from '../lib/hostedComponents';
import { useImpliedClasses } from '../hooks/useImpliedClasses';
import { deferMsOf, MagidDefer } from '../lib/defer';

// The menu: its description (typed out, with its detached elements) and its choices. The host is rct's
// `div.magid-menu-textarea`.
@Component({
  selector: 'div[magidMenuScene]',
  imports: [CommandButton, MagidDefer],
  host: { class: 'magid-menu-textarea' },
  template: `
    @if (rawDesc()) {
      <div #desc class="magid-menu-description"></div>
    }
    <div class="magid-menu-buttons">
      @for (opt of options(); track opt['command-name']; let i = $index) {
        <button *magidDefer="deferOf(opt)" magidCommandButton [data]="opt" [positionClass]="positionOf(i)"
                (send)="sendCmd($event)"></button>
      }
    </div>
  `,
})
export class MenuScene {
  readonly data = input.required<MenuResponse>();

  protected readonly sendCmd = useMagidCommand();
  private readonly fileRequestToken = useMagidStore((s) => s.fileRequestToken);
  private readonly descRef = viewChild<ElementRef<HTMLDivElement>>('desc');
  private readonly prefs = usePrefs();
  private readonly host = useMagidHost();
  private readonly hosted = useHostedComponents();
  private readonly volume = (() => {
    const storedVolume = parseFloat(this.prefs.get(PREF_KEYS.MUSIC_VOLUME, ''));
    return isNaN(storedVolume) ? 0.8 : storedVolume;
  })();
  private readonly skipTimelines = this.prefs.getBoolean(PREF_KEYS.NARRATION_IGNORE_TEXT_TL);
  protected readonly rawDesc = computed(() => this.data()['menu-description'] ?? '');
  private readonly htmlPolicy = useMagidStore((s) => s.htmlPolicy);
  private readonly baseUrl = useMagidStore((s) => s.baseUrl);
  private readonly detachedElements = computed(() => this.data()['detached-elements']);
  private readonly anchorEls = computed(
    () => (this.detachedElements() ?? []).filter((d) => d.detached === 'by-anchor' && d['text-anchor']),
  );
  private readonly anchors = computed(() => this.anchorEls().map((d) => d['text-anchor'] ?? ''));
  // Anchors become single units of the timeline, so a by-anchor element appears whole when its turn comes.
  private readonly prepared = computed(() => prepareDisplayText(
    this.rawDesc(), this.htmlPolicy(), { baseUrl: this.baseUrl(), fileRequestToken: this.fileRequestToken(), anchors: this.anchors() },
  ));
  private readonly menuClass = useImpliedClasses(() => this.data()['menu-class']);
  private readonly typingConfig = computed(() => getConsequentalTypingConfig(this.menuClass()));
  private readonly displayed = useTypewriter(() => this.prepared().timeline, () => this.skipTimelines, () => this.typingConfig());
  // useTypewriter ends with the marker-free text, so compare with that (as NarrationText does).
  private readonly typingComplete = computed(() => this.displayed() === resolveCleanText(this.prepared().timeline));

  protected readonly options = computed(() => this.data()['menu-options'] ?? []);

  constructor() {
    const renderer = inject(Renderer2);

    useAudio(() => {
      const rawAudioSrc = this.data()['menu-background-music'];
      const fileRequestToken = this.fileRequestToken();
      if (!rawAudioSrc || !fileRequestToken) return rawAudioSrc;
      try {
        const u = new URL(rawAudioSrc);
        u.searchParams.set('file-request-token', fileRequestToken);
        return u.toString();
      } catch (e) {
        console.warn(`[magid] Invalid menu-background-music URL: ${rawAudioSrc}`, e);
        return undefined;
      }
    }, () => this.volume);

    effect(() => {
      const desc = this.descRef()?.nativeElement;
      const css = this.data()['menu-css'];
      if (!desc || !css) return;
      desc.style.cssText = css;

      // Handle special -mg- properties
      const wMatch = css.match(/-mg-window-width\s*:\s*(\d+)/);
      const hMatch = css.match(/-mg-window-height\s*:\s*(\d+)/);
      if (wMatch || hMatch) this.host.setWindowSize(wMatch ? Number(wMatch[1]) : undefined, hMatch ? Number(hMatch[1]) : undefined);
    });

    effect(() => {
      const desc = this.descRef()?.nativeElement;
      if (!desc) return;
      const nodes = truncateHtml(this.prepared().nodes, this.displayed().length);
      const detachedElements = this.detachedElements() ?? [];
      const anchorEls = this.anchorEls();
      const typingComplete = this.typingComplete();
      untracked(() => {
        const prependEls = detachedElements.filter((d) => d.detached === 'prepend');
        const appendEls = detachedElements.filter((d) => d.detached === 'append');
        const vnodes: VNode[] = [];
        prependEls.forEach((d, i) => push(vnodes, DetachedElement(this.hosted, `prepend-${i}`, d)));
        vnodes.push(...renderHtml(
          nodes,
          (text) => renderWithBreaks(text),
          (anchor) => {
            const d = anchorEls.find((e) => e['text-anchor'] === anchor);
            return d && DetachedElement(this.hosted, `anchor|${anchor}`, d);
          },
          (id) => this.hosted.host(`stream|${id}`, StreamText, 'span', { id }),
        ));
        if (typingComplete) appendEls.forEach((d, i) => push(vnodes, DetachedElement(this.hosted, `append-${i}`, d)));
        patchChildren(renderer, desc, vnodes);
        this.hosted.sweep();
      });
    });
  }

  protected deferOf(opt: CommandResponse): number {
    return deferMsOf(opt['command-defer']);
  }

  protected positionOf(i: number): string {
    return `button-${i + 1}-of-${this.options().length}`;
  }
}

function push(vnodes: VNode[], node: VNode | null): void {
  if (node) vnodes.push(node);
}
