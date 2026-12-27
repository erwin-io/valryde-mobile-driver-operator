import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, type OnDestroy, type OnInit } from '@angular/core';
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
import type { DriverAssignment, EffectiveRoute, Jeepney } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";
import { isValidRouteGeometry, type RouteCoordinate } from "../route-geometry";
import { qualifiedCompliance, qualifiedDirection } from "../route-observation";
import { DriverLiveContext } from "../driver-live-context";
import { DriverAudioAlert } from "../driver-audio-alert";
import { StaticRouteMapComponent, type MapVehicle } from "../static-route-map/static-route-map.component";

interface DriverRouteView {
  effective: EffectiveRoute;
  paths: readonly (readonly RouteCoordinate[])[];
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
  protected readonly observedDirection = computed(() =>
    qualifiedDirection(this.routeView()?.effective, this.live.ownPoint()));
  private readonly qualifiedRouteCompliance = computed(() =>
    qualifiedCompliance(this.routeView()?.effective, this.live.ownPoint()));
  protected readonly compliance = computed(() => {
    const result = this.qualifiedRouteCompliance();
    return result === 'ON_ROUTE' ? 'On route' : result === 'OFF_ROUTE' ? 'Off route' : 'Route compliance unknown';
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
      this.audio.pause();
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
    effect(() => {
      const vehicle = this.selectedVehicle(), effective = this.routeView()?.effective, point = this.live.ownPoint();
      const status = this.qualifiedRouteCompliance(), state = this.state();
      const scope = !vehicle || vehicle.status !== 'ACTIVE' || this.live.own()?.status === 'scope-lost' ||
        (point && effective && point.routeId !== effective.routeId)
        ? null : effective ? JSON.stringify([vehicle.id, effective.routeId, effective.assignmentId, effective.activeFrom,
          effective.route.updatedAt, ...effective.directions.map(d => [d.id, d.updatedAt]).sort()])
        : state === 'loading' ? undefined : null;
      untracked(() => this.audio.observe(status, scope));
    });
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
    this.live.stop(); this.audio.setEnabled(false); this.audio.observe('UNKNOWN', null);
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
      const effective = await firstValueFrom(this.api.effectiveRoute(vehicle.id));
      if (epoch !== this.loadEpoch) return;
      if (!effective) { this.state.set('none'); return; }
      const { route, directions } = effective;
      if (route.id !== effective.routeId || route.status !== 'ACTIVE' ||
        !/^#[0-9A-Fa-f]{6}$/.test(route.routeColorHex) || !directions.length ||
        directions.some(d => d.routeId !== route.id || d.status !== 'ACTIVE' || !isValidRouteGeometry(d.geometry.coordinates))) {
        this.state.set('invalid');
        return;
      }
      this.routeView.set({ effective, paths: directions.map(d => d.geometry.coordinates) });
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
