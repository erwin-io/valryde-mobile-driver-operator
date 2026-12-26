import type { EffectiveRoute, RouteDirection } from '../../core/fleet.models';
import type { Vehicle } from '../../core/scoped-mobile-tracking';

type Observation = Pick<Vehicle, 'routeId' | 'directionId' | 'position' | 'routeCompliance'>;
type RouteCompliance = Observation['routeCompliance'];

function qualifiedRoute(effective: EffectiveRoute | null | undefined, point: Observation | null | undefined): effective is EffectiveRoute {
  if (!effective || !point || effective.routeId !== point.routeId || effective.route.id !== effective.routeId ||
    effective.route.status !== 'ACTIVE' || !effective.directions.length ||
    effective.directions.some(d => d.status !== 'ACTIVE' || d.routeId !== effective.routeId)) return false;
  const revisions = [effective.activeFrom, effective.route.updatedAt, ...effective.directions.map(d => d.updatedAt)].map(Date.parse);
  const fixTime = Date.parse(point.position.fixTime);
  return Number.isFinite(fixTime) && revisions.every(t => Number.isFinite(t) && fixTime >= t);
}

/** A tracker direction must belong to the current permanent route and follow its active geometry revision. */
export function qualifiedDirection(effective: EffectiveRoute | null | undefined, point: Observation | null | undefined): RouteDirection | null {
  if (!qualifiedRoute(effective, point) || !point?.directionId) return null;
  return effective.directions.find(d => d.id === point.directionId) ?? null;
}

/** A vehicle conclusively outside every active corridor is OFF_ROUTE without an observed direction. */
export function qualifiedCompliance(effective: EffectiveRoute | null | undefined, point: Observation | null | undefined): RouteCompliance {
  if (!qualifiedRoute(effective, point) || !point) return 'UNKNOWN';
  if (point.directionId === null) return point.routeCompliance === 'OFF_ROUTE' ? 'OFF_ROUTE' : 'UNKNOWN';
  return qualifiedDirection(effective, point) ? point.routeCompliance : 'UNKNOWN';
}
