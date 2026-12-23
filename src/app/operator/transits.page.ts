import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { Pagination, TransitRoute } from '../core/fleet.models';
import { StatePanelComponent } from '../shared/state-panel.component';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-transits-page',
  standalone: true,
  imports: [RouterLink, IonButton, IonContent, IonHeader, IonSearchbar, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent],
  template: `
    <ion-header>
      <ion-toolbar><ion-title>Official routes</ion-title></ion-toolbar>
      <ion-toolbar>
        <ion-searchbar class="search" aria-label="Search routes" placeholder="Search route code or name" [debounce]="300" (ionInput)="search($any($event).detail.value ?? '')" />
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        <p class="supporting-text">Routes are published by VALRYDE Admin. Open a route to assign one of its directions to your jeepney or group.</p>
        @if (error()) {
          <app-state-panel panelId="transits-error" icon="cloud-offline-outline" title="Routes unavailable" [message]="error()!" actionLabel="Try again" (action)="load(1)" />
        } @else if (!loading() && routes().length === 0) {
          <app-state-panel panelId="transits-empty" icon="map-outline" title="No official routes" [message]="query ? 'No route matches your search.' : 'No routes have been published yet.'" />
        } @else {
          <ion-list inset="true">
            @for (route of routes(); track route.id) {
              <ion-item [routerLink]="['/operator/transits', route.id]" detail="true">
                <span slot="start" class="swatch" [style.background]="route.routeColorHex" aria-hidden="true"></span>
                <ion-label class="ion-text-wrap">
                  <h2>{{ route.routeCode }} · {{ route.publicName }}</h2>
                  <p>{{ route.directions.length }} {{ route.directions.length === 1 ? 'direction' : 'directions' }}</p>
                </ion-label>
              </ion-item>
            }
          </ion-list>
          @if (loading()) {
            <p role="status"><ion-spinner name="crescent" /> Loading routes…</p>
          } @else if (pagination() && pagination()!.page < pagination()!.totalPages) {
            <ion-button expand="block" fill="outline" (click)="load(pagination()!.page + 1)">Load more</ion-button>
          }
        }
      </main>
    </ion-content>
  `,
  styles: `
    .search { padding-inline: var(--vr-space-3); }
    .swatch { border: 1px solid var(--vr-color-border); border-radius: 50%; height: 1.5rem; width: 1.5rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitsPage {
  private readonly api = inject(FleetApiService);
  private loadEpoch = 0;
  private entered = false;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly routes = signal<TransitRoute[]>([]);
  protected readonly pagination = signal<Pagination | null>(null);
  protected query = '';

  constructor() {
    void this.load(1);
  }

  ionViewWillEnter(): void { if (this.entered) void this.load(1); this.entered = true; }

  protected search(query: string): void {
    this.query = query.trim().slice(0, 160);
    void this.load(1);
  }

  /** Server-side search and pagination (the only paginated Agent A collection). */
  protected async load(page: number): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await firstValueFrom(this.api.listRoutes({ q: this.query || undefined, page, pageSize: PAGE_SIZE }));
      if (epoch !== this.loadEpoch) return;
      this.routes.set(page === 1 ? result.routes : [...new Map([...this.routes(), ...result.routes].map(r => [r.id, r])).values()]);
      this.pagination.set(result.pagination);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'Official routes could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }
}
