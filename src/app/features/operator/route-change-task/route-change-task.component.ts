import { ChangeDetectionStrategy, Component, ElementRef, type OnDestroy, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonNote } from '@ionic/angular/ion-note';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { FleetApiService } from '../../../core/fleet-api.service';
import type { Pagination, RouteAssignmentTarget, RouteChangeRequest, TransitRoute } from '../../../core/fleet.models';
import { apiErrorCode, apiErrorMessage } from '../../../core/api-error';
import { dismissLateTaskPresentation, dismissTaskModal } from '../../../shared/task-overlay';
import { badgeColor, badgeForeground, routeTitle } from '../route-presentation';

export interface RouteChangeContext {
  target: RouteAssignmentTarget;
  targetLabel: string;
  currentRouteId?: string;
  currentRouteCode?: string;
  proposedRoute?: TransitRoute;
}

@Component({
  selector: 'app-route-change-task',
  standalone: true,
  imports: [FormsModule, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonModal, IonNote, IonRadio, IonRadioGroup, IonSearchbar, IonSpinner, IonTextarea, IonTitle, IonToolbar],
  templateUrl: './route-change-task.component.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RouteChangeTaskComponent implements OnDestroy {
  readonly context = input<RouteChangeContext | null>(null);
  readonly closed = output<void>();
  readonly submitted = output<RouteChangeRequest>();
  private readonly api = inject(FleetApiService);
  private readonly taskModal = viewChild<IonModal, ElementRef<HTMLIonModalElement>>('taskModal', { read: ElementRef });
  protected readonly badgeColor = badgeColor;
  protected readonly badgeForeground = badgeForeground;
  protected readonly routeTitle = routeTitle;
  protected readonly routes = signal<TransitRoute[]>([]);
  protected readonly pagination = signal<Pagination | null>(null);
  protected readonly selected = signal<TransitRoute | null>(null);
  protected readonly existing = signal<RouteChangeRequest | null>(null);
  protected readonly checking = signal(false);
  protected readonly checked = signal(false);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly reason = signal('');
  protected readonly reasonTooLong = computed(() => Array.from(this.reason().trim()).length > 2000);
  private epoch = 0;
  private searchEpoch = 0;
  protected readonly canDismiss = async () => !this.context() || !this.saving();

  constructor() {
    effect(() => {
      const context = this.context();
      untracked(() => {
        ++this.epoch;
        ++this.searchEpoch;
        this.routes.set([]);
        this.selected.set(null);
        this.pagination.set(null);
        this.existing.set(null);
        this.checking.set(false);
        this.checked.set(false);
        this.loading.set(false);
        this.error.set(null);
        this.reason.set('');
        this.query.set('');
        if (context) void this.prepare(context);
        else dismissTaskModal(this.taskModal()?.nativeElement);
      });
    });
  }

  ngOnDestroy(): void { ++this.epoch; ++this.searchEpoch; dismissTaskModal(this.taskModal()?.nativeElement); }
  protected taskPresented(event: Event): void { dismissLateTaskPresentation(event, !!this.context()); }
  protected close(): void { if (this.context() && !this.saving()) this.closed.emit(); }

  private async prepare(context: RouteChangeContext): Promise<void> {
    const epoch = this.epoch;
    this.checking.set(true);
    try {
      const pending = await firstValueFrom(this.api.listRouteChanges({ ...context.target, status: 'PENDING', page: 1, pageSize: 1 }));
      if (epoch !== this.epoch) return;
      this.checked.set(true);
      if (pending.requests.length) { this.existing.set(pending.requests[0]); return; }
      if (context.proposedRoute) this.selected.set(context.proposedRoute);
      else await this.load(1);
    } catch (error: unknown) {
      if (epoch === this.epoch) this.error.set(apiErrorMessage(error, 'Existing route requests could not be checked. Close and try again.'));
    } finally { if (epoch === this.epoch) this.checking.set(false); }
  }

  protected search(value: string): void {
    this.query.set(value.trim().slice(0,160));
    void this.load(1);
  }

  protected async load(page: number): Promise<void> {
    const context = this.context();
    if (!context || context.proposedRoute || this.existing() || !this.checked()) return;
    const epoch = this.epoch;
    const searchEpoch = ++this.searchEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await firstValueFrom(this.api.listRoutes({ q: this.query() || undefined, page, pageSize: 20 }));
      if (epoch !== this.epoch || searchEpoch !== this.searchEpoch) return;
      const alternatives = result.routes.filter(route => route.id !== context.currentRouteId && route.status === 'ACTIVE' && route.directions.some(direction => direction.status === 'ACTIVE'));
      this.routes.set(page === 1 ? alternatives : [...new Map([...this.routes(), ...alternatives].map(r => [r.id,r])).values()]);
      this.pagination.set(result.pagination);
    } catch (error: unknown) {
      if (epoch === this.epoch && searchEpoch === this.searchEpoch) this.error.set(apiErrorMessage(error, 'Official routes could not be loaded.'));
    } finally {
      if (epoch === this.epoch && searchEpoch === this.searchEpoch) this.loading.set(false);
    }
  }

  protected select(routeId: string): void {
    const route = this.routes().find(r => r.id === routeId);
    if (route) this.selected.set(route);
  }

  protected async submit(): Promise<void> {
    const context = this.context(), route = this.selected();
    if (!context || !route || route.id === context.currentRouteId || route.status !== 'ACTIVE' ||
      this.saving() || this.checking() || !this.checked() || this.existing() || this.error()) return;
    const reason = this.reason().trim();
    if (this.reasonTooLong()) return;
    const epoch = this.epoch;
    this.saving.set(true);
    try {
      const request = await firstValueFrom(this.api.createRouteChange({ ...context.target, routeId: route.id, ...(reason ? {reason} : {}) }));
      if (epoch !== this.epoch) return;
      this.submitted.emit(request);
    } catch (error: unknown) {
      if (epoch !== this.epoch) return;
      if (apiErrorCode(error) === 'ROUTE_CHANGE_REQUEST_PENDING') {
        this.error.set(null);
        await this.prepare(context);
      } else if (apiErrorCode(error) === 'ROUTE_CHANGE_NOT_REQUIRED') {
        this.error.set('The current route changed or no longer needs a request. Close and refresh route status.');
      } else this.error.set(apiErrorMessage(error, 'The route change could not be requested. Close and try again.'));
    } finally { this.saving.set(false); }
  }
}
