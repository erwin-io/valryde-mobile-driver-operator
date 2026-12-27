import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { FleetApiService } from '../../../core/fleet-api.service';
import type { FleetGroup, Jeepney } from '../../../core/fleet.models';
import type { TrackingView } from '../../../core/scoped-mobile-tracking';
import { SessionService } from '../../../core/session.service';
import type { MobileRole } from '../../../core/auth.models';
import type { DriverLiveContext } from '../driver-live-context';
import { DriverTrackingService, decodeGroupMembers } from '../driver-tracking.service';
import { STATIC_ROUTE_MAP_FACTORY } from '../static-route-map/static-route-map.component';
import { DriverGroupPage } from './driver-group.page';
import type { GroupMemberDetails } from './group-member-details';

const jeepneyId='a1111111-1111-4111-8111-111111111111', driverId='b1111111-1111-4111-8111-111111111111';
const other='c1111111-1111-4111-8111-111111111111';
const groupId='d1111111-1111-4111-8111-111111111111', group2Id='d1111111-1111-4111-8111-111111111112';
const roster=decodeGroupMembers([
  {memberType:'JEEPNEY',jeepneyId,plateNo:'TEST 123',colorHex:'#155E75',status:'ACTIVE',activeDriverId:driverId},
  {memberType:'DRIVER',driverId,displayName:'Fixture driver',status:'ACTIVE',activeJeepneyId:jeepneyId},
]);
const jeepney:Jeepney={id:jeepneyId,operatorId:'op',plateNo:'TEST 123',colorHex:'#155E75',status:'ACTIVE',description:null,approvedAt:null,createdAt:'2026-12-22T04:00:00Z',updatedAt:'2026-12-22T04:00:00Z'};
const group=(id:string):FleetGroup=>({id,name:id===groupId?'Fixture group':'Second group',operatorId:'op',status:'ACTIVE',description:null,createdAt:'2026-12-22T04:00:00Z',updatedAt:'2026-12-22T04:00:00Z'});
const row={jeepneyId,routeId:null,directionId:null,routeCompliance:'UNKNOWN' as const,availableUntil:'2026-12-22T04:30:00Z',position:{latitude:10.3,longitude:123.9,heading:60,fixTime:'2026-12-22T04:29:45Z'}};
const nextFrame=()=>new Promise(resolve=>setTimeout(resolve));

describe('Driver Group page with authorized tracking feed',()=>{
  const render=async(rosterOverride=roster)=>{
    const own=new Subject<TrackingView>(), groupFeed=new Subject<TrackingView>(), secondFeed=new Subject<TrackingView>();
    const role=signal<MobileRole|null>('DRIVER');
    const members=vi.fn(async()=>rosterOverride);
    const groupTracking=vi.fn((id:string)=>id===groupId?groupFeed:secondFeed);
    const map={loaded:vi.fn(()=>true),once:vi.fn((_event:string,cb:()=>void)=>cb()),getSource:vi.fn(()=>undefined),addSource:vi.fn(),addLayer:vi.fn(),
      setPaintProperty:vi.fn(),fitBounds:vi.fn(),easeTo:vi.fn(),resize:vi.fn(),remove:vi.fn()};
    TestBed.configureTestingModule({imports:[DriverGroupPage],providers:[
      provideRouter([]),
      {provide:FleetApiService,useValue:{currentAssignment:()=>of({driverId,jeepneyId}),listJeepneys:()=>of([jeepney])}},
      {provide:SessionService,useValue:{activeRole:role,user:()=>null}},
      {provide:DriverTrackingService,useValue:{own:()=>own,permittedGroups:async()=>[group(groupId),group(group2Id)],members,group:groupTracking}},
      {provide:STATIC_ROUTE_MAP_FACTORY,useValue:vi.fn(async()=>map as unknown as MapLibreMap)},
    ]});
    const fixture=TestBed.createComponent(DriverGroupPage);
    fixture.detectChanges();
    const settle=async()=>{await nextFrame();await fixture.whenStable();fixture.detectChanges();await nextFrame();fixture.detectChanges();};
    await settle();
    const page=fixture.componentInstance as unknown as {
      live:DriverLiveContext; selectedMember():GroupMemberDetails|null; chooseGroup(id:string):void; ionViewWillLeave():void;
    };
    const host=fixture.nativeElement as HTMLElement;
    return {fixture,page,settle,host,own,groupFeed,secondFeed,role,members,groupTracking};
  };

  it('shows permitted groupmate details, retains last measured timestamp through stale GPS, and clears scope on loss', async()=>{
    const {fixture,page,settle,host,groupFeed,members,groupTracking}=await render();
    expect(host.textContent).toContain('Not available');
    expect(host.textContent).toContain('TEST 123');
    expect(host.textContent).toContain('Fixture driver');
    groupFeed.next({status:'available',vehicles:[row,{...row,jeepneyId:other}]});
    await settle();
    expect(host.textContent).toContain('Fresh GPS');
    expect(host.textContent).toContain('1 of 1 vehicles');
    expect(host.textContent).not.toContain('Not available');
    const item=Array.from(host.querySelectorAll('ion-item')).find(el=>el.textContent?.includes('TEST 123'))!;
    item.click(); await settle();
    expect(page.selectedMember()?.title).toBe('TEST 123');
    expect(page.selectedMember()?.tracking?.lastSeen).toBe(row.position.fixTime);
    expect(page.selectedMember()?.linkedTitle).toBe('Fixture driver');
    expect(document.querySelector('ion-modal')?.classList.contains('task-modal')).toBe(true);
    groupFeed.next({status:'available',vehicles:[]}); await settle();
    expect(page.live.groupPoints()).toEqual([]);
    expect(page.selectedMember()?.tracking).toEqual({current:null,lastSeen:row.position.fixTime,source:'session'});
    expect(host.textContent).toContain('No fresh GPS');
    expect(members).toHaveBeenCalledOnce(); expect(groupTracking).toHaveBeenCalledOnce();
    groupFeed.next({status:'scope-lost',vehicles:[]}); await settle();
    expect(page.live.groupLastSeen().size).toBe(0);
    expect(page.selectedMember()).toBeNull();
    expect(host.textContent).not.toContain('TEST 123');
    expect(host.textContent).not.toContain('Fixture driver');
    fixture.destroy();
  });

  it('shows a timestamp-only recorded checkpoint when opening the group without current GPS', async()=>{
    const checkpoint='2026-12-22T03:29:45Z';
    const known=roster.map(member=>member.memberType==='JEEPNEY'?{...member,lastSeenAt:checkpoint}:member);
    const {fixture,page,settle,host,groupFeed}=await render(known);
    groupFeed.next({status:'available',vehicles:[]});
    await settle();
    expect(host.textContent).toContain('Last recorded:');
    expect(host.textContent).not.toContain('Not available');
    const item=Array.from(host.querySelectorAll('ion-item')).find(el=>el.textContent?.includes('TEST 123'))!;
    item.click(); await settle();
    expect(page.selectedMember()?.tracking).toEqual({current:null,lastSeen:checkpoint,source:'checkpoint'});
    expect(page.live.groupPoints()).toEqual([]);
    fixture.destroy();
  });

  it('clears previous group measurements on group change, ignores late callbacks, and clears on role switch',async()=>{
    const {fixture,page,settle,groupFeed,secondFeed,role,groupTracking}=await render();
    groupFeed.next({status:'available',vehicles:[row]}); await settle();
    expect(page.live.groupLastSeen().get(jeepneyId)).toBe(row.position.fixTime);
    page.chooseGroup(group2Id); await settle();
    expect(page.live.groupLastSeen().size).toBe(0);
    groupFeed.next({status:'available',vehicles:[row]}); await settle();
    expect(page.live.groupLastSeen().size).toBe(0);
    secondFeed.next({status:'available',vehicles:[row]}); await settle();
    expect(page.live.groupLastSeen().get(jeepneyId)).toBe(row.position.fixTime);
    expect(groupTracking).toHaveBeenCalledTimes(2);
    role.set('OPERATOR'); await settle();
    expect(page.live.groupLastSeen().size).toBe(0);
    expect(page.live.members()).toEqual([]);
    fixture.destroy();
  });
});
