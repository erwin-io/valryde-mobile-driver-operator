import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { Pagination } from './fleet.models';
import type { TransitProposal, TransitProposalInput } from './transit-proposal.models';

@Injectable({ providedIn: 'root' })
export class TransitProposalApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/transit-route-proposals`;

  list(page = 1): Observable<{ proposals: TransitProposal[]; pagination: Pagination }> {
    return this.http.get<{ proposals: TransitProposal[]; pagination: Pagination }>(this.base,
      { params: new HttpParams().set('page', page).set('pageSize', 20) });
  }

  submit(input: TransitProposalInput): Observable<TransitProposal> {
    return this.http.post<{ proposal: TransitProposal }>(this.base, input).pipe(map(response => response.proposal));
  }

  withdraw(id: string): Observable<TransitProposal> {
    return this.http.post<{ proposal: TransitProposal }>(`${this.base}/${encodeURIComponent(id)}/withdraw`, {})
      .pipe(map(response => response.proposal));
  }
}
