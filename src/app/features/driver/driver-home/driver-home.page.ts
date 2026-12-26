import { ChangeDetectionStrategy, Component, computed, inject, type OnInit, type OnDestroy, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, pulseOutline, warningOutline, mapOutline, peopleOutline, personCircleOutline, cloudOfflineOutline, lockClosedOutline, refreshOutline } from 'ionicons/icons';

import { firstValueFrom } from 'rxjs';

import { apiErrorCode } from "../../../core/api-error";
import { qualifiedCompliance } from "../route-observation";
import { DriverLiveContext } from "../driver-live-context";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { Jeepney, EffectiveRoute } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-driver-home-page',
  standalone: true,
  providers: [DriverLiveContext],
  imports: [IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, RouterLink, StatusPillComponent, IonSpinner, DatePipe],
  templateUrl: './driver-home.page.html',
  styleUrl: "./driver-home.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverHomePage implements OnInit, OnDestroy {
  private readonly api = inject(FleetApiService);
  protected readonly live = inject(DriverLiveContext);
  private epoch = 0;
  private entered = false;
  /** null = not loaded. Each jeepney carries the server's effective-route summary. */
  protected readonly vehicles = signal<{ jeepney: Jeepney; route: string; effective: EffectiveRoute | null }[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  protected readonly compliance = computed(() => {
    const result = qualifiedCompliance(this.vehicles()?.[0]?.effective, this.live.ownPoint());
    return result === 'ON_ROUTE' ? 'On route' : result === 'OFF_ROUTE' ? 'Off route' : 'Unknown';
  });

  protected readonly assignmentNotice = computed(() => {
    if (this.loadFailed()) return { title: 'Jeepneys unavailable', message: 'Your assignment could not be loaded. Check your connection and try again.', icon: 'cloud-offline-outline', action: 'Try again', loading: false };
    if (this.vehicles() === null) return { title: 'Checking your assignment', message: 'Loading your assigned jeepney…', icon: 'bus-outline', action: null, loading: true };
    if (this.live.own()?.status === 'scope-lost') return { title: 'Assignment access changed', message: 'Refresh to confirm your current authorized assignment.', icon: 'lock-closed-outline', action: 'Refresh assignment', loading: false };
    if (this.vehicles()?.length === 0) return { title: 'No assigned jeepney', message: 'Contact your operator to associate your account and assign an eligible jeepney.', icon: 'bus-outline', action: 'Refresh assignment', loading: false };
    return null;
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    const epoch = ++this.epoch;
    this.live.stop(); this.vehicles.set(null);
    this.loadFailed.set(false);
    try {
      const assignment = await firstValueFrom(this.api.currentAssignment());
      if (epoch !== this.epoch) return;
      if (!assignment) { this.vehicles.set([]); return; }
      const vehicle = (await firstValueFrom(this.api.listJeepneys())).find(j => j.id === assignment.jeepneyId);
      if (epoch !== this.epoch) return;
      if (!vehicle) throw new Error('Assignment not available');
      const route = await this.routeSummary(vehicle.id);
      if (epoch !== this.epoch) return;
      this.vehicles.set([{ jeepney: vehicle, route: route.label, effective: route.effective }]);
      this.live.start(assignment, vehicle);
    } catch {
      if (epoch === this.epoch) this.loadFailed.set(true);
    }
  }

  ionViewWillLeave(): void { ++this.epoch; this.live.stop(); this.vehicles.set(null); }
  ionViewWillEnter(): void {
    if (this.entered) void this.load();
    this.entered = true;
  }
  ngOnDestroy(): void { this.ionViewWillLeave(); }

  private async routeSummary(jeepneyId: string): Promise<{ label: string; effective: EffectiveRoute | null }> {
    try {
      const effective = await firstValueFrom(this.api.effectiveRoute(jeepneyId));
      if (!effective) return { label: 'No route assigned', effective: null };
      const { route } = effective;
      return {
        label: route.routeCode === route.publicName ? route.routeCode : `${route.routeCode} · ${route.publicName}`,
        effective,
      };
    } catch (error: unknown) {
      return { label: apiErrorCode(error) === 'ROUTE_ASSIGNMENT_CONFLICT' ? 'Route unavailable — contact your operator' : 'Route not available', effective: null };
    }
  }

  constructor() {
    addIcons({ busOutline, pulseOutline, warningOutline, mapOutline, peopleOutline, personCircleOutline, cloudOfflineOutline, lockClosedOutline, refreshOutline });
  }
}
