import { previewSocket, type ScopedPreviewSocket } from './scoped-preview-socket';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, catchError, combineLatest, defaultIfEmpty, defer, distinctUntilChanged, map, of, take, takeWhile, timeout, timer } from 'rxjs';

export type TrackingScope = 'route-direction' | 'fleet-group' | 'driver-self';
export interface Vehicle {
  jeepneyId: string;
  routeId: string | null;
  directionId: string | null;
  routeCompliance: 'ON_ROUTE' | 'OFF_ROUTE' | 'UNKNOWN';
  availableUntil: string;
  position: { latitude: number; longitude: number; heading: number; fixTime: string };
}
export interface Snapshot {
  availability: 'AVAILABLE' | 'UNAVAILABLE';
  snapshotAt: string;
  vehicles: Vehicle[];
}
export interface TrackingView { status: 'available' | 'unavailable' | 'scope-lost'; vehicles: Vehicle[] }

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid tracking object');
  return value as Record<string, unknown>;
}
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Invalid tracking timestamp');
  return value;
}
function number(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error('Invalid tracking coordinate');
  return value;
}

export function decodeSnapshot(value: unknown, kind: TrackingScope, id: string): Snapshot {
  const data = record(value);
  const scope = record(data['scope']);
  const availability = data['availability'];
  if (data['schemaVersion'] !== 1 || scope['kind'] !== kind || scope['id'] !== id ||
      (availability !== 'AVAILABLE' && availability !== 'UNAVAILABLE') ||
      !Array.isArray(data['vehicles']) || data['vehicles'].length > (kind === 'driver-self' ? 1 : 1000)) throw new Error('Invalid tracking scope');
  const snapshotAt = timestamp(data['snapshotAt']);
  if (availability === 'UNAVAILABLE') return { availability, snapshotAt, vehicles: [] };
  const seen = new Set<string>();
  const rows: unknown[] = data['vehicles'];
  const vehicles: Vehicle[] = rows.map(raw => {
    const v = record(raw), p = record(v['position']);
    const jeepneyId = v['jeepneyId'], routeId = v['routeId'], directionId = v['directionId'], routeCompliance = v['routeCompliance'];
    const availableUntil = timestamp(v['availableUntil']), fixTime = timestamp(p['fixTime']);
    const heading = number(p['heading'], 0, 360);
    if (typeof jeepneyId !== 'string' || !uuid.test(jeepneyId) || seen.has(jeepneyId) ||
        (routeId !== null && (typeof routeId !== 'string' || !uuid.test(routeId))) ||
        (directionId !== null && (typeof directionId !== 'string' || !uuid.test(directionId))) ||
        (routeCompliance !== 'ON_ROUTE' && routeCompliance !== 'OFF_ROUTE' && routeCompliance !== 'UNKNOWN') ||
        (kind === 'route-direction' && (directionId !== id || routeCompliance !== 'ON_ROUTE')) ||
        (kind === 'driver-self' && jeepneyId !== id) || heading === 360 || Date.parse(fixTime) > Date.parse(snapshotAt)) throw new Error('Invalid tracking position');
    seen.add(jeepneyId);
    return { jeepneyId, routeId, directionId, routeCompliance, availableUntil,
      position: { latitude: number(p['latitude'], -90, 90), longitude: number(p['longitude'], -180, 180), heading, fixTime } };
  });
  return { availability, snapshotAt, vehicles };
}

const minimumRefreshMs = 5_000;
const normalRefreshMs = 15_000;
const renewalLeadMs = 3_000;
const displaySafetyMs = 1_000;
const maxFixAgeMs = 30_000;
interface TrackingEnvelope { snapshot: Snapshot | null; started: number; scopeLost: boolean }

const expiresAt = (v: Vehicle) => Math.min(Date.parse(v.availableUntil), Date.parse(v.position.fixTime) + maxFixAgeMs);

/** Renew an authorized snapshot before its earliest current fix/lease expires,
 * with a strict per-scope request floor and a normal idle cadence. No handset
 * wall clock, guessed positions, or lease extensions are used. */
function nextRefresh(result: TrackingEnvelope): number {
  const {snapshot, started} = result;
  if (snapshot?.availability !== 'AVAILABLE' || !snapshot.vehicles.length) return started + normalRefreshMs;
  const expiry = Math.min(...snapshot.vehicles.map(expiresAt));
  return started + Math.max(minimumRefreshMs, Math.min(normalRefreshMs,
    expiry - Date.parse(snapshot.snapshotAt) - renewalLeadMs));
}

function renewals(load: () => Observable<unknown>, kind: TrackingScope, id: string, preview?: ScopedPreviewSocket): Observable<TrackingEnvelope> {
  return new Observable(subscriber => {
    const subscriptions = new Subscription();
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let nextAt = Infinity, lastStart = -Infinity, active = false, pendingHint = false;
    const clear = () => { clearTimeout(timerId); timerId = undefined; nextAt = Infinity; };
    const schedule = (deadline: number) => {
      if (subscriber.closed) return;
      const at = Math.max(lastStart + minimumRefreshMs, deadline);
      if (at >= nextAt) return;
      clear(); nextAt = at;
      timerId = setTimeout(request, Math.max(0, at - performance.now()));
    };
    function request() {
      clear();
      if (subscriber.closed) return;
      if (active) { pendingHint = true; return; }
      active = true; pendingHint = false;
      const started = lastStart = performance.now();
      subscriptions.add(defer(load).pipe(
        timeout(8000), take(1),
        map(value => ({ snapshot: decodeSnapshot(value,kind,id),started,scopeLost:false }) satisfies TrackingEnvelope),
        defaultIfEmpty({snapshot:null,started,scopeLost:false} satisfies TrackingEnvelope),
        catchError((error: unknown) => of({ snapshot:null,started,
          scopeLost:error instanceof HttpErrorResponse && [401,403,404].includes(error.status) } satisfies TrackingEnvelope)),
      ).subscribe(result => {
        active=false;
        subscriber.next(result);
        if (result.scopeLost || subscriber.closed) { subscriber.complete(); return; }
        const deadline=nextRefresh(result);
        schedule(pendingHint ? Math.min(deadline,performance.now()) : deadline);
      }));
    }
    subscriptions.add(previewSocket(preview,kind,id).subscribe(() => {
      if (active) pendingHint=true;
      else schedule(performance.now());
    }));
    request();
    return () => { clear(); subscriptions.unsubscribe(); };
  });
}

/** The caller unsubscribes on scope/role/view changes. Only currently authorized
 * measured fixes are shown; unavailable or revoked scopes remain fail closed. */
export function scopedTracking(load: () => Observable<unknown>, kind: TrackingScope, id: string, preview?: ScopedPreviewSocket): Observable<TrackingView> {
  if (!uuid.test(id)) return of({ status: 'scope-lost', vehicles: [] });
  return combineLatest([renewals(load,kind,id,preview),timer(0,1000)]).pipe(map(([{snapshot,started,scopeLost}]): TrackingView => {
    if (scopeLost) return {status:'scope-lost',vehicles:[]};
    if (snapshot?.availability !== 'AVAILABLE') return {status:'unavailable',vehicles:[]};
    // Round-trip time is included conservatively; no reliance on phone clock.
    const now=Date.parse(snapshot.snapshotAt)+performance.now()-started;
    return {status:'available',vehicles:snapshot.vehicles.filter(v=>expiresAt(v)>now+displaySafetyMs)};
  }),distinctUntilChanged((a,b)=>a.status===b.status&&a.vehicles.length===b.vehicles.length&&
    a.vehicles.every((v,i)=>v===b.vehicles[i])),takeWhile(view=>view.status!=='scope-lost',true));
}
