import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeOperatorSnapshot, ageOperatorSnapshot, summarizeVehicles, OperatorTrackingService } from './operator-tracking.service';
import { buildRouteSummary, buildGroupSummary } from "./operator-transit-summary/operator-transit-summary.page";
import { permittedGroupVehicles } from "./operator-group-live/operator-group-live.page";
import { groupGeoJson } from "./operator-group-map/operator-group-map.component";
import type { Vehicle } from "../../core/scoped-mobile-tracking";

const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
const g='10000000-0000-4000-8000-000000000003',d='10000000-0000-4000-8000-000000000004';
const now='2026-12-23T10:00:00.000Z', until='2026-12-23T10:00:30.000Z';
const position={latitude:10.3157,longitude:123.8854,heading:20,speedKph:15,fixTime:now};
const online={jeepneyId:a,routeId:d,directionId:d,assignedRouteId:d,groupIds:[g],plateNo:'ABC 123',colorHex:'#123456',trackerStatus:'ONLINE',motionStatus:'MOVING',locationStatus:'CURRENT',routeCompliance:'OFF_ROUTE',availableUntil:until,position};
const offline={...online,jeepneyId:b,routeId:null,directionId:null,assignedRouteId:null,groupIds:[],trackerStatus:'OFFLINE',motionStatus:'UNKNOWN',locationStatus:'NONE',routeCompliance:'UNKNOWN',availableUntil:null,position:null};
const envelope=(vehicles:unknown[])=>({schemaVersion:1,complete:true,snapshotAt:now,vehicles});

describe('operator scope snapshot',()=>{
  it('keeps explicit offline separate from unknown and strips private properties',()=>{
    const snapshot=decodeOperatorSnapshot(envelope([{...online,operatorId:'private',providerDeviceId:2},offline]),0);
    expect(snapshot.vehicles[0]).not.toHaveProperty('operatorId');
    expect(snapshot.vehicles[0]).not.toHaveProperty('providerDeviceId');
    expect(summarizeVehicles(snapshot.vehicles)).toMatchObject({total:2,online:1,offline:1,unknown:0,offRoute:1,complianceUnknown:1});
  });
  it('treats an expired snapshot as unknown, not offline or current',()=>{
    const snapshot=decodeOperatorSnapshot(envelope([online,offline]),0);
    expect(ageOperatorSnapshot(snapshot,0).vehicles[0].locationStatus).toBe('CURRENT');
    const aged=ageOperatorSnapshot(snapshot,30000);
    expect(aged.expired).toBe(true);
    expect(aged.vehicles[0].locationStatus).toBe('LAST_KNOWN');
    expect(summarizeVehicles(aged.vehicles)).toMatchObject({total:2,online:0,offline:0,unknown:2,complianceUnknown:2});
  });
  it('rejects duplicate ids, partial scope, malformed coordinates and fabricated future fixes',()=>{
    expect(()=>decodeOperatorSnapshot(envelope([online,online]),0)).toThrow();
    expect(()=>decodeOperatorSnapshot({...envelope([]),complete:false},0)).toThrow();
    expect(()=>decodeOperatorSnapshot(envelope([{...online,position:{...position,latitude:91}}]),0)).toThrow();
    expect(()=>decodeOperatorSnapshot(envelope([{...online,position:{...position,fixTime:until}}]),0)).toThrow();
  });
  it('computes assigned routes and overlapping group summaries without guessing',()=>{
    const rows=decodeOperatorSnapshot(envelope([online,offline]),0).vehicles;
    expect(buildRouteSummary(rows,new Map([[d,'Route 1']]))?.map(x=>[x.name,x.metrics.total])).toEqual([['Route 1',1],['No single active route',1]]);
    const noObservedDirection = decodeOperatorSnapshot(envelope([{...online, directionId:null,routeCompliance:'OFF_ROUTE'}]),0).vehicles;
    expect(buildRouteSummary(noObservedDirection,new Map([[d,'Route 1']]))?.[0].metrics).toMatchObject({total:1,offRoute:1});
    expect(buildGroupSummary(rows,new Map([[g,'Group 1']]))?.map(x=>[x.name,x.metrics.total])).toEqual([['Group 1',1],['No active fleet group',1]]);
    expect(buildRouteSummary([{...rows[0],assignedRouteId:undefined}],new Map())).toBeNull();
    expect(buildGroupSummary([{...rows[0],groupIds:undefined}],new Map())).toBeNull();
  });
  it('renders only permitted active member coordinates and clears on scope loss',()=>{
    const rows:Vehicle[]=[{jeepneyId:a,routeId:d,directionId:d,routeCompliance:'OFF_ROUTE',availableUntil:until,position},{jeepneyId:b,routeId:d,directionId:d,routeCompliance:'ON_ROUTE',availableUntil:until,position}];
    const members=[{jeepneyId:a,plateNo:'ABC 123',colorHex:'#123456',status:'ACTIVE' as const}];
    const visible=permittedGroupVehicles(members,{status:'available',vehicles:rows});
    expect(visible.map(x=>x.jeepneyId)).toEqual([a]);
    expect(groupGeoJson(visible).features[0].geometry.coordinates).toEqual([position.longitude,position.latitude]);
    expect(permittedGroupVehicles(members,{status:'scope-lost',vehicles:rows})).toEqual([]);
    expect(permittedGroupVehicles(members,{status:'unavailable',vehicles:rows})).toEqual([]);
  });
});

describe('operator HTTP scope',()=>{
  afterEach(()=>TestBed.inject(HttpTestingController).verify());
  it('requests the owner-scoped snapshot without any owner parameter',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    let result:unknown;
    TestBed.inject(OperatorTrackingService).readSnapshot().subscribe(v=>result=v);
    const req=TestBed.inject(HttpTestingController).expectOne('/api/tracking/operator/vehicles');
    expect(req.request.method).toBe('GET');
    req.flush(envelope([online]));
    expect(result).toMatchObject({vehicles:[{jeepneyId:a}]});
  });
  it('requests group membership with explicit type and strips all driver metadata',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    let result:unknown;
    TestBed.inject(OperatorTrackingService).groupMembers(g).subscribe(v=>result=v);
    const req=TestBed.inject(HttpTestingController).expectOne(r=>r.url.endsWith('/fleet-groups/'+g+'/members'));
    expect(req.request.params.get('memberType')).toBe('JEEPNEY');
    req.flush({members:[{memberType:'JEEPNEY',jeepneyId:a,plateNo:'ABC 123',colorHex:'#123456',status:'ACTIVE',activeDriverId:'private'}],pagination:{page:1,pageSize:100,total:1,totalPages:1}});
    expect(result).toEqual([{jeepneyId:a,plateNo:'ABC 123',colorHex:'#123456',status:'ACTIVE'}]);
  });
});
