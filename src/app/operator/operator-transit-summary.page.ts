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

import { FleetApiService } from '../core/fleet-api.service';
import { OperatorSnapshotStore } from './operator-snapshot.store';
import { summarizeVehicles, type OperatorVehicle } from './operator-tracking.service';
import { StatePanelComponent } from '../shared/state-panel.component';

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
  template: `
    <ion-header><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/operator/dashboard" /></ion-buttons>
      <ion-title>Transit summaries</ion-title>
    </ion-toolbar></ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        <section><div class="section-bar"><h1>Fleet activity</h1>
          <ion-button fill="outline" [disabled]="live.status() === 'loading'" (click)="refresh()">Refresh</ion-button>
        </div><p class="supporting-text">Your assigned routes and groups, with current tracker and compliance counts.</p>
        @if (live.view(); as view) { <p class="supporting-text">Snapshot: {{view.snapshotAt | date:'MMM d, h:mm:ss a' }}</p> }</section>
        <ion-segment aria-label="Summary grouping" [value]="kind()" (ionChange)="changeKind($event.detail.value)">
          <ion-segment-button value="direction"><ion-label>By route direction</ion-label></ion-segment-button>
          <ion-segment-button value="group"><ion-label>By fleet group</ion-label></ion-segment-button>
        </ion-segment>
        @if (kind() === 'group') { <p class="supporting-text note">One vehicle may belong to multiple groups. Group counts are not additive.</p> }
        @if (live.status() === 'loading') {
          <p role="status"><ion-spinner name="crescent" /> Loading your fleet summary…</p>
        } @else if (live.status() === 'unavailable' || live.status() === 'forbidden') {
          <app-state-panel panelId="summary-unavailable" icon="cloud-offline-outline" title="Summary unavailable" message="The current operator snapshot is unavailable; no tracking counts are inferred." actionLabel="Try again" (action)="refresh()" />
        } @else if (live.view()) {
          @if (live.status() === 'expired') { <p class="attention" role="status">Snapshot expired. Operational statuses are unknown until you refresh.</p> }
          @if (buckets() === null) {
            <app-state-panel panelId="summary-assignment-unavailable" icon="map-outline" title="Breakdown unavailable" message="The server did not return verified current assignment or group membership." />
          } @else if (!buckets()?.length) {
            <app-state-panel panelId="summary-empty" icon="bus-outline" title="No fleet vehicles" message="No vehicles are available in this owner scope." />
          } @else {
            @for (bucket of buckets(); track bucket.key) {
              <ion-card class="bucket">
                <ion-card-content>
                  <h2>{{bucket.name}}</h2>
                  <p class="total"><strong>{{bucket.metrics.total}}</strong> {{bucket.metrics.total === 1 ? 'vehicle' : 'vehicles'}}</p>
                  <dl>
                    <div><dt>Online</dt><dd>{{bucket.metrics.online}}</dd></div>
                    <div><dt>Offline</dt><dd>{{bucket.metrics.offline}}</dd></div>
                    <div><dt>Tracker unknown</dt><dd>{{bucket.metrics.unknown}}</dd></div>
                    <div><dt>Moving</dt><dd>{{bucket.metrics.moving}}</dd></div>
                    <div><dt>Stopped</dt><dd>{{bucket.metrics.stopped}}</dd></div>
                    <div><dt>Motion unknown</dt><dd>{{bucket.metrics.motionUnknown}}</dd></div>
                    <div><dt>On route</dt><dd>{{bucket.metrics.onRoute}}</dd></div>
                    <div><dt>Off route</dt><dd class="attention">{{bucket.metrics.offRoute}}</dd></div>
                    <div><dt>Route unknown</dt><dd>{{bucket.metrics.complianceUnknown}}</dd></div>
                  </dl>
                </ion-card-content>
              </ion-card>
            }
          }
        }
      </main>
    </ion-content>
  `,
  styles: `
    h1{font-size:1.35rem;font-weight:750;margin:0}
    .section-bar{display:flex;justify-content:space-between;align-items:center;gap:.5rem}
    ion-button{min-height:44px;text-transform:none}
    ion-spinner{width:1rem;height:1rem;vertical-align:middle}
    ion-segment-button{font-size:.72rem;text-transform:none;min-width:0;letter-spacing:0}
    .note,.attention{margin:0}
    .attention{color:var(--vr-color-warning);font-size:.8rem}
    .bucket{margin:0;background:var(--vr-color-surface);border:1px solid var(--vr-color-border);border-radius:var(--vr-radius-md);box-shadow:none}
    ion-card-content{padding:.85rem}
    h2{font-size:1rem;font-weight:700;color:var(--vr-color-text);margin:0}
    .total{font-size:.85rem;color:var(--vr-color-text-muted);margin:.4rem 0 .75rem}
    .total strong{font-size:1.4rem;color:var(--vr-color-primary)}
    dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.35rem;margin:0}
    dl div{display:grid;gap:.25rem;text-align:center;background:var(--vr-color-surface-subtle);padding:.5rem .1rem;border-radius:var(--vr-radius-sm)}
    dt{font-size:.66rem;color:var(--vr-color-text-muted);line-height:1.3}
    dd{margin:0;font-weight:700;color:var(--vr-color-text);font-size:1.1rem}
  `,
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
