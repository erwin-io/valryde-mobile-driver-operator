import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { SessionService } from '../../../core/session.service';
import { TokenStoreService } from '../../../core/token-store.service';
import { OperatorTrackingService, type OperatorSnapshot, type OperatorVehicle } from '../operator-tracking.service';
import { OperatorCompliancePage } from './operator-compliance.page';

const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const epoch = Date.parse('2026-12-28T05:00:00Z');
const iso = (ms: number) => new Date(epoch + ms).toISOString();
const vehicle = (id: string, compliance: 'ON_ROUTE' | 'OFF_ROUTE', now: number): OperatorVehicle => ({
  jeepneyId: id, directionId: null, plateNo: id === a ? '1234567' : '12345678',
  trackerStatus: 'ONLINE', locationStatus: 'CURRENT', motionStatus: 'MOVING',
  routeCompliance: compliance, availableUntil: iso(now + 15000),
  position: { latitude: 10.3, longitude: 123.9, heading: 20, speedKph: 15, fixTime: iso(now) },
});
const snapshot = (startedAt: number, now: number, offRoute: boolean): OperatorSnapshot => ({
  startedAt, snapshotAt: iso(now),
  vehicles: [vehicle(a, offRoute ? 'OFF_ROUTE' : 'ON_ROUTE', now), vehicle(b, 'ON_ROUTE', now)],
});

describe('Operator route compliance page foreground renewal', () => {
  it('updates the deviation counter and selected filter on confirmed re-entry without clearing a fresh pending view', async () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']});
    vi.spyOn(document,'hidden','get').mockReturnValue(false);
    vi.spyOn(navigator,'onLine','get').mockReturnValue(true);
    const pending = new Subject<OperatorSnapshot>();
    const load = vi.fn().mockImplementationOnce(() => of(snapshot(0, 0, true))).mockReturnValue(pending);
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), {provide:OperatorTrackingService,useValue:{readSnapshot:load}},
      {provide:TokenStoreService,useValue:{accessToken:signal('test-token')}},
      {provide:SessionService,useValue:{activeRole:signal('OPERATOR')}},
    ] });
    const fixture = TestBed.createComponent(OperatorCompliancePage);
    const page = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    const counters = () => Array.from(host.querySelectorAll('.status-grid strong'), n => n.textContent?.trim());
    const list = () => Array.from(host.querySelectorAll('ion-list h2'), n => n.textContent?.trim());
    try {
      page.ionViewWillEnter();
      fixture.detectChanges();
      expect(counters()).toEqual(['1','1','0']);
      expect(list()).toContain('1234567');
      expect(list()).not.toContain('12345678');

      // Deadline from the lease is 12s. The prior authenticated result still has
      // time left while this single renewal is outstanding.
      await vi.advanceTimersByTimeAsync(12000);
      fixture.detectChanges();
      expect(load).toHaveBeenCalledTimes(2);
      expect(counters()).toEqual(['1','1','0']);
      expect(list()).toContain('1234567');
      expect(host.textContent).not.toContain('Checking your fleet');

      const segment = host.querySelector('ion-segment');
      segment?.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'ON_ROUTE'}}));
      fixture.detectChanges();
      expect(list()).not.toContain('1234567');
      expect(list()).toContain('12345678');
      pending.next(snapshot(12000,12000,false));
      fixture.detectChanges();
      expect(counters()).toEqual(['0','2','0']);
      expect(list()).toContain('1234567');
      expect(list()).toContain('12345678');
      segment?.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'OFF_ROUTE'}}));
      fixture.detectChanges();
      expect(host.textContent).toContain('No current deviations reported');

      page.ionViewWillLeave();
      await vi.advanceTimersByTimeAsync(60000);
      expect(load).toHaveBeenCalledTimes(2);
    } finally {
      fixture.destroy();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
});
