import { ChangeDetectionStrategy, Component, inject, input, type OnInit, type OnDestroy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, pulseOutline, warningOutline } from 'ionicons/icons';

import { firstValueFrom } from 'rxjs';

import { apiErrorCode } from "../../../core/api-error";
import { DriverLiveContext } from "../driver-live-context";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { Jeepney } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-driver-home-page',
  standalone: true,
  providers: [DriverLiveContext],
  imports: [IonButton, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonTitle, IonToolbar, RouterLink, StatePanelComponent, StatusPillComponent],
  templateUrl: './driver-home.page.html',
  styleUrl: "./driver-home.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverHomePage implements OnInit, OnDestroy {
  private readonly api = inject(FleetApiService);
  protected readonly live = inject(DriverLiveContext);
  private epoch = 0;
  private entered = false;
  readonly foundationPreview = input(false);
  /** null = not loaded. Each jeepney carries the server's effective-route summary. */
  protected readonly vehicles = signal<{ jeepney: Jeepney; route: string }[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  ngOnInit(): void {
    if (!this.foundationPreview()) void this.load();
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
      if (!vehicle) throw new Error('Assignment not available');
      const route = await this.routeSummary(vehicle.id);
      if (epoch !== this.epoch) return;
      this.vehicles.set([{ jeepney: vehicle, route }]);
      this.live.start(assignment, vehicle);
    } catch {
      if (epoch === this.epoch) this.loadFailed.set(true);
    } finally { this.entered = true; }
  }

  ionViewWillLeave(): void { ++this.epoch; this.live.stop(); this.vehicles.set(null); }
  ionViewWillEnter(): void { if (this.entered && !this.foundationPreview()) void this.load(); }
  ngOnDestroy(): void { this.ionViewWillLeave(); }

  private async routeSummary(jeepneyId: string): Promise<string> {
    try {
      const route = await firstValueFrom(this.api.effectiveRoute(jeepneyId));
      return route ? `${route.direction.originName} → ${route.direction.destinationName}` : 'No route assigned';
    } catch (error: unknown) {
      return apiErrorCode(error) === 'ROUTE_ASSIGNMENT_CONFLICT' ? 'Route unavailable — contact your operator' : 'Route not available';
    }
  }

  constructor() {
    addIcons({ busOutline, pulseOutline, warningOutline });
  }
}
