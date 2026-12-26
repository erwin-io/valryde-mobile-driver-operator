import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { FleetApiService } from '../../../core/fleet-api.service';
import { OperatorSnapshotStore } from '../operator-snapshot.store';
import { summarizeVehicles } from '../operator-tracking.service';
import { OperatorDashboardPage } from './operator-dashboard.page';

describe('Operator dashboard presentation', () => {
  const setup = async (preview = false, failDrivers = false) => {
    const summary = signal<ReturnType<typeof summarizeVehicles> | null>(null);
    const status = signal<'idle'|'loading'|'available'|'unavailable'|'expired'|'forbidden'>('unavailable');
    const live = { summary, status, view: () => ({snapshotAt: '2026-12-25T00:00:00Z'}), start: vi.fn(), stop: vi.fn(), refresh: vi.fn() };
    const api = {
      listJeepneys: vi.fn(() => of([])),
      listGroups: vi.fn(() => of([])),
      listDrivers: vi.fn(() => failDrivers ? throwError(() => Error('unavailable')) : of({pagination:{total:0}})),
    };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: FleetApiService, useValue: api }] });
    TestBed.overrideComponent(OperatorDashboardPage, {set: {providers:[{provide:OperatorSnapshotStore,useValue:live}]}});
    const fixture = TestBed.createComponent(OperatorDashboardPage);
    fixture.componentRef.setInput('foundationPreview',preview);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, live, api };
  };
  it('preserves actual zero counts and hides unverified GPS metrics', async () => {
    const {host} = await setup();
    expect(host.querySelector('.hero')?.textContent).toContain('GPS status not available');
    expect(host.querySelector('.motion-grid')).toBeNull();
    expect([...host.querySelectorAll('.metric-grid strong')].map(node => node.textContent?.trim())).toEqual(['0','0','0','0']);
  });
  it('distinguishes unavailable counts from confirmed zero', async () => {
    const {host} = await setup(false,true);
    expect([...host.querySelectorAll('.metric-grid strong')].map(node => node.textContent?.trim())).toEqual(['0','0','0','Unavailable']);
  });
  it('shows an empty monitored fleet only for a successful zero snapshot', async () => {
    const {host,fixture,live} = await setup();
    live.summary.set(summarizeVehicles([]));
    live.status.set('available');
    fixture.detectChanges();
    expect(host.querySelector('.hero')?.textContent).toContain('No tracked jeepneys yet');
    expect(host.querySelector('.connection-ring')).toBeNull();
  });
  it('shows unknown tracker separately from offline and removes expired numbers', async () => {
    const {host,fixture,live} = await setup();
    live.summary.set({total:2,online:0,offline:0,unknown:2,moving:0,stopped:0,motionUnknown:2,onRoute:0,offRoute:0,complianceUnknown:2});
    live.status.set('available');
    fixture.detectChanges();
    expect(host.querySelector('.status-legend')?.textContent?.replace(/\s+/g,' ').trim()).toContain('Online0Offline0Unknown2');
    expect(host.querySelector('.hero')?.textContent).toContain('Unknown does not mean offline');
    live.status.set('expired');
    fixture.detectChanges();
    expect(host.querySelector('.hero')?.textContent).toContain('Snapshot expired');
    expect(host.querySelector('.status-legend')).toBeNull();
    expect(host.querySelector('.motion-grid')).toBeNull();
  });
  it('does not load business records or tracking in foundation preview', async () => {
    const {host,api,live} = await setup(true);
    expect(api.listJeepneys).not.toHaveBeenCalled();
    expect(live.start).not.toHaveBeenCalled();
    expect(host.querySelector('.hero')?.textContent).toContain('No tracking data is loaded in preview');
  });
});
