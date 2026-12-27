import { decodeGroupMembers, groupVehicles, updateLastSeen } from './driver-tracking.service';
import type { TrackingView } from "../../core/scoped-mobile-tracking";
const jeepneyId='a1111111-1111-4111-8111-111111111111', driverId='b1111111-1111-4111-8111-111111111111';
const other='c1111111-1111-4111-8111-111111111111';
const jeepney={memberType:'JEEPNEY',jeepneyId,plateNo:'TEST 123',colorHex:'#155E75',status:'ACTIVE',activeDriverId:driverId};
const driver={memberType:'DRIVER',driverId,displayName:'Fixture driver',status:'ACTIVE',activeJeepneyId:jeepneyId};
const row={jeepneyId,routeId:null,directionId:null,routeCompliance:'UNKNOWN' as const,availableUntil:'2026-12-22T04:30:00Z',position:{latitude:10.3,longitude:123.9,heading:60,fixTime:'2026-12-22T04:29:45Z'}};
describe('Driver group scoped identity',()=>{
  it('joins only active group rows and matching driver assignment',()=>{
    const members=decodeGroupMembers([jeepney,driver]);
    const view:TrackingView={status:'available',vehicles:[row,{...row,jeepneyId:other}]};
    expect(groupVehicles(members,view,jeepneyId)).toEqual([{...row,plateNo:'TEST 123',colorHex:'#155E75',driverName:'Fixture driver',own:true}]);
    expect(groupVehicles(decodeGroupMembers([jeepney,{...driver,activeJeepneyId:other}]),view,null)[0].driverName).toBeNull();
    expect(groupVehicles(members,{status:'scope-lost',vehicles:[row]},jeepneyId)).toEqual([]);
  });
  it('rejects malformed identity/unsafe color, excludes inactive vehicle',()=>{
    expect(()=>decodeGroupMembers([{...jeepney,colorHex:'url(https://example.test)'}])).toThrow();
    expect(()=>decodeGroupMembers([{...driver,driverId:'invalid'}])).toThrow();
    expect(groupVehicles(decodeGroupMembers([{...jeepney,status:'INACTIVE'},driver]),{status:'available',vehicles:[row]},null)).toEqual([]);
  });
});

describe('Driver group measured last seen', () => {
  const members = decodeGroupMembers([jeepney, driver]);
  const point = groupVehicles(members, { status: 'available', vehicles: [row] }, jeepneyId)[0];
  it('retains only the newest measured timestamp, never another member or a stale position', () => {
    const later = { ...point, position: { ...point.position, fixTime: '2026-12-22T04:29:55Z' } };
    const initial = updateLastSeen(members, [point, { ...point, jeepneyId: other }], new Map());
    expect([...initial]).toEqual([[jeepneyId, row.position.fixTime]]);
    const newer = updateLastSeen(members, [later], initial);
    expect([...updateLastSeen(members, [point], newer)]).toEqual([[jeepneyId, later.position.fixTime]]);
    expect([...updateLastSeen(members, [], newer)]).toEqual([[jeepneyId, later.position.fixTime]]);
    expect([...updateLastSeen([], [point], newer)]).toEqual([]);
    expect([...updateLastSeen(decodeGroupMembers([{ ...jeepney, status: 'INACTIVE' }]), [point], newer)]).toEqual([]);
  });
});
