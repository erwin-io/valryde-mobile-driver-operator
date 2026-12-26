import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { Jeepney } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-jeepneys-page',
  standalone: true,
  imports: [
    RouterLink,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonSearchbar,
    IonSkeletonText,
    IonTitle,
    IonToolbar,
    StatePanelComponent,
    StatusPillComponent,
  ],
  templateUrl: './jeepneys.page.html',
  styleUrls: ["./jeepneys.page.scss", "../../../shared/styles/fleet-list.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JeepneysPage {
  private readonly api = inject(FleetApiService);
  private readonly router = inject(Router);
  private entered = false;
  private loadEpoch = 0;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly jeepneys = signal<Jeepney[]>([]);
  protected readonly query = signal('');
  // The list contract has no server search; filter what the server already scoped to this Operator.
  protected readonly visible = computed(() => {
    const q = this.query().trim().toUpperCase();
    return q ? this.jeepneys().filter((j) => j.plateNo.toUpperCase().includes(q)) : this.jeepneys();
  });
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  constructor() {
    void this.load();
  }

  /** Re-read on every return (after create/edit) instead of trusting a stale copy. */
  ionViewWillEnter(): void {
    if (this.entered) void this.load();
    this.entered = true;
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.state.set('loading');
    try {
      const jeepneys = await firstValueFrom(this.api.listJeepneys());
      if (epoch !== this.loadEpoch) return;
      this.jeepneys.set(jeepneys);
      this.state.set('ready');
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      this.error.set(apiErrorMessage(error, 'Your jeepneys could not be loaded.'));
      this.state.set('error');
    }
  }

  protected add(): void {
    void this.router.navigate(['/operator/fleet/jeepneys/new']);
  }
}
