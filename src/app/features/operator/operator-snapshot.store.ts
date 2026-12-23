import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked, DestroyRef } from '@angular/core';
import type { Subscription } from 'rxjs';

import { TokenStoreService } from "../../core/token-store.service";
import { OperatorTrackingService, ageOperatorSnapshot, summarizeVehicles, type OperatorSnapshot } from './operator-tracking.service';

/** Page-local snapshot: refresh only on an intentional visit or action; age locally without database polling. */
@Injectable()
export class OperatorSnapshotStore {
  private readonly api = inject(OperatorTrackingService);
  private readonly tokens = inject(TokenStoreService);
  private readonly snapshot = signal<OperatorSnapshot | null>(null);
  private readonly now = signal(performance.now());
  private readonly state = signal<'idle' | 'loading' | 'available' | 'unavailable' | 'forbidden'>('idle');
  private active = false;
  private token = this.tokens.accessToken();
  private subscription?: Subscription;
  private ticker?: ReturnType<typeof setInterval>;

  readonly view = computed(() => {
    const snapshot = this.snapshot();
    return snapshot ? { snapshotAt: snapshot.snapshotAt, ...ageOperatorSnapshot(snapshot, this.now()) } : null;
  });
  readonly summary = computed(() => {
    const view = this.view();
    return view ? summarizeVehicles(view.vehicles) : null;
  });
  readonly status = computed(() => this.view()?.expired ? 'expired' as const : this.state());

  constructor() {
    effect(() => {
      const token = this.tokens.accessToken();
      if (token !== this.token) {
        this.token = token;
        untracked(() => { if (this.active) this.refresh(); else this.stop(); });
      }
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  start(): void {
    this.active = true;
    this.refresh();
  }

  stop(): void {
    this.active = false;
    this.clear();
    this.state.set('idle');
  }

  refresh(): void {
    this.clear();
    if (!this.active) return;
    const token = this.tokens.accessToken();
    if (!token) {
      this.state.set('unavailable');
      return;
    }
    this.state.set('loading');
    this.subscription = this.api.readSnapshot().subscribe({
      next: snapshot => {
        if (!this.active || token !== this.tokens.accessToken()) return;
        this.now.set(performance.now());
        this.snapshot.set(snapshot);
        this.state.set('available');
        this.ticker = setInterval(() => this.now.set(performance.now()), 1000);
      },
      error: (error: unknown) => {
        if (!this.active || token !== this.tokens.accessToken()) return;
        this.state.set(error instanceof HttpErrorResponse && [401, 403].includes(error.status) ? 'forbidden' : 'unavailable');
      },
    });
  }

  private clear(): void {
    this.subscription?.unsubscribe();
    this.subscription = undefined;
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.snapshot.set(null);
  }
}
