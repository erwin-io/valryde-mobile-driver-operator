import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError, timer, map } from 'rxjs';

import type { MobileRole } from '../../core/auth.models';
import { SessionService } from '../../core/session.service';
import { TokenStoreService } from '../../core/token-store.service';
import { OperatorSnapshotStore } from './operator-snapshot.store';
import { OperatorTrackingService, type OperatorSnapshot, type OperatorVehicle } from './operator-tracking.service';

const epoch = Date.parse('2026-12-23T10:00:00.000Z');
const iso = (ms: number) => new Date(epoch + ms).toISOString();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const row = (id: string, fix: number, lease: number): OperatorVehicle => ({
  jeepneyId: id, directionId: null, plateNo: id === a ? '1234567' : '12345678',
  trackerStatus: 'ONLINE', motionStatus: 'MOVING', locationStatus: 'CURRENT',
  routeCompliance: id === a ? 'OFF_ROUTE' : 'ON_ROUTE', availableUntil: iso(lease),
  position: { latitude: 10.31, longitude: 123.9, heading: 20, speedKph: 15, fixTime: iso(fix) },
});
const snapshot = (startedAt: number, snapshotAt: number, vehicles: OperatorVehicle[]): OperatorSnapshot => ({
  startedAt, snapshotAt: iso(snapshotAt), vehicles,
});

describe('OperatorSnapshotStore authorized renewal', () => {
  let store: OperatorSnapshotStore;
  let role: ReturnType<typeof signal<MobileRole | null>>;
  let token: ReturnType<typeof signal<string | null>>;
  let hidden: ReturnType<typeof vi.spyOn>;
  let online: ReturnType<typeof vi.spyOn>;
  let load: ReturnType<typeof vi.fn<() => Observable<OperatorSnapshot>>>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    role = signal<MobileRole | null>('OPERATOR');
    token = signal<string | null>('test-token');
    load = vi.fn<() => Observable<OperatorSnapshot>>();
    TestBed.configureTestingModule({ providers: [
      OperatorSnapshotStore,
      { provide: OperatorTrackingService, useValue: { readSnapshot: load } },
      { provide: TokenStoreService, useValue: { accessToken: token } },
      { provide: SessionService, useValue: { activeRole: role } },
    ] });
    store = TestBed.inject(OperatorSnapshotStore);
    TestBed.tick();
  });

  afterEach(() => {
    store.stop();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('renews 15s authoritative leases for staggered 10s trackers continuously with bounded requests', async () => {
    let concurrent = 0, maxConcurrent = 0;
    const starts: number[] = [];
    const fixTimes = new Set<string>();
    load.mockImplementation(() => {
      const started = performance.now();
      starts.push(started);
      return new Observable(sub => {
        concurrent++;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        const t = setTimeout(() => {
          const at = performance.now();
          const lease = Math.floor(at / 5000) * 5000 + 15000;
          const first = Math.floor(at / 10000) * 10000;
          const second = Math.floor((at + 5000) / 10000) * 10000 - 5000;
          fixTimes.add(iso(first));
          fixTimes.add(iso(second));
          sub.next(snapshot(started, at, [row(a, first, lease), row(b, second, lease)]));
          sub.complete();
        }, 400);
        return () => { clearTimeout(t); concurrent--; };
      });
    });
    store.start();
    await vi.advanceTimersByTimeAsync(500);
    for (let i = 0; i < 359; i++) {
      expect(store.status()).toBe('available');
      expect(store.summary()).toMatchObject({ total: 2, online: 2, unknown: 0, offRoute: 1, onRoute: 1 });
      expect(store.view()?.vehicles.every(v => v.position && fixTimes.has(v.position.fixTime))).toBe(true);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(maxConcurrent).toBe(1);
    expect(starts.length).toBeGreaterThan(8);
    expect(starts.length).toBeLessThanOrEqual(37);
    expect(starts.slice(1).every((t, i) => t - starts[i] >= 5000)).toBe(true);
    store.stop();
    await vi.advanceTimersByTimeAsync(60000);
    expect(load).toHaveBeenCalledTimes(starts.length);
    expect(store.view()).toBeNull();
  });

  it('retains only still-current rows while a manual/automatic renewal is pending', async () => {
    const waiting = new Subject<OperatorSnapshot>();
    load.mockImplementationOnce(() => of(snapshot(0, 0, [row(a, 0, 7000), row(b, 0, 20000)])));
    load.mockReturnValue(waiting);
    store.start();
    store.refresh();
    store.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(store.refreshing()).toBe(true);
    expect(store.status()).toBe('available');
    expect(store.summary()?.online).toBe(2);
    store.refresh();
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.summary()).toMatchObject({ online: 1, offline: 0, unknown: 1, complianceUnknown: 1 });
    expect(store.view()?.vehicles[0]).toMatchObject({ locationStatus: 'LAST_KNOWN', routeCompliance: 'UNKNOWN' });
    expect(load).toHaveBeenCalledTimes(2);
    waiting.next(snapshot(5000, 7000, [row(a, 7000, 22000), row(b, 7000, 22000)]));
    expect(store.refreshing()).toBe(false);
    expect(store.summary()?.online).toBe(2);
  });

  it('waits for a late response subscription to terminate before starting an already-due renewal', async () => {
    let active = 0, peak = 0;
    load.mockImplementation(() => new Observable(subscriber => {
      const started = performance.now();
      active++;
      peak = Math.max(peak, active);
      const t = setTimeout(() => {
        const now = performance.now();
        subscriber.next(snapshot(started, now, [row(a, now, now + 1000)]));
        subscriber.complete();
      }, 6000);
      return () => { clearTimeout(t); active--; };
    }));
    store.start();
    await vi.advanceTimersByTimeAsync(18000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(peak).toBe(1);
  });

  it('backs off failures, expires the original snapshot, and resumes from a successful retry', async () => {
    load.mockImplementationOnce(() => of(snapshot(0, 0, [row(a, 0, 9000)])));
    load.mockImplementation(() => throwError(() => new HttpErrorResponse({status:503})));
    store.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(store.summary()?.online).toBe(1);
    store.refresh(); // does not circumvent the retry budget
    await vi.advanceTimersByTimeAsync(3000);
    expect(store.summary()).toMatchObject({ online: 0, offline: 0, unknown: 1, complianceUnknown: 1 });
    await vi.advanceTimersByTimeAsync(11999);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(10000);
    expect(store.status()).toBe('expired');
    expect(store.summary()?.unknown).toBe(1);
    load.mockImplementation(() => {
      const now = performance.now();
      return of(snapshot(now, now, [row(a, now, now + 15000)]));
    });
    await vi.advanceTimersByTimeAsync(20000);
    expect(load).toHaveBeenCalledTimes(4);
    expect(store.status()).toBe('available');
    expect(store.summary()?.online).toBe(1);
  });

  it('clears a revoked scope immediately and never retries it automatically', async () => {
    load.mockImplementationOnce(() => of(snapshot(0, 0, [row(a, 0, 10000)])));
    load.mockImplementation(() => throwError(() => new HttpErrorResponse({status:403})));
    store.start();
    await vi.advanceTimersByTimeAsync(7000);
    expect(store.status()).toBe('forbidden');
    expect(store.view()).toBeNull();
    await vi.advanceTimersByTimeAsync(120000);
    expect(load).toHaveBeenCalledTimes(2);
    load.mockImplementation(() => of(snapshot(performance.now(), performance.now(), [])));
    store.refresh();
    expect(store.status()).toBe('available');
    expect(store.summary()?.total).toBe(0);
  });

  it('stops in background/offline, catches up only when visible and online, and cancels on role or token loss', async () => {
    const initial = new Subject<OperatorSnapshot>();
    load.mockReturnValueOnce(initial);
    load.mockImplementation(() => timer(400).pipe(map(() => {
      const at = performance.now();
      return snapshot(at - 400, at, [row(b, at, at + 15000)]);
    })));
    store.start();
    expect(store.refreshing()).toBe(true);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(store.refreshing()).toBe(false);
    initial.next(snapshot(0, 0, [row(a, 0, 10000)]));
    await vi.advanceTimersByTimeAsync(30000);
    expect(store.view()).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    online.mockReturnValue(false);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(1);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(400);
    expect(store.summary()?.online).toBe(1);
    online.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(18000);
    expect(store.summary()?.unknown).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(400);
    expect(store.summary()?.online).toBe(1);
    role.set('DRIVER');
    expect(store.view()).toBeNull();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(3);
    role.set('OPERATOR');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(400);
    expect(store.summary()?.online).toBe(1);
    token.set(null);
    expect(store.view()).toBeNull();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('uses the normal 15s idle cadence for a successful empty fleet', async () => {
    load.mockImplementation(() => of(snapshot(performance.now(), performance.now(), [])));
    store.start();
    expect(store.summary()?.total).toBe(0);
    await vi.advanceTimersByTimeAsync(14999);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
