import type { GroupMember, DriverMember, JeepneyMember, GroupVehicle } from '../driver-tracking.service';
import type { StatusTone } from '../../../shared/status-pill/status-pill.component';
import { statusLabel, statusTone } from '../../../shared/fleet-status';

export interface GroupMemberDetails {
  key: string;
  memberType: GroupMember['memberType'];
  title: string;
  status: string;
  statusTone: StatusTone;
  colorHex: string | null;
  linkedTitle: string | null;
  linkedLabel: string;
  tracking: { current: GroupVehicle | null; lastSeen: string | null; source: 'session' | 'checkpoint' | null } | null;
}

/** A Driver's location is never inferred from their phone or from an unrelated vehicle.
 * A linked vehicle/driver must be mutually assigned and explicitly present in this group. */
export function groupMemberDetails(
  members: readonly GroupMember[],
  points: readonly GroupVehicle[],
  lastSeen: ReadonlyMap<string, string>,
): GroupMemberDetails[] {
  const jeepneys = new Map(members.flatMap(m => m.memberType === 'JEEPNEY' ? [[m.jeepneyId, m] as const] : []));
  const drivers = new Map(members.flatMap(m => m.memberType === 'DRIVER' ? [[m.driverId, m] as const] : []));
  const current = new Map(points.map(v => [v.jeepneyId, v]));
  const authorizedLink = (driver?: DriverMember, vehicle?: JeepneyMember): boolean =>
    driver?.status === 'ACTIVE' && vehicle?.status === 'ACTIVE' &&
    driver.activeJeepneyId === vehicle.jeepneyId && vehicle.activeDriverId === driver.driverId;
  const tracker = (vehicle: JeepneyMember) => {
    const point = vehicle.status === 'ACTIVE' ? current.get(vehicle.jeepneyId) ?? null : null;
    const session = vehicle.status === 'ACTIVE' ? lastSeen.get(vehicle.jeepneyId) ?? null : null;
    const fix = point?.position.fixTime ?? null;
    const observed = fix && (!session || Date.parse(fix) > Date.parse(session)) ? fix : session;
    const checkpoint = vehicle.status === 'ACTIVE' ? vehicle.lastSeenAt ?? null : null;
    if (checkpoint && (!observed || Date.parse(checkpoint) > Date.parse(observed))) {
      return { current: point, lastSeen: checkpoint, source: 'checkpoint' as const };
    }
    return { current: point, lastSeen: observed, source: observed ? 'session' as const : null };
  };
  return members.map(member => {
    if (member.memberType === 'JEEPNEY') {
      const driver = member.activeDriverId ? drivers.get(member.activeDriverId) : undefined;
      return {
        key: 'vehicle:' + member.jeepneyId, memberType: 'JEEPNEY', title: member.plateNo,
        status: statusLabel(member.status), statusTone: statusTone(member.status), colorHex: member.colorHex,
        linkedTitle: authorizedLink(driver, member) ? driver!.displayName : null,
        linkedLabel: 'Assigned driver', tracking: tracker(member),
      };
    }
    const vehicle = member.activeJeepneyId ? jeepneys.get(member.activeJeepneyId) : undefined;
    const linked = authorizedLink(member, vehicle);
    return {
      key: 'driver:' + member.driverId, memberType: 'DRIVER', title: member.displayName,
      status: member.status === 'ACTIVE' ? 'Active' : 'Disabled', statusTone: member.status === 'ACTIVE' ? 'success' : 'unknown',
      colorHex: null, linkedTitle: linked ? vehicle!.plateNo : null, linkedLabel: 'Assigned vehicle',
      tracking: linked ? tracker(vehicle!) : null,
    };
  });
}
