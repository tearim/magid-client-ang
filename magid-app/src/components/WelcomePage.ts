import { Component, computed, input, output } from '@angular/core';
import { useMagidStore } from '../store/magidStore';
import styles from './WelcomePage.module.css';
import { MagidLogo } from './MagidLogo';
import type { ServerEntry } from '../prefs/prefHelper';
import { serverTints } from '../ui/serverTints';

// "host:port" of an absolute address; a relative one (a proxy path such as /magid) as it is
function hostOf(url: string): string {
  try {
    return /^[a-z][a-z\d+.-]*:\/\//i.test(url) ? new URL(url).host : url;
  } catch {
    return url;
  }
}

// The client lobby (no session): the remembered servers, Connect. The host is rct's root div.
@Component({
  selector: 'div[magidWelcomePage]',
  imports: [MagidLogo],
  host: { '[attr.class]': "styles.root + ' mg-chrome'" },
  template: `
    <div [attr.class]="styles.card">
      @if (serverIcon(); as icon) {
        <img [src]="icon" [attr.class]="styles.serverIcon" alt="" aria-hidden="true" />
      } @else {
        <svg magidLogo [className]="styles.logo"></svg>
      }

      <h1 [attr.class]="styles.title">{{ serverName() ?? 'Welcome to the Magid Client' }}</h1>

      @if (serverDescription()) {
        <p [attr.class]="styles.body">{{ serverDescription() }}</p>
      }

      @if (serversFixed()) {
        @if (servers().length > 1) {
          <p [attr.class]="styles.body">Choose a server to connect to.</p>
        } @else {
          <p [attr.class]="styles.body">
            Press <button type="button" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral" (click)="connectFunction.emit()"
                          [disabled]="connectDisabled()">Connect</button> to begin.
          </p>
        }
      } @else {
        <p [attr.class]="styles.body">
          Press <button type="button" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral" (click)="connectFunction.emit()"
                        [disabled]="connectDisabled()">Connect</button> to connect to a Magid server.
          Press <button type="button" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral"
                        (click)="optionsFunction.emit()">Options</button> if you need to set the server address.
        </p>
      }

      @if (servers().length > (serversFixed() ? 1 : 0) && hasConnectTo()) {
        <ul [attr.class]="styles.servers" [attr.aria-label]="serversFixed() ? 'Servers' : 'Servers you connected to before'">
          @for (server of servers(); track server.url; let i = $index) {
            <li [attr.class]="'mg-card mg-card--hover mg-tint ' + styles.server" [attr.data-cat]="tints()[i]">
              <span [attr.class]="styles.serverName">
                {{ server.name ?? hostOf(server.url) }}@if (server.name) { <span [attr.class]="styles.serverHost">&#64;{{ hostOf(server.url) }}</span> }
              </span>
              <!-- shown on hover and keyboard focus; always on touch screens (no hover-only controls) -->
              <span [attr.class]="styles.actions">
                <button type="button" class="mg-btn mg-btn--sm mg-ghost mg-btn--neutral"
                        [disabled]="connectDisabled()" (click)="connectTo.emit(server.url)"
                        [attr.aria-label]="'Connect to ' + (server.name ?? hostOf(server.url))">Connect</button>
              </span>
            </li>
          }
        </ul>
      }

      @if (!serversFixed()) {
        <p [attr.class]="'mg-card mg-msg mg-msg--warning ' + styles.warning">
          <span class="mg-msg__icon" aria-hidden="true">⚠</span>Be careful with unknown servers — they can contain malicious content.
        </p>
      }
    </div>
  `,
})
export class WelcomePage {
  readonly connectDisabled = input(false);
  /** Servers connected to before, newest first; with `serversFixed`, the client's own. */
  readonly servers = input<ServerEntry[]>([]);
  /**
   * The client's servers are closed or bound (config.json): `servers` are the only ones, there is no address to set
   * and no unknown server to warn about.
   */
  readonly serversFixed = input(false);
  /** Whether connectTo is listened to (rct: whether the prop is given). */
  readonly hasConnectTo = input(true);
  readonly connectFunction = output<void>();
  readonly optionsFunction = output<void>();
  /** Connects to a listed server (its stories are listed in the server lobby). */
  readonly connectTo = output<string>();

  protected readonly styles = styles;
  protected readonly hostOf = hostOf;
  protected readonly serverName = useMagidStore((s) => s.serverName);
  protected readonly serverDescription = useMagidStore((s) => s.serverDescription);
  protected readonly serverIcon = useMagidStore((s) => s.serverIcon);
  protected readonly tints = computed(() => serverTints(this.servers().map((server) => server.url)));
}
