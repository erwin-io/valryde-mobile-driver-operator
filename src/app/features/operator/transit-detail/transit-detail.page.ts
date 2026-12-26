import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { informationCircleOutline, warningOutline } from 'ionicons/icons';
import { badgeColor, badgeForeground, routeTitle } from '../route-presentation';
import { ChangeDetectionStrategy, Component, type OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorCode, apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { RouteAssignmentTarget, RouteChangeRequest, TransitRoute } from "../../../core/fleet.models";
import { RouteChangeTaskComponent, type RouteChangeContext } from "../route-change-task/route-change-task.component";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";

interface TargetOption {
  label: string;
  value: string;
  target: RouteAssignmentTarget;
}

@Component({
  selector: 'app-transit-detail-page',
  standalone: true,
  imports: [
    IonAlert,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
    RouteChangeTaskComponent,
    StatePanelComponent,
  ],
  templateUrl: './transit-detail.page.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitDetailPage implements OnDestroy {
  protected readonly badgeColor = badgeColor;
  protected readonly badgeForeground = badgeForeground;
  protected readonly routeTitle = routeTitle;
  private readonly api = inject(FleetApiService);
  private visible = true;
  private entered = false;
  private viewEpoch = 0;
  private loadEpoch = 0;
  private readonly routeId = inject(ActivatedRoute).snapshot.paramMap.get('routeId') ?? '';
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly route = signal<TransitRoute | null>(null);
  protected readonly options = signal<TargetOption[]>([]);
  protected readonly picking = signal<TransitRoute | null>(null);
  protected readonly routeChangeContext = signal<RouteChangeContext | null>(null);
  protected readonly alertInputs = signal<{ type: 'radio'; label: string; value: string; checked: boolean }[]>([]);
  protected readonly assigning = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly alertButtons = [
    { text: 'Cancel', role: 'cancel' },
    { text: 'Assign', handler: (value: string | undefined) => void this.assign(value) },
  ];

  constructor() {
    addIcons({ informationCircleOutline, warningOutline });
    void this.load();
  }

  ionViewWillEnter(): void {
    this.visible = true;
    if (this.entered) void this.load();
    this.entered = true;
  }

  ionViewWillLeave(): void {
    this.visible = false;
    ++this.viewEpoch;
    ++this.loadEpoch;
    this.picking.set(null);
    this.routeChangeContext.set(null);
    this.alertInputs.set([]);
    this.notice.set(null);
  }

  ngOnDestroy(): void { this.ionViewWillLeave(); }

  private async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [route, jeepneys, groups] = await Promise.all([
        firstValueFrom(this.api.getRoute(this.routeId)),
        firstValueFrom(this.api.listJeepneys()),
        firstValueFrom(this.api.listGroups()),
      ]);
      if (epoch !== this.loadEpoch) return;
      this.route.set(route);
      // Targets come only from the Operator-scoped lists; the server re-checks ownership (403 otherwise).
      this.options.set([
        ...jeepneys.filter(j => j.status === 'APPROVED' || j.status === 'ACTIVE').map((j) => ({ label: `Jeepney ${j.plateNo}`, value: `j:${j.id}`, target: { jeepneyId: j.id } })),
        ...groups.filter(g => g.status === 'ACTIVE').map((g) => ({ label: `Group ${g.name}`, value: `g:${g.id}`, target: { groupId: g.id } })),
      ]);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'This route could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }

  protected choose(): void {
    const route = this.route();
    if (!this.visible || this.loading() || !route || route.status !== 'ACTIVE' || this.options().length === 0 || this.assigning()) return;
    this.notice.set(null);
    this.alertInputs.set(this.options().map((o) => ({ type: 'radio', label: o.label, value: o.value, checked: false })));
    this.picking.set(route);
  }

  protected async assign(value: string | undefined): Promise<void> {
    const route = this.picking();
    const option = this.options().find((o) => o.value === value);
    if (!this.visible || !route || !option || this.assigning()) return;
    const epoch = this.viewEpoch;
    this.assigning.set(true);
    try {
      await firstValueFrom(this.api.assignRoute(route.id, option.target));
      if (epoch !== this.viewEpoch) return;
      this.noticeIsError.set(false);
      this.notice.set(`${option.label} now uses ${route.routeCode}.`);
    } catch (error: unknown) {
      if (epoch !== this.viewEpoch) return;
      if (apiErrorCode(error) === 'ROUTE_CHANGE_REQUEST_REQUIRED') {
        this.routeChangeContext.set({ target: option.target, targetLabel: option.label, proposedRoute: route });
        return;
      }
      this.noticeIsError.set(true);
      this.notice.set(
        apiErrorCode(error) === 'ROUTE_ASSIGNMENT_CONFLICT'
          ? 'This would give a jeepney more than one group route. Assign a route to the jeepney directly instead.'
          : apiErrorMessage(error, 'The route could not be assigned.'),
      );
    } finally {
      this.assigning.set(false);
    }
  }
  protected routeChangeSubmitted(request: RouteChangeRequest): void {
    if (!this.visible) return;
    this.routeChangeContext.set(null);
    this.noticeIsError.set(false);
    this.notice.set(`Requested ${request.currentRouteCode} → ${request.routeCode} for Admin review. Current route remains active.`);
  }

}
