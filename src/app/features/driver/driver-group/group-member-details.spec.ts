import { decodeGroupMembers, groupVehicles, updateLastSeen } from '../driver-tracking.service';
import { groupMemberDetails } from './group-member-details';

const jeepneyId='a1111111-1111-4111-8111-111111111111', driverId='b1111111-1111-4111-8111-111111111111';
const other='c1111111-1111-4111-8111-111111111111';
const jeepney={memberType:'JEEPNEY',jeepneyId,plateNo:'TEST 123',colorHex:'#155E75',status:'ACTIVE',activeDriverId:driverId};
const driver={memberType:'DRIVER',driverId,displayName:'Fixture driver',status:'ACTIVE',activeJeepneyId:jeepneyId};
const row={jeepneyId,routeId:null,directionId:null,routeCompliance:'UNKNOWN' as const,availableUntil:'2026-12-22T04:30:00Z',position:{latitude:10.3,longitude:123.9,heading:60,fixTime:'2026-12-22T04:29:45Z'}};

describe('Group member details', () => {
  it('joins reciprocal active group assignments and displays genuine current or last seen vehicle timestamps', () => {
    const members=decodeGroupMembers([jeepney,driver]);
    const points=groupVehicles(members,{status:'available',vehicles:[row,{...row,jeepneyId:other}]},null);
    const measured=updateLastSeen(members,points,new Map());
    const [vehicle, driverInfo]=groupMemberDetails(members,points,measured);
    expect(vehicle.linkedTitle).toBe('Fixture driver');
    expect(driverInfo.linkedTitle).toBe('TEST 123');
    expect(vehicle.tracking?.current?.position.fixTime).toBe(row.position.fixTime);
    expect(driverInfo.tracking?.lastSeen).toBe(row.position.fixTime);
    for (const info of groupMemberDetails(members, [], measured)) {
      expect(info.tracking?.current).toBeNull();
      expect(info.tracking?.lastSeen).toBe(row.position.fixTime);
    }
    expect(groupMemberDetails(members,[],new Map())[0].tracking?.lastSeen).toBeNull();
  });
  it('labels the authorized durable checkpoint when no newer session fix exists', () => {
    const checkpoint = '2026-12-22T04:29:30Z';
    const members=decodeGroupMembers([{...jeepney,lastSeenAt:checkpoint},driver]);
    for (const info of groupMemberDetails(members, [], new Map())) {
      expect(info.tracking).toEqual({current:null,lastSeen:checkpoint,source:'checkpoint'});
    }
    const points=groupVehicles(members,{status:'available',vehicles:[row]},null);
    const measured=updateLastSeen(members,points,new Map());
    expect(groupMemberDetails(members, [], measured)[0].tracking).toEqual({current:null,lastSeen:row.position.fixTime,source:'session'});
    const cleared = updateLastSeen(decodeGroupMembers([{...jeepney,lastSeenAt:null},driver]),[],measured,true);
    expect(cleared.size).toBe(0);
    expect(()=>decodeGroupMembers([{...jeepney,lastSeenAt:'invalid'}])).toThrow();
  });
  it('never exposes non-group links, inactive vehicle telemetry, or improperly reciprocal drivers', () => {
    const unrelated=decodeGroupMembers([jeepney,{...driver,activeJeepneyId:other}]);
    const points=groupVehicles(unrelated,{status:'available',vehicles:[row]},null);
    const [vehicle, driverInfo]=groupMemberDetails(unrelated,points,new Map());
    expect(vehicle.linkedTitle).toBeNull();
    expect(driverInfo.linkedTitle).toBeNull();
    expect(driverInfo.tracking).toBeNull();
    const [inactive]=groupMemberDetails(decodeGroupMembers([{...jeepney,status:'INACTIVE'}]),points,new Map([[jeepneyId,row.position.fixTime]]));
    expect(inactive.tracking).toEqual({current:null,lastSeen:null,source:null});
    expect(groupMemberDetails([],points,new Map([[jeepneyId,row.position.fixTime]]))).toEqual([]);
  });
});
