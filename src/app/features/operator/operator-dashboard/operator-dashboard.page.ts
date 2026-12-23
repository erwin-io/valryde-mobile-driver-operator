import { ChangeDetectionStrategy, Component, inject, input, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, checkmarkCircleOutline, peopleOutline, trailSignOutline, warningOutline, mapOutline, statsChartOutline, refreshOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';

import { FleetApiService } from "../../../core/fleet-api.service";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { OperatorSnapshotStore } from "../operator-snapshot.store";

@Component({
  selector: 'app-operator-dashboard-page',
  standalone: true,
  imports: [RouterLink, IonButton, IonCard, IonCardContent, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent],
  providers: [OperatorSnapshotStore],
  templateUrl: './operator-dashboard.page.html',
  styleUrl: "./operator-dashboard.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorDashboardPage implements OnInit {
  private readonly api = inject(FleetApiService);
  protected readonly live = inject(OperatorSnapshotStore);
  private entered = false;
  private loadEpoch = 0;
  readonly foundationPreview = input(false);
  protected readonly counts = signal<{ jeepneys: number | null; active: number | null; pending: number | null; groups: number | null; drivers: number | null } | null>(null);
  protected readonly trackingItems = [
    { title: 'Group live tracking', subtitle: 'View permitted fresh positions', icon: 'map-outline', link: '/operator/fleet/live' },
    { title: 'Route compliance', subtitle: 'Review current off-route vehicles', icon: 'warning-outline', link: '/operator/fleet/compliance' },
    { title: 'Transit summaries', subtitle: 'Status by direction or fleet group', icon: 'stats-chart-outline', link: '/operator/transits/summary' },
  ] as const;
  protected readonly managementItems = [
    { title: 'Jeepneys', subtitle: 'Vehicles, applications and routes', icon: 'bus-outline', link: '/operator/fleet/jeepneys' },
    { title: 'Fleet groups', subtitle: 'Organize jeepneys and drivers', icon: 'people-outline', link: '/operator/fleet/groups' },
    { title: 'Drivers', subtitle: 'Directory and vehicle assignments', icon: 'people-outline', link: '/operator/fleet/drivers' },
  ] as const;

  ngOnInit(): void {
    if (!this.foundationPreview()) { void this.load(); this.live.start(); }
  }

  ionViewWillEnter(): void {
    if (this.entered && !this.foundationPreview()) { void this.load(); this.live.start(); }
    this.entered = true;
  }

  ionViewWillLeave(): void { this.live.stop(); ++this.loadEpoch; this.counts.set(null); }

  /** Plain business counts; streaming status is an independent, operator-scoped snapshot. */
  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    const [jeepneys, groups, drivers] = await Promise.allSettled([
      firstValueFrom(this.api.listJeepneys()),
      firstValueFrom(this.api.listGroups()),
      firstValueFrom(this.api.listDrivers({ page: 1, pageSize: 1 })),
    ]);
    if (epoch !== this.loadEpoch) return;
    if (jeepneys.status === 'rejected' && groups.status === 'rejected' && drivers.status === 'rejected') {
      this.counts.set(null);
      return;
    }
    const scopedJeepneys = jeepneys.status === 'fulfilled' ? jeepneys.value : null;
    this.counts.set({
      jeepneys: scopedJeepneys?.length ?? null,
      active: scopedJeepneys?.filter((j) => j.status === 'ACTIVE').length ?? null,
      pending: scopedJeepneys?.filter((j) => j.status === 'PENDING_APPROVAL').length ?? null,
      groups: groups.status === 'fulfilled' ? groups.value.length : null,
      drivers: drivers.status === 'fulfilled' ? drivers.value.pagination.total : null,
    });
  }

  constructor() { addIcons({ busOutline, checkmarkCircleOutline, peopleOutline, trailSignOutline, warningOutline, mapOutline, statsChartOutline, refreshOutline }); }
}
