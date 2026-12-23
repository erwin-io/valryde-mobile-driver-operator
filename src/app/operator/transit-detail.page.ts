import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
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

import { apiErrorCode, apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { RouteAssignmentTarget, RouteDirection, TransitRoute } from '../core/fleet.models';
import { StatePanelComponent } from '../shared/state-panel.component';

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
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
    StatePanelComponent,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/operator/transits" /></ion-buttons>
        <ion-title>{{ route()?.routeCode ?? 'Route' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        @if (loading()) {
          <p role="status"><ion-spinner name="crescent" /> Loading route…</p>
        } @else if (error()) {
          <app-state-panel panelId="transit-error" icon="map-outline" title="Route unavailable" [message]="error()!" />
        } @else if (route(); as r) {
          <h1>{{ r.publicName }}</h1>
          @if (r.description) { <p class="supporting-text">{{ r.description }}</p> }
          @if (notice()) {
            <ion-note [color]="noticeIsError() ? 'danger' : 'success'" role="status">{{ notice() }}</ion-note>
          }
          <h2 class="section-heading">Directions</h2>
          <ion-list inset="true">
            @for (d of r.directions; track d.id) {
              <ion-item>
                <ion-label class="ion-text-wrap">
                  <h2>{{ d.originName }} → {{ d.destinationName }}</h2>
                  <p>{{ d.directionLabel }} · corridor {{ d.corridorM }} m</p>
                </ion-label>
                <ion-button slot="end" fill="outline" size="small" [disabled]="assigning() || options().length === 0" (click)="choose(d)">Assign</ion-button>
              </ion-item>
            }
          </ion-list>
          @if (options().length === 0) {
            <p class="supporting-text">No approved, active jeepney or active group is available.</p>
          }
          <p class="supporting-text">Only approved, active jeepneys or active fleet groups can receive an assignment.</p>
        }
        <ion-alert
          [isOpen]="picking() !== null"
          header="Assign to"
          [subHeader]="picking() ? picking()!.originName + ' → ' + picking()!.destinationName : ''"
          message="This replaces the target's current route assignment."
          [inputs]="alertInputs()"
          [buttons]="alertButtons"
          (didDismiss)="picking.set(null)"
        />
      </main>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitDetailPage {
  private readonly api = inject(FleetApiService);
  private readonly routeId = inject(ActivatedRoute).snapshot.paramMap.get('routeId') ?? '';
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly route = signal<TransitRoute | null>(null);
  protected readonly options = signal<TargetOption[]>([]);
  protected readonly picking = signal<RouteDirection | null>(null);
  protected readonly alertInputs = signal<{ type: 'radio'; label: string; value: string; checked: boolean }[]>([]);
  protected readonly assigning = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly alertButtons = [
    { text: 'Cancel', role: 'cancel' },
    { text: 'Assign', handler: (value: string | undefined) => void this.assign(value) },
  ];

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [route, jeepneys, groups] = await Promise.all([
        firstValueFrom(this.api.getRoute(this.routeId)),
        firstValueFrom(this.api.listJeepneys()),
        firstValueFrom(this.api.listGroups()),
      ]);
      this.route.set(route);
      // Targets come only from the Operator-scoped lists; the server re-checks ownership (403 otherwise).
      this.options.set([
        ...jeepneys.filter(j => j.status === 'APPROVED' || j.status === 'ACTIVE').map((j) => ({ label: `Jeepney ${j.plateNo}`, value: `j:${j.id}`, target: { jeepneyId: j.id } })),
        ...groups.filter(g => g.status === 'ACTIVE').map((g) => ({ label: `Group ${g.name}`, value: `g:${g.id}`, target: { groupId: g.id } })),
      ]);
    } catch (error: unknown) {
      this.error.set(apiErrorMessage(error, 'This route could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected choose(direction: RouteDirection): void {
    if (direction.status !== 'ACTIVE' || this.assigning()) return;
    this.notice.set(null);
    this.alertInputs.set(this.options().map((o) => ({ type: 'radio', label: o.label, value: o.value, checked: false })));
    this.picking.set(direction);
  }

  protected async assign(value: string | undefined): Promise<void> {
    const direction = this.picking();
    const option = this.options().find((o) => o.value === value);
    if (!direction || !option || this.assigning()) return;
    this.assigning.set(true);
    try {
      await firstValueFrom(this.api.assignRoute(direction.id, option.target));
      this.noticeIsError.set(false);
      this.notice.set(`${option.label} now uses ${direction.originName} → ${direction.destinationName}.`);
    } catch (error: unknown) {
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
}
