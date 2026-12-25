import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonIcon } from '@ionic/angular/ion-icon';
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
import { busOutline, mapOutline, refreshOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { DatePipe } from '@angular/common';

import { apiErrorCode, apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { DriverAssignment, EffectiveRouteDirection, Jeepney, TransitRoute } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";
import { isValidRouteGeometry, type RouteCoordinate } from "../route-geometry";
import { DriverLiveContext } from "../driver-live-context";
import { DriverAudioAlert } from "../driver-audio-alert";
import { StaticRouteMapComponent, type MapVehicle } from "../static-route-map/static-route-map.component";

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
  imports: [DatePipe, IonButton, IonButtons, IonIcon, IonSelect, IonSelectOption, IonItem, IonLabel, IonList, IonToggle,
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
  templateUrl: './driver-route-map.page.html',
  styleUrl: "./driver-route-map.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverRouteMapPage implements OnInit, OnDestroy {
  private readonly api = inject(FleetApiService);
  protected readonly live = inject(DriverLiveContext);
  protected readonly audio = new DriverAudioAlert();
  protected readonly compliance = computed(() => {
    const point = this.live.ownPoint(), direction = this.routeView()?.effective.direction;
    const revisionTime = direction ? Date.parse(direction.updatedAt) : NaN;
    if (!point || !direction || point.directionId !== direction.id || !Number.isFinite(revisionTime) ||
      Date.parse(point.position.fixTime) < revisionTime) return 'Route compliance unknown';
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
  private pageActive = true;
  private refreshEpoch: number | null = null;
  private readonly onVisibility = () => {
    if (!this.pageActive) return;
    if (document.hidden) {
      // Old route geometry and its compliance must not survive the foreground boundary.
      ++this.loadEpoch;
      this.refreshEpoch = null;
      this.routeView.set(null);
      if (this.selectedVehicle()) this.state.set('loading');
    } else void this.revalidateRoute();
  };
  private readonly onOnline = () => {
    if (this.pageActive && !document.hidden) void this.revalidateRoute();
  };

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
    addIcons({ busOutline, mapOutline, refreshOutline });
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('online', this.onOnline);
    effect(() => this.audio.observe(this.compliance() === 'Off route'));
  }

  ngOnInit(): void {
    void this.loadVehicles();
  }

  ngOnDestroy(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('online', this.onOnline);
    this.ionViewWillLeave(); this.audio.destroy();
  }

  ionViewWillLeave(): void {
    this.pageActive = false;
    this.refreshEpoch = null;
    this.live.stop(); this.audio.setEnabled(false);
    ++this.loadEpoch;
    this.vehicles.set([]); this.selectedVehicle.set(null); this.routeView.set(null);
  }

  ionViewWillEnter(): void {
    const returning = !this.pageActive;
    this.pageActive = true;
    if (returning && this.hasLoadedOnce) void this.loadVehicles();
  }

  protected async loadVehicles(knownAssignment?: DriverAssignment | null): Promise<void> {
    this.refreshEpoch = null;
    const epoch = ++this.loadEpoch;
    this.vehiclesLoading.set(true);
    this.vehiclesError.set(null);
    try {
      this.live.stop();
      this.vehicles.set([]);
      this.selectedVehicle.set(null);
      this.routeView.set(null);
      const assignment = knownAssignment === undefined ? await firstValueFrom(this.api.currentAssignment()) : knownAssignment;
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
      // Plan activation between effective-route and route-detail reads must not mix revisions.
      // Only a real race triggers the second paired read.
      for (let attempt = 0; attempt < 2; attempt++) {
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
        if (effective.direction.updatedAt !== publishedDirection.updatedAt) continue;
        this.routeView.set({ effective: { ...effective, direction: publishedDirection }, route, coordinates: publishedDirection.geometry.coordinates });
        this.state.set('ready');
        return;
      }
      this.routeError.set('The operating route changed while loading. Refresh the route to check its current geometry.');
      this.state.set('error');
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

  /** One targeted re-check of the selected route on foreground, reconnect or explicit refresh. */
  protected async revalidateRoute(): Promise<void> {
    if (!this.pageActive || document.hidden || this.refreshEpoch !== null) return;
    const vehicle = this.selectedVehicle();
    if (!vehicle) {
      await this.loadVehicles();
      return;
    }
    const epoch = ++this.loadEpoch;
    this.refreshEpoch = epoch;
    this.routeView.set(null);
    this.routeError.set(null);
    this.state.set('loading');
    try {
      // Never infer a valid Driver assignment from a previously loaded registry record.
      const assignment = await firstValueFrom(this.api.currentAssignment());
      if (epoch !== this.loadEpoch) return;
      if (assignment?.jeepneyId !== vehicle.id) {
        await this.loadVehicles(assignment);
      } else {
        // Revalidate the authorized vehicle status as well; currentAssignment alone has no status.
        const updated = (await firstValueFrom(this.api.listJeepneys())).find(({ id }) => id === vehicle.id);
        if (epoch !== this.loadEpoch) return;
        if (!updated) {
          this.live.stop(); this.vehicles.set([]); this.selectedVehicle.set(null);
          this.vehiclesError.set('Your assigned vehicle is no longer available. Refresh your assignment or contact your operator.');
          return;
        }
        this.vehicles.set([updated]);
        if (updated.status !== 'ACTIVE') this.live.stop();
        else if (vehicle.status !== 'ACTIVE') this.live.start(assignment, updated, true);
        // Visibility already reconnects the live context. Do not reload group metadata or GPS scope for the same active vehicle.
        await this.selectVehicle(updated);
      }
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      this.routeError.set(apiErrorMessage(error, 'The official route or assignment could not be checked.'));
      this.state.set('error');
      // Authorization loss clears the prior selection and live scope. Transient failures keep
      // the existing scoped tracker feed but do not display geometry or route compliance.
      if (['FORBIDDEN', 'NOT_FOUND', 'AUTH_REQUIRED', 'SESSION_REVOKED'].includes(apiErrorCode(error) ?? '')) {
        this.live.stop(); this.vehicles.set([]); this.selectedVehicle.set(null);
        this.vehiclesError.set('Your assigned vehicle is no longer available. Refresh your assignment or contact your operator.');
      }
    } finally {
      if (this.refreshEpoch === epoch) this.refreshEpoch = null;
    }
  }

  protected reloadRoute(): void {
    void this.loadVehicles();
  }
}
