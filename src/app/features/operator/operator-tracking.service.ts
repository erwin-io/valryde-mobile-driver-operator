import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, defer, expand, map, reduce, timeout, type Observable } from 'rxjs';

import { environment } from "../../../environments/environment";
import type { JeepneyStatus } from "../../core/fleet.models";

export type TrackerStatus = 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
export type MotionStatus = 'MOVING' | 'STOPPED' | 'UNKNOWN';
export type ComplianceStatus = 'ON_ROUTE' | 'OFF_ROUTE' | 'UNKNOWN';
export type LocationStatus = 'CURRENT' | 'LAST_KNOWN' | 'NONE';
export interface OperatorPosition {
  latitude: number;
  longitude: number;
  heading: number;
  speedKph: number;
  fixTime: string;
}
export interface OperatorVehicle {
  jeepneyId: string;
  routeId?: string | null;
  directionId: string | null;
  assignedRouteId?: string | null;
  groupIds?: string[];
  plateNo?: string;
  colorHex?: string;
  trackerStatus: TrackerStatus;
  motionStatus: MotionStatus;
  locationStatus: LocationStatus;
  routeCompliance: ComplianceStatus;
  availableUntil: string | null;
  position: OperatorPosition | null;
}
export interface OperatorSnapshot {
  snapshotAt: string;
  startedAt: number;
  vehicles: OperatorVehicle[];
}
export interface GroupJeepney {
  jeepneyId: string;
  plateNo: string;
  colorHex: string;
  status: JeepneyStatus;
}

const maxVehicles = 1000;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const invalid = (): never => { throw new Error('Invalid permitted tracking response'); };
const object = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : invalid();
const id = (value: unknown): string => typeof value === 'string' && uuid.test(value) ? value : invalid();
const nullableId = (value: unknown): string | null => value === null ? null : id(value);
const date = (value: unknown): string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : invalid();
function numeric(value: unknown, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : invalid();
}
function choice<const T extends string>(value: unknown, options: readonly T[]): T {
  return typeof value === 'string' && options.includes(value as T) ? value as T : invalid();
}
function boundedIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > maxVehicles) return invalid();
  const ids = value.map(id);
  if (new Set(ids).size !== ids.length) return invalid();
  return ids;
}
const plate = (value: unknown): string => typeof value === 'string' && value.trim().length > 0 && value.length <= 32 ? value.trim() : invalid();
const color = (value: unknown): string => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : invalid();

export function decodeOperatorSnapshot(value: unknown, startedAt: number): OperatorSnapshot {
  const data = object(value);
  const snapshotAt = date(data['snapshotAt']);
  const rows = data['vehicles'];
  if (data['schemaVersion'] !== 1 || data['complete'] !== true || !Array.isArray(rows) || rows.length > maxVehicles) return invalid();
  const seen = new Set<string>();
  const vehicles = rows.map((raw: unknown): OperatorVehicle => {
    const row = object(raw);
    const jeepneyId = id(row['jeepneyId']);
    if (seen.has(jeepneyId)) return invalid();
    seen.add(jeepneyId);
    const trackerStatus = choice(row['trackerStatus'], ['ONLINE', 'OFFLINE', 'UNKNOWN']);
    const motionStatus = choice(row['motionStatus'], ['MOVING', 'STOPPED', 'UNKNOWN']);
    const locationStatus = choice(row['locationStatus'], ['CURRENT', 'LAST_KNOWN', 'NONE']);
    const routeCompliance = choice(row['routeCompliance'], ['ON_ROUTE', 'OFF_ROUTE', 'UNKNOWN']);
    const availableUntil = row['availableUntil'] === null ? null : date(row['availableUntil']);
    const p = row['position'] === null ? null : object(row['position']);
    const position = p === null ? null : {
      latitude: numeric(p['latitude'], -90, 90), longitude: numeric(p['longitude'], -180, 180),
      heading: numeric(p['heading'], 0, 359.999999), speedKph: numeric(p['speedKph'], 0, 300), fixTime: date(p['fixTime']),
    };
    if (position && Date.parse(position.fixTime) > Date.parse(snapshotAt)) return invalid();
    if (locationStatus === 'CURRENT') {
      if (!position || !availableUntil || Date.parse(availableUntil) < Date.parse(snapshotAt)) return invalid();
    } else if (availableUntil !== null || motionStatus !== 'UNKNOWN' || routeCompliance !== 'UNKNOWN' ||
      (locationStatus === 'NONE' ? position !== null : position === null)) return invalid();
    return { jeepneyId, directionId: nullableId(row['directionId']), trackerStatus, motionStatus, locationStatus,
      routeCompliance, availableUntil, position,
      ...(row['routeId'] === undefined ? {} : { routeId: nullableId(row['routeId']) }),
      ...(row['assignedRouteId'] === undefined ? {} : { assignedRouteId: nullableId(row['assignedRouteId']) }),
      ...(row['groupIds'] === undefined ? {} : { groupIds: boundedIds(row['groupIds']) }),
      ...(row['plateNo'] === undefined ? {} : { plateNo: plate(row['plateNo']) }),
      ...(row['colorHex'] === undefined ? {} : { colorHex: color(row['colorHex']) }),
    };
  });
  return { snapshotAt, startedAt, vehicles };
}

const maxSnapshotAgeMs = 30_000;
const maxFixAgeMs = 30_000;
const displaySafetyMs = 1_000;
const renewalLeadMs = 3_000;
export const operatorMinimumRefreshMs = 5_000;
const operatorNormalRefreshMs = 15_000;

function currentExpiry(vehicle: OperatorVehicle): number | null {
  return vehicle.locationStatus === 'CURRENT' && vehicle.position && vehicle.availableUntil
    ? Math.min(Date.parse(vehicle.availableUntil), Date.parse(vehicle.position.fixTime) + maxFixAgeMs) : null;
}

/** Monotonic request deadline derived from the earliest authoritative current
 * row expiry, including the request RTT conservatively. Bound it to 5–15s;
 * empty or already unknown fleets use the normal 15s cadence. */
export function nextOperatorRefresh(snapshot: OperatorSnapshot): number {
  const serverTime = Date.parse(snapshot.snapshotAt);
  let expiry = serverTime + maxSnapshotAgeMs;
  for (const vehicle of snapshot.vehicles) {
    const deadline = currentExpiry(vehicle);
    if (deadline !== null) expiry = Math.min(expiry, deadline);
  }
  return snapshot.startedAt + Math.max(operatorMinimumRefreshMs, Math.min(operatorNormalRefreshMs, expiry - serverTime - renewalLeadMs));
}

/** Uses server time plus monotonic elapsed time (including request RTT). Never promote stale GPS or an absent fix to offline. */
export function ageOperatorSnapshot(snapshot: OperatorSnapshot, monotonicNow: number): { expired: boolean; vehicles: OperatorVehicle[] } {
  const elapsed = Math.max(0, monotonicNow - snapshot.startedAt) + displaySafetyMs;
  const now = Date.parse(snapshot.snapshotAt) + elapsed;
  const expired = elapsed >= maxSnapshotAgeMs;
  return { expired, vehicles: snapshot.vehicles.map(v => {
    const deadline = currentExpiry(v);
    if (!expired && deadline !== null && deadline > now) return v;
    if (!expired && v.locationStatus !== 'CURRENT') return v;
    return { ...v, trackerStatus: 'UNKNOWN', motionStatus: 'UNKNOWN', routeCompliance: 'UNKNOWN',
      locationStatus: v.position ? 'LAST_KNOWN' : 'NONE', availableUntil: null };
  }) };
}

export function summarizeVehicles(vehicles: readonly OperatorVehicle[]) {
  const count = (predicate: (vehicle: OperatorVehicle) => boolean) => vehicles.filter(predicate).length;
  return { total: vehicles.length,
    online: count(v => v.trackerStatus === 'ONLINE'), offline: count(v => v.trackerStatus === 'OFFLINE'),
    unknown: count(v => v.trackerStatus === 'UNKNOWN'),
    moving: count(v => v.motionStatus === 'MOVING'), stopped: count(v => v.motionStatus === 'STOPPED'),
    motionUnknown: count(v => v.motionStatus === 'UNKNOWN'),
    onRoute: count(v => v.routeCompliance === 'ON_ROUTE'), offRoute: count(v => v.routeCompliance === 'OFF_ROUTE'),
    complianceUnknown: count(v => v.routeCompliance === 'UNKNOWN'),
  };
}

interface GroupPage { members: GroupJeepney[]; page: number; pages: number; total: number }
function decodeGroupPage(raw: unknown, expectedPage: number): GroupPage {
  const data = object(raw), pagination = object(data['pagination']);
  const page = numeric(pagination['page'], 1, 10), pageSize = numeric(pagination['pageSize'], 100, 100);
  const pages = numeric(pagination['totalPages'], 0, 10), total = numeric(pagination['total'], 0, maxVehicles);
  if (!Number.isInteger(total) || page !== expectedPage || pages !== Math.ceil(total / pageSize) || !Array.isArray(data['members']) ||
    data['members'].length !== Math.max(0, Math.min(pageSize, total - (page - 1) * pageSize))) return invalid();
  const members = data['members'].map((rawMember: unknown): GroupJeepney => {
    const member = object(rawMember);
    if (member['memberType'] !== 'JEEPNEY') return invalid();
    return { jeepneyId: id(member['jeepneyId']), plateNo: plate(member['plateNo']), colorHex: color(member['colorHex']),
      status: choice(member['status'], ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'INACTIVE', 'REJECTED']) };
  });
  return { members, page, pages, total };
}

@Injectable({ providedIn: 'root' })
export class OperatorTrackingService {
  private readonly http = inject(HttpClient, { optional: true });
  readSnapshot(): Observable<OperatorSnapshot> {
    return defer(() => {
      const startedAt = performance.now();
      const http = this.http;
      if (!http) return invalid();
      return http.get<unknown>(`${environment.apiBaseUrl}/tracking/operator/vehicles`)
        .pipe(timeout(8000), map(value => decodeOperatorSnapshot(value, startedAt)));
    });
  }

  groupMembers(groupId: string): Observable<GroupJeepney[]> {
    const group = id(groupId);
    const http = this.http;
    if (!http) return invalid();
    const page = (number: number) => http.get<unknown>(
      `${environment.apiBaseUrl}/fleet-groups/${encodeURIComponent(group)}/members`, {
        params: new HttpParams().set('memberType', 'JEEPNEY').set('page', number).set('pageSize', 100),
      },
    ).pipe(timeout(8000), map(value => decodeGroupPage(value, number)));
    return page(1).pipe(
      expand(current => current.page < current.pages ? page(current.page + 1) : EMPTY, 1),
      reduce((previous: { total: number | null; members: GroupJeepney[] }, current) => {
        if (previous.total !== null && previous.total !== current.total) return invalid();
        const members = [...previous.members, ...current.members];
        if (members.length > maxVehicles || new Set(members.map(v => v.jeepneyId)).size !== members.length) return invalid();
        return { total: current.total, members };
      }, { total: null, members: [] }),
      map(result => result.total === result.members.length ? result.members : invalid()),
    );
  }
}
