import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, mapOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { DatePipe } from '@angular/common';

import { apiErrorCode, apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { EffectiveRouteDirection, Jeepney, TransitRoute } from '../core/fleet.models';
import { statusLabel, statusTone } from '../shared/fleet-status';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';
import { isValidRouteGeometry, type RouteCoordinate } from './route-geometry';
import { DriverLiveContext } from './driver-live-context';
import { DriverAudioAlert } from './driver-audio-alert';
import { StaticRouteMapComponent, type MapVehicle } from './static-route-map.component';

interface DriverRouteView {
  effective: EffectiveRouteDirection;
  route: TransitRoute;
  coordinates: readonly RouteCoordinate[];
}

type RouteState = 'choose' | 'loading' | 'ready' | 'none' | 'inactive' | 'conflict' | 'invalid' | 'error';

@Component({
  selector: 'app-driver-route-map-page',
  standalone: true,
  providers: [DriverLiveContext],
  imports: [DatePipe, IonSelect, IonSelectOption, IonItem, IonLabel, IonList, IonToggle,
    IonContent,
    IonHeader,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
    StatePanelComponent,
    StaticRouteMapComponent,
    StatusPillComponent,
  ],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Official Route</ion-title></ion-toolbar></ion-header>
    <ion-content class="page-content">
      <main class="page-stack">

        @if (vehiclesLoading()) {
          <p role="status"><ion-spinner name="crescent" /> Loading authorized vehicles…</p>
        } @else if (vehiclesError()) {
          <app-state-panel panelId="driver-route-vehicles-error" icon="bus-outline" title="Vehicles unavailable" [message]="vehiclesError()!" actionLabel="Try again" (action)="loadVehicles()" />
        } @else if (vehicles().length === 0 || live.own()?.status === 'scope-lost') {
          <app-state-panel panelId="driver-route-no-vehicles" icon="bus-outline" title="No assigned vehicle" message="Your account does not currently have an assigned jeepney. Ask your operator to verify your association and assignment." />
        } @else if (selectedVehicle(); as vehicle) {
          <section class="vehicle-summary" aria-labelledby="selected-vehicle-heading">
            <div>
              <p class="eyebrow">ASSIGNED VEHICLE</p>
              <h2 id="selected-vehicle-heading">{{ vehicle.plateNo }}</h2>

            </div>
            <app-status-pill [tone]="tone(vehicle.status)">{{ label(vehicle.status) }}</app-status-pill>
          </section>

          <section class="tracking-status" aria-live="polite">
            <strong>{{ ownStatus() }}</strong>
            @if (live.ownPoint(); as point) {
              <p>GPS tracker • {{ point.position.fixTime | date:'shortTime' }} • {{ compliance() }}</p>
            } @else { <p>Waiting for a fresh tracker fix. No phone location is used.</p> }
            <ion-toggle [checked]="audio.enabled()" (ionChange)="audio.setEnabled($event.detail.checked)">Route warning sound</ion-toggle>
          </section>
          @switch (state()) {
            @case ('loading') { <p role="status"><ion-spinner name="crescent" /> Loading official route…</p> }
            @case ('none') { <app-state-panel panelId="driver-route-none" icon="map-outline" title="No route assigned" message="This authorized vehicle has no effective route. Ask your operator to assign an approved direction." /> }
            @case ('inactive') { <app-state-panel panelId="driver-route-inactive" icon="bus-outline" title="Vehicle is not active" message="Route guidance is unavailable until the vehicle has an ACTIVE server status." /> }
            @case ('conflict') { <app-state-panel panelId="driver-route-conflict" icon="map-outline" title="Route needs operator attention" message="This vehicle belongs to more than one group with different routes. Your operator must resolve the route conflict." /> }
            @case ('invalid') { <app-state-panel panelId="driver-route-invalid" icon="map-outline" title="Official route unavailable" message="The route or its published geometry is inactive or invalid. No map has been drawn." /> }
            @case ('error') { <app-state-panel panelId="driver-route-error" icon="map-outline" title="Route unavailable" [message]="routeError()!" actionLabel="Try again" (action)="reloadRoute()" /> }
            @case ('ready') {
              @if (routeView(); as view) {
                <section aria-labelledby="map-heading">
                  <h2 id="map-heading" class="section-heading">Live route map</h2>
                  <app-static-route-map
                    [coordinates]="view.coordinates"
                    [routeColor]="view.route.routeColorHex"
                    [originName]="view.effective.direction.originName"
                    [destinationName]="view.effective.direction.destinationName"
                    [vehicles]="mapVehicles()"
                  />
                  <p class="supporting-text">Your assigned GPS tracker is outlined in dark. Positions are measured; stale points are removed. Follow jeepney uses tracker heading, not phone GPS.</p>
                </section>
                <section class="route-card" aria-labelledby="route-heading">
                  <div class="route-title">
                    <span class="route-line" [style.background]="view.route.routeColorHex" aria-hidden="true"></span>
                    <div><p>{{ view.route.routeCode }}</p><h2 id="route-heading">{{ view.route.publicName }}</h2></div>
                  </div>
                  <dl>
                    <div><dt>Direction</dt><dd>{{ view.effective.direction.directionLabel }}</dd></div>
                    <div><dt>Origin</dt><dd>{{ view.effective.direction.originName }}</dd></div>
                    <div><dt>Destination</dt><dd>{{ view.effective.direction.destinationName }}</dd></div>
                    <div><dt>Assignment source</dt><dd>{{ view.effective.source === 'DIRECT' ? 'Direct vehicle route' : 'Fleet group route' }}</dd></div>
                  </dl>
                  @if (view.effective.source === 'GROUP') { <ion-note>Inherited from an authorized fleet group.</ion-note> }
                </section>
                @if (live.groups().length) {
                  <ion-item><ion-select label="Fleet group" [value]="live.groupId()" (ionChange)="live.chooseGroup($event.detail.value)">
                    @for (group of live.groups(); track group.id) { <ion-select-option [value]="group.id">{{ group.name }}</ion-select-option> }
                  </ion-select></ion-item>
                  <p class="supporting-text">{{ live.groupPoints().length }} fresh authorized group vehicles</p>
                  <ion-list>
                    @for (point of live.groupPoints(); track point.jeepneyId) {
                      <ion-item><span class="swatch" slot="start" [style.background]="point.colorHex"></span><ion-label>{{ point.plateNo }} @if (point.own) { (Your jeepney) }<p>{{ point.driverName || 'Driver not available' }} • {{ point.routeCompliance.replace('_',' ') }}</p></ion-label></ion-item>
                    }
                  </ion-list>
                }
                @if (live.groupError()) { <p role="status">Group tracking unavailable or access changed.</p> }
              }
            }
          }
        }
      </main>
    </ion-content>
  `,
  styles: `
    h1 { font-size: 1.5rem; margin: 0; }
    .eyebrow { color: var(--vr-color-text-muted); font-size: 0.75rem; font-weight: 800; letter-spacing: 0.1em; margin: 0 0 var(--vr-space-1); }
    ion-list { border: 1px solid var(--vr-color-border); margin: var(--vr-space-3) 0 0; }
    .swatch { border: 1px solid var(--vr-color-border); border-radius: 50%; height: 1.5rem; width: 1.5rem; }
    .tracking-status { background: var(--vr-color-surface); border-radius: var(--vr-radius-md); padding: 0.75rem; border: 1px solid var(--vr-color-border); } .tracking-status p { margin: 0.3rem 0; font-size: 0.875rem; }
    .vehicle-summary, .route-card { background: var(--vr-color-surface); border: 1px solid var(--vr-color-border); border-radius: var(--vr-radius-md); padding: var(--vr-space-4); }
    .vehicle-summary { align-items: center; display: flex; justify-content: space-between; padding: 0.65rem; }
    .vehicle-summary h2, .vehicle-summary p:last-child { margin: 0; }
    .vehicle-summary p:last-child { color: var(--vr-color-text-muted); font-size: 0.8125rem; }
    .route-title { align-items: center; display: flex; gap: var(--vr-space-3); }
    .route-title p, .route-title h2 { margin: 0; }
    .route-line { border-radius: 999px; height: 3rem; width: 0.5rem; }
    dl { display: grid; gap: var(--vr-space-3); margin: var(--vr-space-4) 0; }
    dl div { border-top: 1px solid var(--vr-color-border); padding-top: var(--vr-space-2); }
    dt { color: var(--vr-color-text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase; }
    dd { margin: var(--vr-space-1) 0 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverRouteMapPage implements OnInit, OnDestroy {
  private readonly api = inject(FleetApiService);
  protected readonly live = inject(DriverLiveContext);
  protected readonly audio = new DriverAudioAlert();
  protected readonly compliance = computed(() => {
    const point = this.live.ownPoint();
    if (!point || point.directionId !== this.routeView()?.effective.direction.id) return 'Route compliance unknown';
    return point.routeCompliance === 'ON_ROUTE' ? 'On route' : point.routeCompliance === 'OFF_ROUTE' ? 'Off route' : 'Route compliance unknown';
  });
  protected readonly ownStatus = computed(() => this.live.ownPoint() ? 'Tracker location available' : 'Tracker status unknown');
  protected readonly mapVehicles = computed<readonly MapVehicle[]>(() => {
    const own = this.live.ownPoint(), vehicle = this.selectedVehicle();
    const points = this.live.groupPoints().filter(p => !p.own).map(p => ({ id:p.jeepneyId, plate:p.plateNo, color:p.colorHex, own:false, ...p.position }));
    return own && vehicle ? [{ id:vehicle.id,plate:vehicle.plateNo,color:vehicle.colorHex,own:true,...own.position }, ...points] : points;
  });
  private loadEpoch = 0;
  private hasLoadedOnce = false;

  protected readonly vehicles = signal<Jeepney[]>([]);
  protected readonly vehiclesLoading = signal(true);
  protected readonly vehiclesError = signal<string | null>(null);
  protected readonly selectedVehicle = signal<Jeepney | null>(null);
  protected readonly state = signal<RouteState>('choose');
  protected readonly routeView = signal<DriverRouteView | null>(null);
  protected readonly routeError = signal<string | null>(null);
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  constructor() {
    addIcons({ busOutline, mapOutline });
    effect(() => this.audio.observe(this.compliance() === 'Off route'));
  }

  ngOnInit(): void {
    void this.loadVehicles();
  }

  ngOnDestroy(): void { this.ionViewWillLeave(); this.audio.destroy(); }

  ionViewWillLeave(): void {
    this.live.stop(); this.audio.setEnabled(false);
    ++this.loadEpoch;
    this.vehicles.set([]); this.selectedVehicle.set(null); this.routeView.set(null);
  }

  ionViewWillEnter(): void {
    if (this.hasLoadedOnce) void this.loadVehicles();
  }

  protected async loadVehicles(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.vehiclesLoading.set(true);
    this.vehiclesError.set(null);
    try {
      this.live.stop();
      this.vehicles.set([]);
      this.selectedVehicle.set(null);
      this.routeView.set(null);
      const assignment = await firstValueFrom(this.api.currentAssignment());
      if (epoch !== this.loadEpoch) return;
      if (!assignment) { this.state.set('choose'); return; }
      const visible = await firstValueFrom(this.api.listJeepneys());
      if (epoch !== this.loadEpoch) return;
      const vehicle = visible.find(({ id }) => id === assignment.jeepneyId);
      if (!vehicle) throw new Error('Assigned jeepney is no longer visible. Refresh your assignment.');
      const vehicles = [vehicle];
      if (epoch !== this.loadEpoch) return;
      this.vehicles.set(vehicles);
      this.vehiclesLoading.set(false);
      this.live.start(assignment, vehicle, true);
      await this.selectVehicle(vehicle);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.vehiclesError.set(apiErrorMessage(error, 'Your authorized vehicles could not be loaded.'));
    } finally {
      this.hasLoadedOnce = true;
      if (epoch === this.loadEpoch) this.vehiclesLoading.set(false);
    }
  }

  protected async selectVehicle(vehicle: Jeepney): Promise<void> {
    if (!this.vehicles().some(({ id }) => id === vehicle.id)) return;
    const epoch = ++this.loadEpoch;
    this.selectedVehicle.set(vehicle);
    this.routeView.set(null);
    this.routeError.set(null);
    if (vehicle.status !== 'ACTIVE') {
      this.state.set('inactive');
      return;
    }
    this.state.set('loading');
    try {
      const effective = await firstValueFrom(this.api.effectiveRoute(vehicle.id));
      if (epoch !== this.loadEpoch) return;
      if (!effective) {
        this.state.set('none');
        return;
      }
      if (effective.direction.status !== 'ACTIVE' || !isValidRouteGeometry(effective.direction.geometry.coordinates)) {
        this.state.set('invalid');
        return;
      }
      const route = await firstValueFrom(this.api.getRoute(effective.direction.routeId));
      if (epoch !== this.loadEpoch) return;
      const publishedDirection = route.directions.find(({ id }) => id === effective.direction.id);
      if (
        route.status !== 'ACTIVE' ||
        publishedDirection?.status !== 'ACTIVE' ||
        !/^#[0-9A-Fa-f]{6}$/.test(route.routeColorHex) ||
        !isValidRouteGeometry(publishedDirection.geometry.coordinates)
      ) {
        this.state.set('invalid');
        return;
      }
      this.routeView.set({ effective: { ...effective, direction: publishedDirection }, route, coordinates: publishedDirection.geometry.coordinates });
      this.state.set('ready');
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      if (['FORBIDDEN', 'NOT_FOUND', 'AUTH_REQUIRED', 'SESSION_REVOKED'].includes(apiErrorCode(error) ?? '')) {
        this.live.stop();
        this.vehicles.set([]); this.selectedVehicle.set(null); this.routeView.set(null);
        this.vehiclesError.set('Your assigned vehicle is no longer available. Refresh your assignment or contact your operator.');
      } else if (apiErrorCode(error) === 'ROUTE_ASSIGNMENT_CONFLICT') this.state.set('conflict');
      else {
        this.routeError.set(apiErrorMessage(error, 'The official route could not be loaded.'));
        this.state.set('error');
      }
    }
  }

  protected reloadRoute(): void {
    void this.loadVehicles();
  }
}
