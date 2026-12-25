import { Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal } from '@angular/core';
import { fetchServerStats, javaHashCode } from '../api/magidClient';
import type { ServerStats, ServerStatsSession } from '@magiden/client-core';
import { useMagidStore, useMagidStoreApi } from '../store/magidStore';
import styles from './ServerStatsDashboard.module.css';
import { MagidLogo } from './MagidLogo';
import { useDialogFocus } from '../ui/useDialogFocus';

const KNOWN_HEADER_KEYS = new Set([
  'session-count', 'session-max', 'session-ttl', 'session-short-ttl',
  'session-next-evict', 'session-next-evict-explanation',
]);

const KNOWN_SESSION_KEYS = new Set([
  'is-admin', 'uid-hash', 'file-path', 'is-short-lived',
  'command-count', 'file-request-count', 'last-active-time', 'last-active-time-explanation',
]);

const POLL_OPTIONS = [2, 5, 10, 30] as const;
type PollSeconds = typeof POLL_OPTIONS[number];

function fmtMs(ms: number): string {
  if (ms < 1_000) return `${ms}ms`;
  if (ms < 60_000) return `${Math.round(ms / 1_000)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  if (m < 60) return s ? `${m}m ${s}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h}h ${rm}m` : `${h}h`;
}

// a limit the server may withhold (-1)
function fmtLimit(ms: number): string {
  return ms < 0 ? '—' : fmtMs(ms);
}

function relTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 0) return `in ${fmtMs(-diff)}`;
  if (diff < 3_000) return 'just now';
  return `${fmtMs(diff)} ago`;
}

function capColorClass(ratio: number): string {
  if (ratio < 0.6) return styles.ok;
  if (ratio < 0.8) return styles.warn;
  if (ratio < 0.9) return styles.high;
  return styles.crit;
}

function hexHash(n: number): string {
  return (n >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function fileName(p: string): string {
  return p.replace(/\\/g, '/').split('/').pop() ?? p;
}

function extraEntries(obj: Record<string, unknown>, known: Set<string>): [string, unknown][] {
  return Object.entries(obj).filter(([k]) => !known.has(k));
}

function renderVal(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

@Component({
  selector: 'tr[magidSessionRow]',
  host: { role: 'row', '[attr.class]': 'isMine() ? styles.myRow : null' },
  template: `
    <td role="cell" data-label="UID">
      <span [attr.class]="styles.hashChip" [attr.title]="'' + s()['uid-hash']">{{ hexHash(s()['uid-hash']) }}</span>
      @if (isMine()) { <span [attr.class]="styles.meBadge">you</span> }
    </td>
    <td role="cell" data-label="Story file">
      <span [attr.class]="styles.filepath" [attr.title]="s()['file-path']">{{ fileName(s()['file-path']) }}</span>
    </td>
    <td role="cell" data-label="Role">
      @if (s()['is-admin']) { <span class="mg-badge" data-role="admin">Admin</span> }
      @else { <span class="mg-badge" data-role="player">User</span> }
    </td>
    <td role="cell" data-label="Type">
      @if (s()['is-short-lived']) { <span [attr.class]="styles.badge + ' ' + styles.badgeShort">Short</span> }
      @else { <span [attr.class]="styles.muted">Standard</span> }
    </td>
    <td role="cell" [attr.class]="styles.num" data-label="Commands">{{ s()['command-count'] }}</td>
    <td role="cell" [attr.class]="styles.num" data-label="File reqs">{{ s()['file-request-count'] }}</td>
    <td role="cell" data-label="Last active">
      <span [attr.title]="localeString(s()['last-active-time'])">{{ relTime(s()['last-active-time']) }}</span>
    </td>
    @for (k of extraKeys(); track k) {
      <td role="cell" [attr.data-label]="k">{{ renderVal(s()[k]) }}</td>
    }
    <td role="cell" [attr.class]="styles.actionCell">
      @if (isMine()) {
        @if (confirming()) {
          <span [attr.class]="styles.confirmInline">
            End session?<button [attr.class]="styles.confirmYes" (click)="end()" [disabled]="ending()">{{ ending() ? '…' : 'Yes' }}</button>
            <button [attr.class]="styles.confirmNo" (click)="confirming.set(false)" [disabled]="ending()">No</button>
          </span>
        } @else {
          <button [attr.class]="styles.endSessionBtn" (click)="confirming.set(true)">End session</button>
        }
      }
    </td>
  `,
})
export class SessionRow {
  readonly s = input.required<ServerStatsSession>({ alias: 'session' });
  readonly extraKeys = input.required<string[]>();
  readonly isMine = input.required<boolean>();
  readonly endSession = input.required<() => Promise<void>>();
  protected readonly styles = styles;
  protected readonly hexHash = hexHash;
  protected readonly fileName = fileName;
  protected readonly relTime = relTime;
  protected readonly renderVal = renderVal;
  protected readonly confirming = signal(false);
  protected readonly ending = signal(false);

  protected localeString(ts: number): string {
    return new Date(ts).toLocaleString();
  }

  protected async end(): Promise<void> {
    this.ending.set(true);
    await this.endSession()();
    this.ending.set(false);
    this.confirming.set(false);
  }
}

@Component({
  selector: 'div[magidServerStatsDashboard]',
  imports: [MagidLogo, SessionRow],
  host: { '[attr.class]': "styles.overlay + ' mg-chrome'", role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Server stats' },
  template: `
      <!-- Top bar -->
      <div [attr.class]="styles.topbar">
        <svg magidLogo [variant]="'plain'" [className]="styles.titleIcon"></svg>
        <h1 [attr.class]="styles.title">Server Stats</h1>
        @if (fetching()) { <span [attr.class]="styles.pulse" title="Refreshing…"></span> }
        <div [attr.class]="styles.pollGroup">
          @for (s of pollOptions; track s) {
            <button [attr.class]="styles.pollBtn + ' ' + (pollSecs() === s ? styles.pollBtnActive : '')"
                    (click)="pollSecs.set(s)">{{ s }}s</button>
          }
        </div>
        <button [attr.class]="styles.refreshBtn" (click)="doFetch()" [disabled]="fetching()" title="Refresh now">↻</button>
        <button [attr.class]="styles.closeBtn" (click)="close.emit()" title="Close">✕</button>
      </div>

      <!-- Scrollable content -->
      <div [attr.class]="styles.content">
        @if (error()) { <div [attr.class]="styles.errorBanner">{{ error() }}</div> }

        @if (header(); as h) {
          <!-- Stat cards -->
          <div [attr.class]="styles.cards">
            <div [attr.class]="styles.card">
              <div [attr.class]="styles.cardLabel">Sessions</div>
              <div [attr.class]="styles.cardValue + ' ' + (hasMax() ? capColorClass(capacity()) : '')">
                {{ h['session-count'] }}@if (hasMax()) {<span [attr.class]="styles.cardOf"> / {{ h['session-max'] }}</span>}
              </div>
              @if (hasMax()) {
                <div [attr.class]="styles.capBar">
                  <div [attr.class]="styles.capFill + ' ' + capColorClass(capacity())" [style.width]="capWidth()"></div>
                </div>
                <div [attr.class]="styles.cardSub">{{ (capacity() * 100).toFixed(0) }}% capacity</div>
              } @else {
                <div [attr.class]="styles.cardSub">limit shown to moderators</div>
              }
            </div>

            <div [attr.class]="styles.card">
              <div [attr.class]="styles.cardLabel">Session TTL</div>
              <div [attr.class]="styles.cardValue">{{ fmtLimit(h['session-ttl']) }}</div>
              <div [attr.class]="styles.cardSub">{{ h['session-ttl'] < 0 ? 'shown to moderators' : 'idle timeout' }}</div>
            </div>

            <div [attr.class]="styles.card">
              <div [attr.class]="styles.cardLabel">Short-lived TTL</div>
              <div [attr.class]="styles.cardValue">{{ fmtLimit(h['session-short-ttl']) }}</div>
              <div [attr.class]="styles.cardSub">{{ h['session-short-ttl'] < 0 ? 'shown to moderators' : 'for unauthenticated' }}</div>
            </div>

            <div [attr.class]="styles.card">
              <div [attr.class]="styles.cardLabel">Next Eviction</div>
              <div [attr.class]="styles.cardValue">{{ hasEvict() ? relTime(h['session-next-evict']) : '—' }}</div>
              <div [attr.class]="styles.cardSub" [attr.title]="hasEvict() ? h['session-next-evict-explanation'] : null">
                {{ hasEvict() ? timeString(h['session-next-evict']) : hasMax() ? 'none scheduled' : 'shown to moderators' }}
              </div>
            </div>
          </div>

          <!-- Extra header fields -->
          @if (extraHeader().length > 0) {
            <div [attr.class]="styles.section">
              <div [attr.class]="styles.sectionTitle">Additional server info</div>
              <div [attr.class]="styles.kvGrid">
                @for (kv of extraHeader(); track kv[0]) {
                  <div [attr.class]="styles.kvRow">
                    <span [attr.class]="styles.kvKey">{{ kv[0] }}</span>
                    <span [attr.class]="styles.kvVal">{{ renderVal(kv[1]) }}</span>
                  </div>
                }
              </div>
            </div>
          }
        }

        <!-- Sessions table -->
        @if (stats(); as stats) {
          <div [attr.class]="styles.section">
            <div [attr.class]="styles.sectionTitle">
              Sessions<span [attr.class]="styles.sectionCount">{{ stats.sessions.length }}</span>
            </div>
            @if (stats.sessions.length === 0) {
              <div [attr.class]="styles.empty">No active sessions</div>
            } @else {
              <div [attr.class]="styles.tableWrap">
                <table [attr.class]="styles.table" role="table">
                  <thead>
                    <tr>
                      <th>UID</th>
                      <th>Story file</th>
                      <th>Role</th>
                      <th>Type</th>
                      <th>Commands</th>
                      <th>File reqs</th>
                      <th>Last active</th>
                      @for (k of extraSessionKeys(); track k) { <th>{{ k }}</th> }
                      <th><span [attr.class]="styles.visuallyHidden">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of stats.sessions; track $index) {
                      <tr magidSessionRow [session]="s" [extraKeys]="extraSessionKeys()"
                          [isMine]="myHash() !== null && s['uid-hash'] === myHash()" [endSession]="endMySession"></tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }

        <!-- Footer -->
        @if (updatedAt(); as updatedAt) {
          <div [attr.class]="styles.footer">Last updated: {{ updatedAt.toLocaleTimeString() }}</div>
        }
      </div>
  `,
})
export class ServerStatsDashboard {
  readonly baseUrl = input.required<string>();
  readonly close = output<void>();
  protected readonly styles = styles;
  protected readonly pollOptions = POLL_OPTIONS;
  protected readonly fmtLimit = fmtLimit;
  protected readonly relTime = relTime;
  protected readonly capColorClass = capColorClass;
  protected readonly renderVal = renderVal;

  private readonly store = useMagidStoreApi();
  private readonly sessionId = useMagidStore((s) => s.sessionId);
  protected readonly myHash = computed(() => { const id = this.sessionId(); return id !== null ? javaHashCode(id) : null; });
  protected readonly stats = signal<ServerStats | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly updatedAt = signal<Date | null>(null);
  protected readonly pollSecs = signal<PollSeconds>(5);
  protected readonly fetching = signal(true);  // the dashboard opens fetching
  private readonly dialog = signal(inject(ElementRef) as ElementRef<HTMLElement>);
  private destroyed = false;

  protected readonly endMySession = async () => { await this.store.getState().endSession(); this.close.emit(); };

  // Extra dynamic columns derived from all sessions
  protected readonly extraSessionKeys = computed(() => {
    const stats = this.stats();
    if (!stats) return [];
    const keys = new Set<string>();
    for (const s of stats.sessions) for (const k of Object.keys(s)) if (!KNOWN_SESSION_KEYS.has(k)) keys.add(k);
    return Array.from(keys);
  });
  protected readonly header = computed(() => this.stats()?.header);
  // Below moderator the server withholds the limits: -1, and 0 for the next eviction (StorySessionManager.getStats).
  protected readonly hasMax = computed(() => { const h = this.header(); return !!h && h['session-max'] > 0; });
  protected readonly capacity = computed(() => {
    const h = this.header();
    return h && this.hasMax() ? h['session-count'] / h['session-max'] : 0;
  });
  protected readonly capWidth = computed(() => `${Math.min(this.capacity() * 100, 100).toFixed(1)}%`);
  protected readonly hasEvict = computed(() => { const h = this.header(); return !!h && h['session-next-evict'] > 0; });
  protected readonly extraHeader = computed(() => {
    const h = this.header();
    return h ? extraEntries(h as unknown as Record<string, unknown>, KNOWN_HEADER_KEYS) : [];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.destroyed = true; });
    // Fetch on mount and whenever baseUrl/sessionId changes
    effect(() => {
      this.baseUrl();
      this.sessionId();
      void this.load();
    });
    // Polling
    effect((onCleanup) => {
      const id = setInterval(() => void this.doFetch(), this.pollSecs() * 1_000);
      onCleanup(() => clearInterval(id));
    });
    // a dialog: focus inside, Tab trapped, Esc closes, focus back to the opener (magid-ui-kit.md §5.11)
    useDialogFocus(this.dialog, () => this.close.emit());
  }

  // The stats arrive (or fail) later: nothing here changes state before the server answered.
  private load(): Promise<void> {
    return fetchServerStats(this.baseUrl(), this.sessionId() ?? undefined).then(
      (data) => {
        if (this.destroyed) return;
        this.stats.set(data);
        this.error.set(null);
        this.updatedAt.set(new Date());
      },
      (e: unknown) => { if (!this.destroyed) this.error.set(e instanceof Error ? e.message : 'Request failed'); },
    ).finally(() => { if (!this.destroyed) this.fetching.set(false); });
  }

  protected doFetch(): Promise<void> {
    this.fetching.set(true);
    return this.load();
  }

  protected timeString(ts: number): string {
    return new Date(ts).toLocaleTimeString();
  }
}
