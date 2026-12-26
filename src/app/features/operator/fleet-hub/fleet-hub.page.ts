import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, mapOutline, peopleOutline, personOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';

import { FleetApiService } from "../../../core/fleet-api.service";

@Component({
  selector: 'app-fleet-hub-page',
  standalone: true,
  imports: [RouterLink, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonNote, IonTitle, IonToolbar],
  templateUrl: './fleet-hub.page.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FleetHubPage {
  private readonly api = inject(FleetApiService);
  private loadEpoch = 0;
  protected readonly jeepneyCount = signal<number | null>(null);
  protected readonly groupCount = signal<number | null>(null);
  protected readonly driverCount = signal<number | null>(null);
  private entered = false;

  constructor() {
    addIcons({ busOutline, mapOutline, peopleOutline, personOutline });
    void this.load();
  }

  ionViewWillEnter(): void {
    if (this.entered) void this.load();
    this.entered = true;
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    // Counts are a convenience; on failure they are unavailable and each list shows its own error.
    const [jeepneys, groups, drivers] = await Promise.allSettled([
      firstValueFrom(this.api.listJeepneys()),
      firstValueFrom(this.api.listGroups()),
      firstValueFrom(this.api.listDrivers({ page: 1, pageSize: 1 })),
    ]);
    if (epoch !== this.loadEpoch) return;
    this.jeepneyCount.set(jeepneys.status === 'fulfilled' ? jeepneys.value.length : null);
    this.groupCount.set(groups.status === 'fulfilled' ? groups.value.length : null);
    this.driverCount.set(drivers.status === 'fulfilled' ? drivers.value.pagination.total : null);
  }
}
