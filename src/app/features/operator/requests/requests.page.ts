import { ChangeDetectionStrategy, Component, type OnDestroy, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonButton } from '@ionic/angular/ion-button';
import { IonNote } from '@ionic/angular/ion-note';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { GpsSetupRequest, Jeepney, VehicleApplication, RouteChangeRequest } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-requests-page',
  standalone: true,
  imports: [IonAlert, IonButton, IonNote, RouterLink, IonContent, IonHeader, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  templateUrl: './requests.page.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage implements OnDestroy {
  private readonly api = inject(FleetApiService);
  private entered = false;
  private visible = true;
  private viewEpoch = 0;
  private loadEpoch = 0;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly applications = signal<VehicleApplication[]>([]);
  protected readonly gpsRequests = signal<GpsSetupRequest[]>([]);
  private readonly jeepneys = signal<Jeepney[]>([]);
  private readonly plates = computed(() => new Map(this.jeepneys().map((j) => [j.id, j.plateNo])));
  protected readonly routeRequests = signal<RouteChangeRequest[]>([]);
  protected readonly routeLoading = signal(true);
  protected readonly routeError = signal<string|null>(null);
  protected readonly routePage = signal(1);
  protected readonly routePages = signal(1);
  protected readonly saving = signal(false);
  protected readonly submitError = signal<string|null>(null);
  protected readonly withdrawing = signal<RouteChangeRequest|null>(null);
  protected readonly withdrawButtons = [{text:'Cancel',role:'cancel'}, {text:'Withdraw',role:'destructive',handler:()=>void this.withdraw()}];
  private routeEpoch = 0;
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  constructor() {
    void this.load();
    void this.loadRouteChanges();
  }

  ionViewWillEnter(): void {
    this.visible = true;
    if (this.entered) { void this.load(); void this.loadRouteChanges(); }
    this.entered = true;
  }

  ionViewWillLeave(): void {
    this.visible = false;
    ++this.viewEpoch;
    ++this.loadEpoch;
    ++this.routeEpoch;
    this.withdrawing.set(null);
    this.submitError.set(null);
  }

  ngOnDestroy(): void { this.ionViewWillLeave(); }

  protected async loadRouteChanges(page = 1): Promise<void> {
    const epoch = ++this.routeEpoch;
    this.routeLoading.set(true);
    this.routeError.set(null);
    try {
      const result = await firstValueFrom(this.api.listRouteChanges({page}));
      if (epoch !== this.routeEpoch) return;
      const records = new Map((page === 1 ? [] : this.routeRequests()).map(r=>[r.id,r]));
      for (const record of result.requests) records.set(record.id, record);
      this.routeRequests.set([...records.values()]);
      this.routePage.set(result.pagination.page);
      this.routePages.set(result.pagination.totalPages);
    } catch {
      if (epoch === this.routeEpoch) this.routeError.set('Route requests are unavailable on the current API. Official routes remain managed by VALRYDE Admin.');
    } finally { if(epoch === this.routeEpoch) this.routeLoading.set(false); }
  }
  protected async withdraw(): Promise<void> {
    const record=this.withdrawing();
    if (!this.visible || !record || record.status!=='PENDING' || this.saving()) return;
    const epoch = this.viewEpoch;
    this.saving.set(true);this.submitError.set(null);
    try {await firstValueFrom(this.api.withdrawRouteChange(record.id));if (this.visible) await this.loadRouteChanges();}
    catch(error:unknown){if (epoch === this.viewEpoch) this.submitError.set(apiErrorMessage(error,'The request could not be withdrawn.'));}
    finally{this.saving.set(false);}
  }

  protected plate(jeepneyId: string): string {
    return this.plates().get(jeepneyId) ?? 'Jeepney';
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [applications, gpsRequests, jeepneys] = await Promise.all([
        firstValueFrom(this.api.listApplications()),
        firstValueFrom(this.api.listGpsRequests()),
        firstValueFrom(this.api.listJeepneys()),
      ]);
      if (epoch !== this.loadEpoch) return;
      this.applications.set(applications);
      this.gpsRequests.set(gpsRequests);
      this.jeepneys.set(jeepneys);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'Your requests could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }
}
