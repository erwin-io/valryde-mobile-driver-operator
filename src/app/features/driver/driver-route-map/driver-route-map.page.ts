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

import { apiErrorCode, apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { EffectiveRouteDirection, Jeepney, TransitRoute } from "../../../core/fleet.models";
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
  templateUrl: './driver-route-map.page.html',
  styleUrl: "./driver-route-map.page.scss",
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
