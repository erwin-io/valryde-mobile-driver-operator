import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { ComponentFixture} from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TransitProposal, TransitProposalInput } from '../../../core/transit-proposal.models';
import { TransitProposalsPage } from './transit-proposals.page';

const BASE = '/api/transit-route-proposals';
const fixtureProposal: TransitProposal = {
  id: 'p1', operatorId: 'op1', operatorName: 'Operator', submittedByUserId: 'u1', submittedByName: 'Operator',
  proposedRouteCode: '06Z', publicName: 'New service', originName: 'North', destinationName: 'South', reason: 'More connections',
  status: 'PENDING', reviewNotes: null, reviewedByUserId: null, reviewedAt: null,
  createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z',
};
const response = (proposals: TransitProposal[], page = 1, totalPages = 1) =>
  ({ proposals, pagination: { page, pageSize: 20, total: proposals.length, totalPages } });

describe('Operator new route proposals', () => {
  let fixture: ComponentFixture<TransitProposalsPage>;
  let http: HttpTestingController;
  interface PageAccess {
    setField(key: keyof TransitProposalInput, value: string): void;
    valid(): boolean;
    submit(): Promise<void>;
    withdrawing: { set(value: TransitProposal): void };
    withdraw(): Promise<void>;
    load(page?: number): Promise<void>;
  }
  const page = () => fixture.componentInstance as unknown as PageAccess;
  const view = () => fixture.nativeElement as HTMLElement;
  const fill = (over: Partial<TransitProposalInput> = {}) => {
    const draft = { proposedRouteCode: ' 06Z ', publicName: ' New service ', originName: ' North ', destinationName: ' South ', reason: ' More connections ', ...over };
    for (const [key,value] of Object.entries(draft)) page().setField(key as keyof TransitProposalInput, value);
    fixture.detectChanges();
  };
  const list = () => http.expectOne(r => r.url === BASE && r.method === 'GET');

  beforeEach(() => {
    TestBed.configureTestingModule({ imports:[TransitProposalsPage], providers: [provideRouter([]),provideHttpClient(),provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TransitProposalsPage);
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('renders independent proposal history and sends only text proposal data from the validated form', async () => {
    const initial = list(); expect(initial.request.params.get('pageSize')).toBe('20');
    initial.flush(response([])); await fixture.whenStable(); fixture.detectChanges();
    expect(view().textContent).toContain('No proposals submitted yet');
    expect(page().valid()).toBe(false);
    fill({destinationName:'north'});
    expect(page().valid()).toBe(false);
    fill();
    expect(page().valid()).toBe(true);
    const work = page().submit();
    const repeated = page().submit();
    const post = http.expectOne(r => r.url === BASE && r.method === 'POST');
    expect(post.request.body).toEqual({ proposedRouteCode:'06Z', publicName:'New service', originName:'North', destinationName:'South', reason:'More connections' });
    expect(post.request.body).not.toHaveProperty('operatorId');
    expect(post.request.body).not.toHaveProperty('routeId');
    post.flush({ proposal: fixtureProposal });
    await Promise.resolve();
    list().flush(response([fixtureProposal]));
    await Promise.all([work,repeated]); fixture.detectChanges();
    expect(view().textContent).toContain('Proposal submitted for Admin review');
    expect(view().textContent).toContain('06Z · New service');
    expect(view().textContent).toContain('Pending');
  });

  it('shows reviewed status and reason, and explains that approval does not publish a route', async () => {
    list().flush(response([{...fixtureProposal,status:'APPROVED',reviewNotes:'Planning approved',reviewedAt:'2026-12-28T01:00:00Z'}]));
    await fixture.whenStable(); fixture.detectChanges();
    expect(view().textContent).toContain('Planning approved');
    expect(view().textContent).toContain('Approved for planning; this decision does not publish an official route');
    expect([...view().querySelectorAll('ion-button')].some(button=>button.textContent?.trim()==='Withdraw proposal')).toBe(false);
  });

  it('withdraws only a pending proposal through the dedicated endpoint and refreshes history', async () => {
    list().flush(response([fixtureProposal])); await fixture.whenStable();
    page().withdrawing.set(fixtureProposal);
    const work = page().withdraw();
    const post = http.expectOne(BASE+'/p1/withdraw');
    expect(post.request.method).toBe('POST');
    const updated = {...fixtureProposal,status:'WITHDRAWN' as const};
    post.flush({proposal:updated});
    await Promise.resolve();
    list().flush(response([updated]));
    await work; fixture.detectChanges();
    expect(view().textContent).toContain('Withdrawn');
    expect([...view().querySelectorAll('ion-button')].some(button=>button.textContent?.trim()==='Withdraw proposal')).toBe(false);
  });
});
