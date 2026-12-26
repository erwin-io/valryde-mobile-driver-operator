import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';

import { FleetApiService } from './fleet-api.service';
import type { JeepneyUpdate } from './fleet.models';

describe('FleetApiService', () => {
  let api: FleetApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(FleetApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ['listJeepneys', '/api/jeepneys', { jeepneys: [] }],
    ['listGroups', '/api/fleet-groups', { groups: [] }],
    ['listApplications', '/api/vehicle-applications', { applications: [] }],
  ] as const)('%s reads the Agent A collection', (method, url, body) => {
    let result: unknown;
    (api[method]() as Observable<unknown>).subscribe((value: unknown) => (result = value));
    const pending = http.expectOne(url);
    expect(pending.request.method).toBe('GET');
    pending.flush(body);
    expect(result).toEqual([]);
  });

  it('creates a jeepney without an operatorId (ownership comes from the session)', () => {
    api.createJeepney({ plateNo: 'ABC 123', colorHex: '#1E88E5' }).subscribe();
    const pending = http.expectOne('/api/jeepneys');
    expect(pending.request.method).toBe('POST');
    expect(pending.request.body).toEqual({ plateNo: 'ABC 123', colorHex: '#1E88E5' });
    expect(pending.request.body).not.toHaveProperty('operatorId');
    pending.flush({ jeepney: {} });
  });

  it('updates only color and description, never status', () => {
    // Even a caller that smuggles extra fields past the type sends only what it passed; the type forbids status.
    const update: JeepneyUpdate = { colorHex: '#000000', description: null };
    api.updateJeepney('j-1', update).subscribe();
    const pending = http.expectOne('/api/jeepneys/j-1');
    expect(pending.request.method).toBe('PATCH');
    expect(pending.request.body).toEqual({ colorHex: '#000000', description: null });
    expect(pending.request.body).not.toHaveProperty('status');
    pending.flush({ jeepney: {} });
  });

  it('encodes path IDs', () => {
    api.effectiveRoute('a/b').subscribe();
    http.expectOne('/api/jeepneys/a%2Fb/effective-route').flush({ effectiveRoute: null });
  });

  it('submits an application without empty notes', () => {
    api.submitApplication('j-1').subscribe();
    const pending = http.expectOne('/api/vehicle-applications');
    expect(pending.request.body).toEqual({ jeepneyId: 'j-1' });
    pending.flush({ application: {} });
  });

  it('creates and updates groups with the Agent A fields only', () => {
    api.createGroup({ name: 'North' }).subscribe();
    const created = http.expectOne('/api/fleet-groups');
    expect(created.request.body).toEqual({ name: 'North' });
    created.flush({ group: {} });
    api.updateGroup('g-1', { status: 'INACTIVE' }).subscribe();
    const updated = http.expectOne('/api/fleet-groups/g-1');
    expect(updated.request.method).toBe('PATCH');
    expect(updated.request.body).toEqual({ status: 'INACTIVE' });
    updated.flush({ group: {} });
  });

  it('passes only approved Operator-safe filters to the G1 Driver directory', () => {
    api.listDrivers({ q: 'juan', status: 'ACTIVE', page: 2, pageSize: 10 }).subscribe();
    const pending = http.expectOne((request) => request.url === '/api/drivers');
    expect(pending.request.method).toBe('GET');
    expect(pending.request.params.toString()).toBe('q=juan&status=ACTIVE&page=2&pageSize=10');
    expect(pending.request.params.has('operatorId')).toBe(false);
    expect(pending.request.params.has('associated')).toBe(false);
    pending.flush({ drivers: [], pagination: { page: 2, pageSize: 10, total: 0, totalPages: 0 } });
  });

  it('assigns the Driver business ID, never userId', () => {
    api.assignDriver('j/1', 'driver-1').subscribe();
    const pending = http.expectOne('/api/jeepneys/j%2F1/driver-assignment');
    expect(pending.request.method).toBe('POST');
    expect(pending.request.body).toEqual({ driverId: 'driver-1' });
    expect(pending.request.body).not.toHaveProperty('userId');
    pending.flush({ assignment: {} });
  });

  it('adds Driver and jeepney business IDs to a group', () => {
    api.addDriverToGroup('g/1', 'driver-1').subscribe();
    const driver = http.expectOne('/api/fleet-groups/g%2F1/drivers');
    expect(driver.request.body).toEqual({ driverId: 'driver-1' });
    driver.flush({ message: 'Driver added' });

    api.addJeepneyToGroup('g/1', 'jeepney-1').subscribe();
    const jeepney = http.expectOne('/api/fleet-groups/g%2F1/jeepneys');
    expect(jeepney.request.body).toEqual({ jeepneyId: 'jeepney-1' });
    jeepney.flush({ message: 'Jeepney added' });
  });

  it('associates only the existing Driver verified email, scoped to this Operator', () => {
    api.associateDriver('driver@example.test').subscribe();
    const request = http.expectOne('/api/driver-associations');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'driver@example.test' });
    request.flush({ association: {} });
  });

  it('unassigns the current Driver without a client-supplied driver or operator id', () => {
    api.unassignDriver('j/1').subscribe();
    const request = http.expectOne('/api/jeepneys/j%2F1/driver-assignment');
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush({ assignment: {} });
  });

  it('reads actual paginated group memberships and removes by member business ID only', () => {
    api.listGroupMembers('g/1', { memberType: 'DRIVER', page: 2, pageSize: 20 }).subscribe();
    const request = http.expectOne(r => r.url === '/api/fleet-groups/g%2F1/members');
    expect(request.request.params.toString()).toBe('memberType=DRIVER&page=2&pageSize=20');
    request.flush({ members: [], pagination: { page: 2, pageSize: 20, total: 0, totalPages: 0 } });
    api.removeDriverFromGroup('g/1', 'd/1').subscribe();
    const driver = http.expectOne('/api/fleet-groups/g%2F1/drivers/d%2F1');
    expect(driver.request.method).toBe('DELETE');
    driver.flush(null, { status: 204, statusText: 'No Content' });
    api.removeJeepneyFromGroup('g/1', 'j/1').subscribe();
    const jeepney = http.expectOne('/api/fleet-groups/g%2F1/jeepneys/j%2F1');
    expect(jeepney.request.method).toBe('DELETE');
    jeepney.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('submits a GPS request for an application only', () => {
    api.submitGpsRequest('a-1').subscribe();
    const pending = http.expectOne('/api/gps-setup-requests');
    expect(pending.request.body).toEqual({ vehicleApplicationId: 'a-1' });
    pending.flush({ request: {} });
  });

  it('sends GPS preference as UTC and never Admin schedule', () => {
    api.submitGpsRequest('a-1',{contactName:'Test',contactPhone:'09123456789',preferredInstallationAt:'2099-01-01T01:00:00.000Z'}).subscribe();
    const pending=http.expectOne('/api/gps-setup-requests');
    expect(pending.request.body).toEqual({vehicleApplicationId:'a-1',contactName:'Test',contactPhone:'09123456789',preferredInstallationAt:'2099-01-01T01:00:00.000Z'});
    pending.flush({request:{}});
  });

  it('lists, creates and withdraws a target-scoped route assignment change', () => {
    api.listRouteChanges({page:2,jeepneyId:'j-1',status:'PENDING'}).subscribe();
    const list=http.expectOne(r=>r.url==='/api/route-change-requests');
    expect(list.request.params.get('page')).toBe('2');
    expect(list.request.params.get('pageSize')).toBe('50');
    expect(list.request.params.get('jeepneyId')).toBe('j-1');
    expect(list.request.params.get('status')).toBe('PENDING');
    list.flush({requests:[],pagination:{page:2}});
    const input={routeId:'r-1',jeepneyId:'j-1',reason:'New terminal assignment'};
    api.createRouteChange(input).subscribe();
    const create=http.expectOne('/api/route-change-requests');
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(input);
    create.flush({request:{}});
    api.withdrawRouteChange('rc/1').subscribe();
    const withdraw=http.expectOne('/api/route-change-requests/rc%2F1/withdraw');
    expect(withdraw.request.method).toBe('POST');
    expect(withdraw.request.body).toEqual({});
    withdraw.flush({request:{}});
  });

  it('passes search and pagination to the public route list', () => {
    api.listRoutes({ q: 'cubao', page: 2, pageSize: 20 }).subscribe();
    const pending = http.expectOne((r) => r.url === '/api/transit-routes');
    expect(pending.request.params.toString()).toBe('q=cubao&page=2&pageSize=20');
    pending.flush({ routes: [], pagination: {} });
  });

  it('assigns a route direction to exactly one target', () => {
    api.assignRoute('r-1', { jeepneyId: 'j-1' }).subscribe();
    const pending = http.expectOne('/api/route-assignments');
    expect(pending.request.body).toEqual({ routeId: 'r-1', jeepneyId: 'j-1' });
    pending.flush({ assignment: {} });
  });
});
