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

import { OperatorSnapshotStore } from './operator-snapshot.store';
import type { ComplianceStatus } from './operator-tracking.service';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';

@Component({
  selector: 'app-operator-compliance-page',
  standalone: true,
  imports: [RouterLink, DatePipe, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList,
    IonSegment, IonSegmentButton, IonSpinner, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  providers: [OperatorSnapshotStore],
  template: `
    <ion-header><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/operator/dashboard" /></ion-buttons>
      <ion-title>Route compliance</ion-title>
    </ion-toolbar></ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        <section>
          <div class="section-bar"><h1>Current status</h1>
            <ion-button fill="outline" [disabled]="live.status() === 'loading'" (click)="live.refresh()">Refresh</ion-button>
          </div>
          <p class="supporting-text">Only current status for your permitted fleet. This is not event history.</p>
          @if (live.view(); as view) {
            <p class="supporting-text">Snapshot: {{view.snapshotAt | date:'MMM d, h:mm:ss a' }}</p>
          }
        </section>
        @if (live.status() === 'loading') {
          <p role="status"><ion-spinner name="crescent" /> Checking your fleet…</p>
        } @else if (live.status() === 'forbidden' || live.status() === 'unavailable') {
          <app-state-panel panelId="compliance-unavailable" icon="cloud-offline-outline" title="Compliance unavailable" message="The current operator snapshot could not be loaded. This does not mean your fleet is on route." actionLabel="Try again" (action)="live.refresh()" />
        } @else if (live.view()) {
          @if (live.status() === 'expired') {
            <p class="attention" role="status">Snapshot expired. Refresh to review current deviations.</p>
          }
          <div class="status-grid" aria-label="Route compliance counters">
            <article><strong>{{live.summary()?.offRoute ?? '—'}}</strong><span>Off route</span></article>
            <article><strong>{{live.summary()?.onRoute ?? '—'}}</strong><span>On route</span></article>
            <article><strong>{{live.summary()?.complianceUnknown ?? '—'}}</strong><span>Unknown</span></article>
          </div>
          <ion-segment aria-label="Filter compliance" [value]="filter()" (ionChange)="changeFilter($event.detail.value)">
            <ion-segment-button value="OFF_ROUTE"><ion-label>Off route</ion-label></ion-segment-button>
            <ion-segment-button value="ON_ROUTE"><ion-label>On route</ion-label></ion-segment-button>
            <ion-segment-button value="UNKNOWN"><ion-label>Unknown</ion-label></ion-segment-button>
          </ion-segment>
          @if (filtered().length) {
            <ion-list inset="true">
              @for (vehicle of filtered(); track vehicle.jeepneyId) {
                <ion-item [routerLink]="['/operator/fleet/jeepneys', vehicle.jeepneyId]" detail="true">
                  <ion-label class="ion-text-wrap">
                    <h2>{{vehicle.plateNo ?? 'Jeepney'}}</h2>
                    <p>{{vehicle.routeCompliance === 'UNKNOWN' ? 'No current compliance observation' : (vehicle.position?.fixTime | date:'MMM d, h:mm:ss a')}}</p>
                  </ion-label>
                  <app-status-pill slot="end" [tone]="vehicle.routeCompliance === 'OFF_ROUTE' ? 'warning' : vehicle.routeCompliance === 'ON_ROUTE' ? 'success' : 'unknown'">
                    {{vehicle.routeCompliance === 'OFF_ROUTE' ? 'Off route' : vehicle.routeCompliance === 'ON_ROUTE' ? 'On route' : 'Unknown'}}
                  </app-status-pill>
                </ion-item>
              }
            </ion-list>
          } @else {
            <app-state-panel panelId="compliance-empty" icon="map-outline" [title]="filter() === 'OFF_ROUTE' ? 'No current deviations reported' : 'No vehicles in this status'"
              [message]="filter() === 'OFF_ROUTE' && (live.summary()?.complianceUnknown ?? 0) > 0
                ? 'Some vehicles have unknown compliance. An empty deviation list does not certify their route status.'
                : 'No matching vehicles in the selected snapshot.'" />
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
    .status-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
    article{display:grid;gap:.25rem;background:var(--vr-color-surface);border:1px solid var(--vr-color-border);border-radius:var(--vr-radius-sm);padding:.8rem .35rem;text-align:center}
    article strong{font-size:1.5rem}
    article span{font-size:.75rem;color:var(--vr-color-text-muted)}
    article:first-child strong,.attention{color:var(--vr-color-warning)}
    ion-segment-button{min-width:0;font-size:.72rem;text-transform:none;letter-spacing:0}
    ion-list{margin:0;border:1px solid var(--vr-color-border);border-radius:var(--vr-radius-md);overflow:hidden}
    ion-item{--min-height:64px}
    .attention{margin:0;font-size:.825rem}
  `,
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
