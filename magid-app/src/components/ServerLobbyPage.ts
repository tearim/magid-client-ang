import { Component, computed, input, output } from '@angular/core';
import { useMagidStore, useMagidStoreApi, useMountOptions, useUrlHistory } from '../store/magidStore';
import { storyAllowed } from '../embed/options';
import { serverTints } from '../ui/serverTints';
import styles from './ServerLobbyPage.module.css';
import { MagidLogo } from './MagidLogo';

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

// One story: its name and file; ▶ Begin shows on hover and keyboard focus (always on touch screens).
@Component({
  selector: 'li[magidStoryCard]',
  host: { '[attr.class]': "'mg-card mg-card--hover ' + styles.story" },
  template: `
    <span [attr.class]="styles.storyName">
      {{ title() }}<span [attr.class]="styles.storyFile">{{ detail() }}</span>
    </span>
    <span [attr.class]="styles.actions">
      <button type="button" class="mg-btn mg-btn--sm mg-ghost mg-btn--confirm" [disabled]="disabled()"
              (click)="begin.emit()" [attr.aria-label]="'Begin ' + title()">▶ Begin</button>
    </span>
  `,
})
export class StoryCard {
  readonly title = input.required<string>();
  readonly detail = input.required<string>();
  readonly disabled = input(false);
  readonly begin = output<void>();
  protected readonly styles = styles;
}

/**
 * The server lobby: who the server is, and the stories to begin there: the one the server starts with, the last five
 * played on it, then all it lists (the last two only where the player may choose a story). A new session waits here;
 * its first scene shows when the player begins the default story.
 *
 * With the client's stories closed (config.json, `client-stories`), it offers only those the server lists, and not
 * the default story, which may be another; where the player may not choose, the default story is all there is.
 * The host is rct's root div.
 */
@Component({
  selector: 'div[magidServerLobbyPage]',
  imports: [MagidLogo, StoryCard],
  host: { '[attr.class]': "styles.root + ' mg-chrome'" },
  template: `
    <div [attr.class]="'mg-card ' + (tint() !== undefined ? 'mg-tint' : '') + ' ' + styles.card" [attr.data-cat]="tint()">
      @if (serverIcon(); as icon) {
        <img [src]="icon" [attr.class]="styles.icon" alt="" aria-hidden="true" />
      } @else {
        <svg magidLogo [variant]="'plain'" [className]="styles.logo"></svg>
      }

      <div [attr.class]="styles.nameRow">
        <h1 [attr.class]="styles.name">{{ serverName() ?? 'Magid Server' }}</h1>
        @if (serverVersion()) { <span class="mg-badge">v{{ serverVersion() }}</span> }
      </div>

      @if (serverDescription()) { <p [attr.class]="styles.description">{{ serverDescription() }}</p> }
    </div>

    @if (!(closedStories && canChoose())) {
      <section [attr.class]="styles.section" aria-labelledby="mg-lobby-start">
        <h2 id="mg-lobby-start" [attr.class]="styles.sectionTitle">Begin</h2>
        <ul [attr.class]="styles.stories">
          <li magidStoryCard [title]="'Default story'" [detail]="'the one the server starts with'" (begin)="begin()"
              [disabled]="isLoading()"></li>
        </ul>
      </section>
    }

    @if (canChoose() && played().length > 0) {
      <section [attr.class]="styles.section" aria-labelledby="mg-lobby-played">
        <h2 id="mg-lobby-played" [attr.class]="styles.sectionTitle">Last played</h2>
        <ul [attr.class]="styles.stories">
          @for (story of played(); track story.path) {
            <li magidStoryCard [title]="story.name || fileName(story.path)" [detail]="story.path"
                (begin)="begin(story.path)" [disabled]="isLoading()"></li>
          }
        </ul>
      </section>
    }

    @if (canChoose()) {
      <section [attr.class]="styles.section" aria-labelledby="mg-lobby-all">
        <h2 id="mg-lobby-all" [attr.class]="styles.sectionTitle">
          {{ closedStories ? 'Stories' : 'All stories' }} <span [attr.class]="styles.storyCount">{{ stories().length }}</span>
        </h2>
        @if (stories().length > 0) {
          <ul [attr.class]="styles.stories">
            @for (story of stories(); track story.path) {
              <li magidStoryCard [title]="story.name || fileName(story.path)" [detail]="story.path"
                  (begin)="begin(story.path)" [disabled]="isLoading()"></li>
            }
          </ul>
        } @else {
          <p [attr.class]="styles.noStories">
            {{ closedStories ? 'This server lists none of the stories offered here.' : 'This server lists no stories.' }}
          </p>
        }
      </section>
    }
  `,
})
export class ServerLobbyPage {
  protected readonly styles = styles;
  protected readonly fileName = fileName;
  private readonly store = useMagidStoreApi();
  private readonly baseUrl = useMagidStore((s) => s.baseUrl);
  protected readonly serverName = useMagidStore((s) => s.serverName);
  protected readonly serverVersion = useMagidStore((s) => s.serverVersion);
  protected readonly serverDescription = useMagidStore((s) => s.serverDescription);
  protected readonly serverIcon = useMagidStore((s) => s.serverIcon);
  private readonly xmlList = useMagidStore((s) => s.xmlList);
  protected readonly isLoading = useMagidStore((s) => s.isLoading);
  protected readonly canChoose = useMagidStore((s) => s.can('set-xml') && s.mayUse('choose-story'));
  private readonly urlHistory = useUrlHistory();
  private readonly mountOptions = useMountOptions();
  protected readonly closedStories = !!this.mountOptions.stories;
  // rct reads the history at each render; here at each change of the store's state (a story begun is remembered then)
  private readonly state = useMagidStore();

  private readonly servers = computed(() => { this.state(); return this.urlHistory.entries(); });
  private readonly here = computed(() => this.servers().findIndex((server) => server.url === this.baseUrl()));
  protected readonly tint = computed(() => {
    const here = this.here();
    return here >= 0 ? serverTints(this.servers().map((server) => server.url))[here] : undefined;
  });
  protected readonly played = computed(() => {
    const here = this.here();
    return (here >= 0 ? this.servers()[here].stories : []).filter((story) => storyAllowed(this.mountOptions, story.path));
  });
  protected readonly stories = computed(() =>
    (Array.isArray(this.xmlList()) ? this.xmlList() : []).filter((story) => storyAllowed(this.mountOptions, story.path)));

  protected begin(path?: string): void {
    void this.store.getState().beginStory(path);
  }
}

