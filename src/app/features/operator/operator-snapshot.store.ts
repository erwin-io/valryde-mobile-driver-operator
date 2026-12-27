import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked, DestroyRef } from '@angular/core';
import { Subscription, catchError, defaultIfEmpty, defer, map, of, take } from 'rxjs';

import { SessionService } from "../../core/session.service";
import { TokenStoreService } from "../../core/token-store.service";
import { OperatorTrackingService, ageOperatorSnapshot, summarizeVehicles, nextOperatorRefresh, operatorMinimumRefreshMs, type OperatorSnapshot } from './operator-tracking.service';

const failureBackoffMs = 15_000;
const maxBackoffMs = 60_000;
type SnapshotResult = { snapshot: OperatorSnapshot } | { error: unknown };

/** Owner-scoped, page-local snapshot renewal. No requests when left, hidden or offline.
 * Renew the existing tracking endpoint before known expiry; do not re-fetch business
 * records or extend an expired fix while awaiting a response.
 */
@Injectable()
export class OperatorSnapshotStore {
  private readonly api = inject(OperatorTrackingService);
  private readonly tokens = inject(TokenStoreService);
  private readonly session = inject(SessionService);
  private readonly snapshot = signal<{ token: string; value: OperatorSnapshot } | null>(null);
  private readonly now = signal(performance.now());
  private readonly state = signal<'idle' | 'loading' | 'available' | 'unavailable' | 'forbidden'>('idle');
  private readonly pending = signal(false);
  private active = false;
  private token = this.authorizedToken();
  private blocked = false;
  private failures = 0;
  private retryAt = -Infinity;
  private lastStart = -Infinity;
  private subscription?: Subscription;
  private ticker?: ReturnType<typeof setInterval>;
  private renewal?: ReturnType<typeof setTimeout>;
  private renewalAt = Infinity;

  readonly refreshing = this.pending.asReadonly();
  readonly view = computed(() => {
    const snapshot = this.snapshot();
    return snapshot && snapshot.token === this.authorizedToken()
      ? { snapshotAt: snapshot.value.snapshotAt, ...ageOperatorSnapshot(snapshot.value, this.now()) } : null;
  });
  readonly summary = computed(() => {
    const view = this.view();
    return view ? summarizeVehicles(view.vehicles) : null;
  });
  readonly status = computed(() => this.view()?.expired ? 'expired' as const :
    (!this.view() && this.state() === 'available' ? 'unavailable' as const : this.state()));

  private readonly visibilityChanged = () => {
    if (document.hidden) {
      this.disconnect();
    } else if (this.active) {
      this.schedule(performance.now());
    }
  };
  private readonly online = () => {
    if (this.active) this.schedule(performance.now());
  };
  private readonly offline = () => {
    this.cancelRequest();
    if (this.active && !this.snapshot()) this.state.set('unavailable');
  };

  constructor() {
    document.addEventListener('visibilitychange', this.visibilityChanged);
    window.addEventListener('online', this.online);
    window.addEventListener('offline', this.offline);
    effect(() => {
      const token = this.authorizedToken();
      if (token !== this.token) {
        this.token = token;
        untracked(() => {
          this.disconnect();
          this.resetAttempts();
          if (this.active) this.schedule(performance.now());
        });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', this.visibilityChanged);
      window.removeEventListener('online', this.online);
      window.removeEventListener('offline', this.offline);
      this.stop();
    });
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.token = this.authorizedToken();
    this.resetAttempts();
    this.schedule(performance.now());
  }

  stop(): void {
    this.active = false;
    this.disconnect();
    this.resetAttempts();
  }

  refresh(): void {
    if (!this.active) return;
    // Explicit retry can recheck a previously rejected scope, but the automatic
    // renewal never keeps hammering an unauthorized endpoint.
    this.blocked = false;
    this.schedule(performance.now());
  }

  private authorizedToken(): string | null {
    return this.session.activeRole() === 'OPERATOR' ? this.tokens.accessToken() : null;
  }

  private canRequest(): boolean {
    return this.active && !document.hidden && navigator.onLine && !this.blocked &&
      this.token !== null && this.token === this.authorizedToken();
  }

  private schedule(deadline: number, afterResponse = false): void {
    if (!this.canRequest()) {
      if (this.active && !document.hidden && !this.snapshot() && !this.blocked) this.state.set('unavailable');
      return;
    }
    // A manual press during a request is already being fulfilled by that request.
    if (this.subscription) return;
    const at = Math.max(deadline, this.lastStart + operatorMinimumRefreshMs, this.retryAt);
    if (at >= this.renewalAt) return;
    this.clearRenewal();
    if (at <= performance.now() && !afterResponse) {
      this.request();
    } else {
      this.renewalAt = at;
      this.renewal = setTimeout(() => this.request(), Math.max(0, at - performance.now()));
    }
  }

  private request(): void {
    this.clearRenewal();
    const token = this.token;
    if (this.subscription || !token || !this.canRequest()) return;
    this.lastStart = performance.now();
    if (!this.snapshot()) this.state.set('loading');
    this.pending.set(true);
    const request = new Subscription();
    this.subscription = request;
    request.add(defer(() => this.api.readSnapshot()).pipe(
      take(1),
      map((snapshot): SnapshotResult => ({ snapshot })),
      defaultIfEmpty({ error: new Error('Empty operator snapshot') } satisfies SnapshotResult),
      catchError((error: unknown) => of({ error } satisfies SnapshotResult)),
    ).subscribe(result => {
      if (this.subscription !== request) return;
      this.subscription = undefined;
      this.pending.set(false);
      if (!this.canRequest() || token !== this.authorizedToken()) return;
      this.now.set(performance.now());
      if ('snapshot' in result) {
        this.failures = 0;
        this.retryAt = -Infinity;
        this.snapshot.set({ token, value: result.snapshot });
        this.state.set('available');
        this.ticker ??= setInterval(() => this.now.set(performance.now()), 1000);
        // Even a very late response must finish its subscription before the next request.
        this.schedule(nextOperatorRefresh(result.snapshot), true);
      } else {
        const error = result.error;
        if (error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status)) {
          this.blocked = true;
          this.clearSnapshot();
          this.state.set('forbidden');
          return;
        }
        // The prior authorized response is only retained until its original
        // per-vehicle and whole-snapshot deadlines; never turn unknown into offline.
        this.failures++;
        this.retryAt = performance.now() + Math.min(maxBackoffMs, failureBackoffMs * 2 ** Math.min(2, this.failures - 1));
        this.state.set(this.snapshot() ? 'available' : 'unavailable');
        this.schedule(this.retryAt);
      }
    }));
  }

  private clearRenewal(): void {
    clearTimeout(this.renewal);
    this.renewal = undefined;
    this.renewalAt = Infinity;
  }

  private cancelRequest(): void {
    this.clearRenewal();
    this.subscription?.unsubscribe();
    this.subscription = undefined;
    this.pending.set(false);
  }

  private clearSnapshot(): void {
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.snapshot.set(null);
  }

  private disconnect(): void {
    this.cancelRequest();
    this.clearSnapshot();
    this.state.set('idle');
  }

  private resetAttempts(): void {
    this.blocked = false;
    this.failures = 0;
    this.retryAt = -Infinity;
    this.lastStart = -Infinity;
  }
}
