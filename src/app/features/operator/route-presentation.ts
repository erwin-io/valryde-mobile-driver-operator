import type { TransitRoute } from '../../core/fleet.models';
export function routeEndpoints(route: TransitRoute): string {
  const direction = route.directions[0];
  return direction ? `${direction.originName} – ${direction.destinationName}` : '';
}
export function routeTitle(route: TransitRoute): string {
  const name = route.publicName.trim();
  return name && name.toLowerCase() !== route.routeCode.trim().toLowerCase() ? name : routeEndpoints(route) || 'Official route';
}
export function routeOptionLabel(route: TransitRoute): string { return `${route.routeCode} · ${routeTitle(route)}`; }
export function badgeColor(hex: string): string { return /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#5e6b65'; }
export function badgeForeground(hex: string): string {
  const c = badgeColor(hex);
  const rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return luminance > 0.179 ? '#000000' : '#ffffff';
}
