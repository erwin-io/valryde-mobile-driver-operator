import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { FleetApiService } from '../../../core/fleet-api.service';
import type { TrackingView } from '../../../core/scoped-mobile-tracking';
import { DriverLiveContext } from '../driver-live-context';
import { DriverHomePage } from './driver-home.page';

describe('Driver home presentation', () => {
  it('does not mistake a loading assignment for no jeepney', async () => {
    const assignment = new Subject<null>();
    const live = {start:vi.fn(),stop:vi.fn(),own:signal<TrackingView|null>(null),ownPoint:()=>null};
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:FleetApiService,useValue:{currentAssignment:()=>assignment}}]});
    TestBed.overrideComponent(DriverHomePage,{set:{providers:[{provide:DriverLiveContext,useValue:live}]}});
    const fixture = TestBed.createComponent(DriverHomePage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('Checking your assignment');
    expect(host.textContent).not.toContain('No assigned jeepney');
    assignment.next(null); assignment.complete();
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable(); fixture.detectChanges();
    expect(host.textContent).toContain('No assigned jeepney');
    expect(live.start).not.toHaveBeenCalled();
  });
  it('refreshes on re-entry even if its initial assignment is still pending', async () => {
    const old = new Subject<{jeepneyId:string}>();
    const live = {start:vi.fn(),stop:vi.fn(),own:signal<TrackingView|null>(null),ownPoint:()=>null};
    const currentAssignment = vi.fn().mockReturnValueOnce(old).mockReturnValue(of(null));
    const listJeepneys = vi.fn();
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:FleetApiService,useValue:{currentAssignment,listJeepneys}}]});
    TestBed.overrideComponent(DriverHomePage,{set:{providers:[{provide:DriverLiveContext,useValue:live}]}});
    const fixture = TestBed.createComponent(DriverHomePage);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.ionViewWillEnter();
    expect(currentAssignment).toHaveBeenCalledOnce();
    page.ionViewWillLeave();
    page.ionViewWillEnter();
    old.next({jeepneyId:'old-private-id'}); old.complete();
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable(); fixture.detectChanges();
    expect(currentAssignment).toHaveBeenCalledTimes(2);
    expect(listJeepneys).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No assigned jeepney');
    expect(live.start).not.toHaveBeenCalled();
  });

  it('hides private assignment details if the authorized tracking scope is lost', async () => {
    const own = signal<TrackingView|null>(null);
    const live = {start:vi.fn(),stop:vi.fn(),own,ownPoint:()=>null};
    const api = {
      currentAssignment:()=>of({jeepneyId:'j1'}),
      listJeepneys:()=>of([{id:'j1',plateNo:'QA-123',status:'ACTIVE',colorHex:'#0054e9'}]),
      effectiveRoute:()=>of({route:{id:'r-1',routeCode:'01K',publicName:'Parkmall – Urgello',status:'ACTIVE'},directions:[],direction:null}),
    };
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:FleetApiService,useValue:api}]});
    TestBed.overrideComponent(DriverHomePage,{set:{providers:[{provide:DriverLiveContext,useValue:live}]}});
    const fixture = TestBed.createComponent(DriverHomePage);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable(); fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('QA-123');
    expect(host.textContent).toContain('01K · Parkmall – Urgello');
    own.set({status:'scope-lost',vehicles:[]});
    fixture.detectChanges();
    expect(host.textContent).toContain('Assignment access changed');
    expect(host.textContent).not.toContain('QA-123');
    expect(host.textContent).not.toContain('01K · Parkmall – Urgello');
  });
});
