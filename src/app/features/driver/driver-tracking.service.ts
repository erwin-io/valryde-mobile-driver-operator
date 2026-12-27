import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { environment } from "../../../environments/environment";
import type { DriverAssignment, FleetGroup, Jeepney, Pagination } from "../../core/fleet.models";
import { FleetApiService } from "../../core/fleet-api.service";
import { scopedTracking, type TrackingView, type Vehicle } from "../../core/scoped-mobile-tracking";
import { SessionService } from "../../core/session.service";
import { TokenStoreService } from "../../core/token-store.service";

export interface DriverMember {
  memberType: 'DRIVER'; driverId: string; displayName: string; status: 'ACTIVE' | 'DISABLED'; activeJeepneyId: string | null;
}
export interface JeepneyMember {
  memberType: 'JEEPNEY'; jeepneyId: string; plateNo: string; colorHex: string;
  status: Jeepney['status']; activeDriverId: string | null;
  /** Optional timestamp-only durable checkpoint from the authorized membership endpoint. */
  lastSeenAt?: string | null;
}
export type GroupMember = DriverMember | JeepneyMember;
export interface GroupVehicle extends Vehicle {
  plateNo: string; colorHex: string; driverName: string | null; own: boolean;
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function id(value: unknown): value is string { return typeof value === 'string' && uuid.test(value); }
function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

/** Group membership is the metadata authority, never a broad vehicle or Operator directory. */
export function decodeGroupMembers(raw: unknown): GroupMember[] {
  if (!Array.isArray(raw) || raw.length > 100) throw new Error('Invalid membership page');
  return raw.map(row => {
    if (!row || typeof row !== 'object') throw new Error('Invalid group member');
    if (row.memberType === 'DRIVER' && id(row.driverId) && text(row.displayName, 120) &&
      (row.status === 'ACTIVE' || row.status === 'DISABLED') && (row.activeJeepneyId === null || id(row.activeJeepneyId))) {
      return { memberType: 'DRIVER', driverId: row.driverId, displayName: row.displayName, status: row.status, activeJeepneyId: row.activeJeepneyId };
    }
    if (row.memberType === 'JEEPNEY' && id(row.jeepneyId) && text(row.plateNo, 32) && typeof row.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(row.colorHex) &&
      ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'INACTIVE', 'REJECTED'].includes(row.status) &&
      (row.activeDriverId === null || id(row.activeDriverId)) &&
      (row.lastSeenAt === undefined || row.lastSeenAt === null ||
        (typeof row.lastSeenAt === 'string' && Number.isFinite(Date.parse(row.lastSeenAt))))) {
      return { memberType: 'JEEPNEY', jeepneyId: row.jeepneyId, plateNo: row.plateNo, colorHex: row.colorHex,
        status: row.status, activeDriverId: row.activeDriverId,
        ...(row.lastSeenAt !== undefined ? { lastSeenAt: row.lastSeenAt } : {}) };
    }
    throw new Error('Invalid group member');
  });
}

/** Never expose an unrelated vehicle or infer the driver from a broad list. */
export function groupVehicles(members: GroupMember[], tracking: TrackingView | null, ownVehicleId: string | null): GroupVehicle[] {
  if (tracking?.status !== 'available') return [];
  const jeepneys = new Map(members.flatMap(m => m.memberType === 'JEEPNEY' && m.status === 'ACTIVE' ? [[m.jeepneyId, m] as const] : []));
  const drivers = new Map(members.flatMap(m => m.memberType === 'DRIVER' && m.status === 'ACTIVE' ? [[m.driverId, m] as const] : []));
  return tracking.vehicles.flatMap(row => {
    const member = jeepneys.get(row.jeepneyId);
    if (!member) return [];
    const driver = member.activeDriverId ? drivers.get(member.activeDriverId) : undefined;
    return [{ ...row, plateNo: member.plateNo, colorHex: member.colorHex,
      driverName: driver?.activeJeepneyId === row.jeepneyId ? driver.displayName : null, own: row.jeepneyId === ownVehicleId }];
  });
}

/** Keep only the timestamp of actual authorized fixes in this group view, never a stale
 * coordinate, a synthetic time, or a broader roster's record. */
export function updateLastSeen(
  members: readonly GroupMember[],
  points: readonly GroupVehicle[],
  previous: ReadonlyMap<string, string>,
  refreshedMembership = false,
): ReadonlyMap<string, string> {
  const allowed = new Map(members.flatMap(m => m.memberType === 'JEEPNEY' && m.status === 'ACTIVE' ? [[m.jeepneyId, m] as const] : []));
  // A new API's explicit null may indicate a mapping/context cutover. Retire
  // prior session history on that authoritative membership refresh. Older API
  // responses (field absent) keep the measured timestamp for the group session.
  const next = new Map([...previous].filter(([id]) => {
    const member = allowed.get(id);
    return member && (!refreshedMembership || member.lastSeenAt !== null);
  }));
  for (const point of points) {
    const member = allowed.get(point.jeepneyId);
    if (!member || (refreshedMembership && member.lastSeenAt === null)) continue;
    const timestamp = point.position.fixTime;
    const measured = Date.parse(timestamp);
    const prior = Date.parse(next.get(point.jeepneyId) ?? '');
    if (Number.isFinite(measured) && (!Number.isFinite(prior) || measured > prior)) next.set(point.jeepneyId, timestamp);
  }
  return next;
}

@Injectable({ providedIn: 'root' })
export class DriverTrackingService {
  private readonly http = inject(HttpClient);
  private readonly fleet = inject(FleetApiService);
  private readonly session = inject(SessionService);
  private readonly tokens = inject(TokenStoreService);

  /** Server resolves authenticated Driver's active assignment (no ID from the caller in the URL). */
  own(jeepneyId: string): Observable<TrackingView> {
    return scopedTracking(() => this.http.get<unknown>(`${environment.apiBaseUrl}/tracking/me/vehicle`), 'driver-self', jeepneyId);
  }

  group(groupId: string): Observable<TrackingView> {
    const preview = environment.trackingPreviewWsEndpoint ? {
      endpoint: environment.trackingPreviewWsEndpoint,
      trustedPreviewOrigin: environment.trackingPreviewWsTrustedOrigin,
      apiBase: environment.apiBaseUrl, pageUrl: window.location.href,
      token: () => this.tokens.accessToken(),
    } : undefined;
    return scopedTracking(() => this.http.get<unknown>(
      `${environment.apiBaseUrl}/tracking/groups/${encodeURIComponent(groupId)}/vehicles`,
    ), 'fleet-group', groupId, preview);
  }

  async members(groupId: string, memberType?: GroupMember['memberType']): Promise<GroupMember[]> {
    if (!id(groupId)) throw new Error('Invalid group');
    const result: GroupMember[] = [];
    let page = 1;
    for (;;) {
      let params = new HttpParams().set('page', page).set('pageSize', 100);
      if (memberType) params = params.set('memberType', memberType);
      const response = await firstValueFrom(this.http.get<{ members: unknown; pagination: Pagination }>(
        `${environment.apiBaseUrl}/fleet-groups/${encodeURIComponent(groupId)}/members`, { params },
      ).pipe(timeout(8000)));
      const members = decodeGroupMembers(response.members);
      const pages = response.pagination.totalPages;
      if (!Number.isInteger(pages) || pages < 0 || pages > 20 || response.pagination.page !== page ||
        (memberType && members.some(member => member.memberType !== memberType))) throw new Error('Invalid membership pagination');
      result.push(...members);
      if (page >= pages) break;
      page++;
    }
    const keys = result.map(member => member.memberType === 'DRIVER' ? member.driverId : member.jeepneyId);
    if (new Set(keys).size !== keys.length) throw new Error('Group membership changed; refresh');
    return result;
  }

  /** Backend listGroups is OPERATOR-first for a dual-role bearer. For Driver mode, prove explicit
   * active Driver membership using the canonical assignment's driver ID before exposing the group.
   * A dual-role user without an assignment cannot be safely resolved by the present registry API. */
  async permittedGroups(assignment: DriverAssignment | null, operatorId: string | null): Promise<FleetGroup[]> {
    const dualRole = this.session.user()?.roles.includes('OPERATOR') === true;
    if (dualRole && (!assignment || !operatorId)) return [];
    const groups = (await firstValueFrom(this.fleet.listGroups().pipe(timeout(8000))))
      .filter(group => group.status === 'ACTIVE' && id(group.id) && (!operatorId || group.operatorId === operatorId));
    if (!dualRole) return groups;
    const allowed: FleetGroup[] = [];
    // Bounded parallel lookup, no additional socket per group, and fail closed on transient errors.
    for (let i = 0; i < groups.length; i += 4) {
      const checked = await Promise.all(groups.slice(i, i + 4).map(async group => {
        try {
          const members = await this.members(group.id, 'DRIVER');
          return members.some(member => member.memberType === 'DRIVER' && member.driverId === assignment?.driverId && member.status === 'ACTIVE') ? group : null;
        } catch (error) {
          if (error instanceof HttpErrorResponse && [403, 404].includes(error.status)) return null;
          throw error;
        }
      }));
      allowed.push(...checked.filter((group): group is FleetGroup => group !== null));
    }
    return allowed;
  }
}
