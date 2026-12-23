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

import { FleetApiService } from '../core/fleet-api.service';
import { StatePanelComponent } from '../shared/state-panel.component';
import { OperatorSnapshotStore } from './operator-snapshot.store';

@Component({
  selector: 'app-operator-dashboard-page',
  standalone: true,
  imports: [RouterLink, IonButton, IonCard, IonCardContent, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent],
  providers: [OperatorSnapshotStore],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Fleet dashboard</ion-title></ion-toolbar></ion-header>
    <ion-content class="page-content">
      @if (foundationPreview()) {
        <div class="foundation-notice"><ion-icon name="warning-outline" /> Foundation preview — no backend data is simulated.</div>
      }
      <main class="page-stack">
        <section class="dashboard-intro">
          <div><p class="eyebrow">FLEET OPERATIONS</p><h1>Overview</h1><p>Monitor and manage your fleet.</p></div>
          <ion-button fill="outline" routerLink="/operator/fleet/jeepneys/new" [disabled]="foundationPreview()">Add jeepney</ion-button>
        </section>

        <section aria-labelledby="live-heading">
          <div class="section-bar">
            <h2 id="live-heading" class="section-heading">Tracking now</h2>
            <ion-button fill="clear" [disabled]="foundationPreview() || live.status() === 'loading'" (click)="live.refresh()">
              <ion-icon name="refresh-outline" slot="start" aria-hidden="true" /> Refresh
            </ion-button>
          </div>
          @if (live.status() === 'loading') {
            <p class="supporting-text" role="status"><ion-spinner name="crescent" /> Updating your fleet…</p>
          } @else if (live.status() === 'expired') {
            <p class="supporting-text" role="status">Snapshot expired. Refresh for current tracker status.</p>
          } @else if (live.status() !== 'available') {
            <p class="supporting-text" role="status">Live metrics appear once GPS tracking is connected. Unknown does not mean offline.</p>
          }
          <ion-card class="summary-card" aria-label="Current tracking metrics">
            <ion-card-content class="summary-grid">
              <div><span>Online</span><strong class="good">{{ live.summary()?.online ?? '—' }}</strong></div>
              <div><span>Offline</span><strong>{{ live.summary()?.offline ?? '—' }}</strong></div>
              <div><span>Unknown</span><strong>{{ live.summary()?.unknown ?? '—' }}</strong></div>
              <div><span>Moving</span><strong>{{ live.summary()?.moving ?? '—' }}</strong></div>
              <div><span>Stopped</span><strong>{{ live.summary()?.stopped ?? '—' }}</strong></div>
              <div><span>Off route</span><strong class="attention">{{ live.summary()?.offRoute ?? '—' }}</strong></div>
            </ion-card-content>
          </ion-card>
          @if (live.summary(); as metrics) {
            <p class="supporting-text">Motion unknown: {{metrics.motionUnknown}} · Compliance unknown: {{metrics.complianceUnknown}}.</p>
          }
          <ion-list inset="true" aria-label="Tracking screens">
            @for (item of trackingItems; track item.link) {
              <ion-item [routerLink]="item.link" detail="true" [disabled]="foundationPreview()">
                <ion-icon [name]="item.icon" slot="start" aria-hidden="true" />
                <ion-label class="ion-text-wrap"><h3>{{ item.title }}</h3><p>{{ item.subtitle }}</p></ion-label>
              </ion-item>
            }
          </ion-list>
        </section>

        <section aria-labelledby="fleet-overview-heading">
          <h2 id="fleet-overview-heading" class="section-heading">Fleet overview</h2>
          <div class="metric-grid">
            <article><span>Jeepneys</span><strong>{{ counts()?.jeepneys ?? '—' }}</strong><small>{{ counts()?.active !== null && counts()?.active !== undefined ? counts()!.active + ' active' : 'Not loaded' }}</small></article>
            <article><span>Awaiting approval</span><strong>{{ counts()?.pending ?? '—' }}</strong><small>Reviewed by VALRYDE Admin</small></article>
            <article><span>Fleet groups</span><strong>{{ counts()?.groups ?? '—' }}</strong><small>{{ counts()?.groups !== null && counts()?.groups !== undefined ? 'Your groups' : 'Not loaded' }}</small></article>
            <article><span>Drivers</span><strong>{{ counts()?.drivers ?? '—' }}</strong><small>{{ counts()?.drivers !== null && counts()?.drivers !== undefined ? 'Associated drivers' : 'Directory unavailable' }}</small></article>
          </div>
        </section>

        @if (!counts()) {
          <app-state-panel panelId="operator-empty-fleet" icon="bus-outline" title="Fleet summary unavailable"
            [message]="foundationPreview() ? 'Preview only: no backend data is loaded.' : 'Your fleet counts could not be loaded. Open Fleet to try again.'" />
        }

        <section aria-labelledby="management-heading">
          <h2 id="management-heading" class="section-heading">Manage operations</h2>
          <ion-list inset="true">
            @for (item of managementItems; track item.title) {
              <ion-item [routerLink]="item.link" detail="true" [disabled]="foundationPreview()">
                <ion-icon [name]="item.icon" slot="start" aria-hidden="true" />
                <ion-label class="ion-text-wrap"><h3>{{ item.title }}</h3><p>{{ item.subtitle }}</p></ion-label>
              </ion-item>
            }
          </ion-list>
        </section>
      </main>
    </ion-content>
  `,
  styles: `
    .dashboard-intro { align-items: center; display: flex; flex-wrap: wrap; gap: var(--vr-space-3); justify-content: space-between; }
    .dashboard-intro p:not(.eyebrow) { margin: .35rem 0 0; color: var(--vr-color-text-muted); font-size:.825rem; }
    .eyebrow { color: var(--vr-color-primary); font-size: 0.68rem; font-weight: 800; letter-spacing: 0.09em; margin: 0 0 var(--vr-space-1); }
    h1 { font-size: 1.65rem; font-weight: 750; margin: 0; }
    ion-button { min-height: 44px; text-transform: none; }
    .section-bar { display: flex; align-items: center; justify-content: space-between; gap: .25rem; }
    .section-bar h2 { margin: 0; }
    .section-bar ion-button { margin: 0; font-size: .825rem; }
    ion-spinner { width: 1rem; height: 1rem; vertical-align: middle; }
    .summary-card { margin: var(--vr-space-2) 0 0; background:var(--vr-color-surface); border:1px solid var(--vr-color-border); border-radius: var(--vr-radius-md); box-shadow:none; }
    .summary-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); padding:.25rem; gap:.1rem; }
    .summary-grid div { display:grid; gap:.25rem; padding:.7rem .35rem; text-align:center; }
    .summary-grid div:nth-child(-n+3) { border-bottom:1px solid var(--vr-color-border); }
    .summary-grid span, article span { color: var(--vr-color-text-muted); font-size: .78rem; }
    .summary-grid strong { color:var(--vr-color-text); font-size:1.4rem; }
    .summary-grid .good { color: var(--vr-color-success); }
    .summary-grid .attention { color: var(--vr-color-warning); }
    .metric-grid { display: grid; gap: var(--vr-space-3); grid-template-columns: repeat(2, minmax(0,1fr)); margin-top: var(--vr-space-3); }
    article { background: var(--vr-color-surface); border: 1px solid var(--vr-color-border); border-radius: var(--vr-radius-sm); display: grid; padding: var(--vr-space-3); }
    article strong { font-size: 1.75rem; line-height: 1.2; }
    article small { color: var(--vr-color-text-muted); font-size:.72rem; }
    ion-list { border: 1px solid var(--vr-color-border); border-radius:var(--vr-radius-md); margin: var(--vr-space-3) 0 0; overflow:hidden; }
    ion-item { --min-height:64px; }
    @media (min-width: 600px) { .metric-grid { grid-template-columns: repeat(4, minmax(0,1fr)); } }
  `,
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
