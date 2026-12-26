import { badgeColor, badgeForeground, routeTitle, routeEndpoints } from '../route-presentation';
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

import { apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { Pagination, TransitRoute } from "../../../core/fleet.models";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";

const PAGE_SIZE = 20;

@Component({
  selector: 'app-transits-page',
  standalone: true,
  imports: [RouterLink, IonButton, IonContent, IonHeader, IonSearchbar, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent],
  templateUrl: './transits.page.html',
  styleUrl: "../../../shared/styles/fleet-list.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitsPage {
  protected readonly badgeColor = badgeColor;
  protected readonly badgeForeground = badgeForeground;
  protected readonly routeTitle = routeTitle;
  protected readonly routeEndpoints = routeEndpoints;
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
