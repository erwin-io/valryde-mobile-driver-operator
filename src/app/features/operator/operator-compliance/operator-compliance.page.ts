import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';

import { OperatorSnapshotStore } from "../operator-snapshot.store";
import type { ComplianceStatus } from "../operator-tracking.service";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-operator-compliance-page',
  standalone: true,
  imports: [RouterLink, DatePipe, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList,
    IonSegment, IonSegmentButton, IonSpinner, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  providers: [OperatorSnapshotStore],
  templateUrl: './operator-compliance.page.html',
  styleUrl: "./operator-compliance.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorCompliancePage {
  protected readonly live = inject(OperatorSnapshotStore);
  protected readonly filter = signal<ComplianceStatus>('OFF_ROUTE');
  protected readonly filtered = computed(() => this.live.view()?.vehicles.filter(v => v.routeCompliance === this.filter()) ?? []);
  ionViewWillEnter(): void { this.live.start(); }
  ionViewWillLeave(): void { this.live.stop(); }
  protected changeFilter(value: string | number | undefined): void {
    if (value === 'OFF_ROUTE' || value === 'ON_ROUTE' || value === 'UNKNOWN') this.filter.set(value);
  }
}
