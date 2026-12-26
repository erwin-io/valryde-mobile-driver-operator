import { badgeColor, badgeForeground, routeOptionLabel, routeTitle } from './route-presentation';
import type { TransitRoute } from '../../core/fleet.models';
const route = {routeCode:'01K',publicName:'01K',directions:[{originName:'Parkmall',destinationName:'Urgello'}]} as TransitRoute;
describe('Official route presentation', () => {
  it('avoids duplicate names and leaves backend direction geometry untouched', () => {
    expect(routeTitle(route)).toBe('Parkmall – Urgello');
    expect(routeOptionLabel(route)).toBe('01K · Parkmall – Urgello');
    expect(routeTitle({...route,publicName:'Cebu express'})).toBe('Cebu express');
  });
  it('preserves valid route colors and ensures contrast', () => {
    expect(badgeColor('#FF0000')).toBe('#FF0000');
    expect(badgeForeground('#FF0000')).toBe('#000000');
    expect(badgeForeground('#0000FF')).toBe('#ffffff');
    expect(badgeForeground('#FFFFFF')).toBe('#000000');
    expect(badgeColor('bad')).toBe('#5e6b65');
  });
});
