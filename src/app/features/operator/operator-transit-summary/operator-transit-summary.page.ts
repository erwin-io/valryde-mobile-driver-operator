import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { EMPTY, catchError, expand, map, of, reduce, timeout, type Subscription } from 'rxjs';

import { FleetApiService } from "../../../core/fleet-api.service";
import { OperatorSnapshotStore } from "../operator-snapshot.store";
import { summarizeVehicles, type OperatorVehicle } from "../operator-tracking.service";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";

export interface SummaryBucket { key: string; name: string; metrics: ReturnType<typeof summarizeVehicles> }
/** A null assignment may also mean no single effective direction due to conflict; don't guess intent. */
export function buildDirectionSummary(vehicles: readonly OperatorVehicle[], names: ReadonlyMap<string, string>): SummaryBucket[] | null {
  if (vehicles.some(v => v.assignedDirectionId === undefined)) return null;
  const grouped = new Map<string, OperatorVehicle[]>();
  for (const vehicle of vehicles) {
    const key = vehicle.assignedDirectionId ?? 'none';
    grouped.set(key, [...(grouped.get(key) ?? []), vehicle]);
  }
  return [...grouped].map(([key, rows]) => ({ key, name: key === 'none' ? 'No single active direction' : names.get(key) ?? 'Assigned direction · label unavailable', metrics: summarizeVehicles(rows) }));
}
export function buildGroupSummary(vehicles: readonly OperatorVehicle[], names: ReadonlyMap<string, string>): SummaryBucket[] | null {
  if (vehicles.some(v => v.groupIds === undefined)) return null;
  const grouped = new Map<string, OperatorVehicle[]>();
  for (const [key] of names) grouped.set(key, []);
  for (const vehicle of vehicles) {
    const ids = vehicle.groupIds?.length ? vehicle.groupIds : ['none'];
    for (const key of ids) grouped.set(key, [...(grouped.get(key) ?? []), vehicle]);
  }
  return [...grouped].map(([key, rows]) => ({ key, name: key === 'none' ? 'No active fleet group' : names.get(key) ?? 'Fleet group · label unavailable', metrics: summarizeVehicles(rows) }));
}

@Component({
  selector: 'app-operator-transit-summary-page',
  standalone: true,
  imports: [DatePipe, IonBackButton, IonButton, IonButtons, IonCard, IonCardContent, IonContent, IonHeader,
    IonLabel, IonSegment, IonSegmentButton, IonSpinner, IonTitle, IonToolbar, StatePanelComponent],
  providers: [OperatorSnapshotStore],
  templateUrl: './operator-transit-summary.page.html',
  styleUrl: "./operator-transit-summary.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorTransitSummaryPage {
  protected readonly live = inject(OperatorSnapshotStore);
  private readonly api = inject(FleetApiService);
  private readonly directions = signal<ReadonlyMap<string,string>>(new Map());
  private readonly groups = signal<ReadonlyMap<string,string>>(new Map());
  private catalogSubscription?: Subscription;
  private groupsSubscription?: Subscription;
  protected readonly kind = signal<'direction' | 'group'>('direction');
  protected readonly buckets = computed(() => {
    const view = this.live.view();
    return !view ? null : this.kind() === 'direction' ? buildDirectionSummary(view.vehicles, this.directions()) : buildGroupSummary(view.vehicles, this.groups());
  });

  constructor() { inject(DestroyRef).onDestroy(() => this.ionViewWillLeave()); }
  ionViewWillEnter(): void { this.live.start(); this.loadLabels(); }
  ionViewWillLeave(): void {
    this.live.stop(); this.catalogSubscription?.unsubscribe(); this.groupsSubscription?.unsubscribe();
    this.directions.set(new Map()); this.groups.set(new Map());
  }
  protected changeKind(value: string | number | undefined): void {
    if (value === 'direction' || value === 'group') this.kind.set(value);
  }
  protected refresh(): void { this.live.refresh(); this.loadLabels(); }
  private loadLabels(): void {
    this.catalogSubscription?.unsubscribe();
    this.groupsSubscription?.unsubscribe();
    this.directions.set(new Map()); this.groups.set(new Map());
    const page = (n: number) => this.api.listRoutes({ page:n, pageSize:100 }).pipe(timeout(8000));
    this.catalogSubscription = page(1).pipe(
      expand(result => result.pagination.page < Math.min(result.pagination.totalPages, 10) ? page(result.pagination.page + 1) : EMPTY, 1),
      reduce((labels, result) => {
        for (const route of result.routes) for (const direction of route.directions) {
          labels.set(direction.id, `${route.routeCode} · ${direction.originName} → ${direction.destinationName}`);
        }
        return labels;
      }, new Map<string,string>()),
      catchError(() => of(new Map<string,string>())),
    ).subscribe(labels => this.directions.set(labels));
    this.groupsSubscription = this.api.listGroups().pipe(timeout(8000),
      map(groups => new Map(groups.filter(g => g.status === 'ACTIVE').map(g => [g.id,g.name]))),
      catchError(() => of(new Map<string,string>())),
    ).subscribe(labels => this.groups.set(labels));
  }
}
