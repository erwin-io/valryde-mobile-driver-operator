import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { informationCircleOutline, warningOutline } from 'ionicons/icons';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonDatetime } from '@ionic/angular/ion-datetime';
import { IonDatetimeButton } from '@ionic/angular/ion-datetime-button';
import { IonModal } from '@ionic/angular/ion-modal';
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
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonInput } from '@ionic/angular/ion-input';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorCode, apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { DriverDirectoryEntry, EffectiveRouteDirection, GpsSetupRequest, Jeepney, VehicleApplication } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

const newest = <T extends { createdAt: string }>(items: T[]): T | null =>
  [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

type RouteState = { kind: 'loading' } | { kind: 'none' } | { kind: 'conflict' } | { kind: 'error'; message: string } | { kind: 'route'; route: EffectiveRouteDirection };

@Component({
  selector: 'app-jeepney-detail-page',
  standalone: true,
  imports: [
    DatePipe, ReactiveFormsModule,
    RouterLink,
    IonAlert, IonDatetime, IonDatetimeButton, IonModal,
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
    IonInput,
    IonTextarea,
    IonTitle,
    IonToolbar,
    StatePanelComponent,
    StatusPillComponent,
  ],
  templateUrl: './jeepney-detail.page.html',
  styleUrls: ["./jeepney-detail.page.scss", "../../../shared/styles/record-detail.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JeepneyDetailPage {
  private readonly api = inject(FleetApiService);
  private entered = false;
  private loadEpoch = 0;
  private driversEpoch = 0;
  protected readonly jeepneyId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly jeepney = signal<Jeepney | null>(null);
  protected readonly application = signal<VehicleApplication | null>(null);
  protected readonly route = signal<RouteState>({ kind: 'loading' });
  protected readonly gps = signal<GpsSetupRequest | null>(null);
  protected readonly gpsForm = new FormGroup({
    contactName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/.*\S.*/), Validators.maxLength(120)] }),
    contactPhone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)] }),
    preferredInstallationAt: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  protected readonly requestingGps = signal(false);
  protected readonly gpsError = signal<string | null>(null);
  protected readonly applying = signal(false);
  protected readonly applyError = signal<string | null>(null);
  protected readonly drivers = signal<DriverDirectoryEntry[]>([]);
  protected readonly driversLoading = signal(true);
  protected readonly driversError = signal<string | null>(null);
  protected readonly pendingDriver = signal<DriverDirectoryEntry | null>(null);
  protected readonly assigning = signal(false);
  protected readonly unassignPrompt = signal(false);
  protected readonly unassignButtons = [{ text: 'Cancel', role: 'cancel' }, { text: 'Remove', role: 'destructive', handler: () => void this.unassignDriver() }];
  protected readonly assignmentError = signal<string | null>(null);
  protected readonly assignmentMessage = signal<string | null>(null);
  protected readonly applyForm = new FormGroup({
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(2000)] }),
  });
  protected readonly notes = this.applyForm.controls.notes;
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;
  // Only offered when the server's own state allows a new application; the server still decides (409 otherwise).
  protected readonly canApply = computed(() => {
    const status = this.jeepney()?.status;
    return (status === 'DRAFT' || status === 'REJECTED') && this.application()?.status !== 'PENDING';
  });
  protected readonly eligibleDrivers = computed(() =>
    this.drivers().filter((driver) => driver.status === 'ACTIVE' && driver.userStatus === 'ACTIVE' && driver.emailVerified),
  );
  protected readonly currentDriver = computed(() => this.drivers().find(({ activeJeepneyId }) => activeJeepneyId === this.jeepneyId) ?? null);

  constructor() {
    addIcons({ informationCircleOutline, warningOutline });
    void this.load();
  }

  ionViewWillEnter(): void {
    if (this.entered) void this.load();
    this.entered = true;
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      // No detail endpoints: pick this jeepney from Operator-scoped lists, so other fleets' IDs are never shown.
      const [jeepneys, applications, gpsRequests] = await Promise.all([
        firstValueFrom(this.api.listJeepneys()),
        firstValueFrom(this.api.listApplications()),
        firstValueFrom(this.api.listGpsRequests()),
      ]);
      if (epoch !== this.loadEpoch) return;
      const jeepney = jeepneys.find((j) => j.id === this.jeepneyId) ?? null;
      this.jeepney.set(jeepney);
      this.application.set(newest(applications.filter((a) => a.jeepneyId === this.jeepneyId)));
      this.gps.set(newest(gpsRequests.filter((r) => r.jeepneyId === this.jeepneyId)));
      if (jeepney) {
        void this.loadRoute();
        void this.loadDrivers();
      }
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      this.loadError.set(apiErrorMessage(error, 'This jeepney could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }

  protected async loadDrivers(): Promise<void> {
    const epoch = ++this.driversEpoch;
    this.driversLoading.set(true);
    this.driversError.set(null);
    try {
      const directory = new Map<string, DriverDirectoryEntry>();
      for (let page = 1; page <= 100; page++) {
        const result = await firstValueFrom(this.api.listDrivers({ page, pageSize: 100 }));
        if (epoch !== this.driversEpoch) return;
        for (const driver of result.drivers) directory.set(driver.driverId, driver);
        if (page >= result.pagination.totalPages) {
          this.drivers.set([...directory.values()]);
          return;
        }
      }
      throw new Error('Driver directory too large; assignment unavailable.');
    } catch (error: unknown) {
      if (epoch !== this.driversEpoch) return;
      this.drivers.set([]);
      this.driversError.set(apiErrorMessage(error, 'The Driver directory could not be loaded.'));
    } finally {
      if (epoch === this.driversEpoch) this.driversLoading.set(false);
    }
  }

  protected driverAssignmentLabel(driver: DriverDirectoryEntry): string {
    if (driver.activeJeepneyId === this.jeepneyId) return 'Assigned to this jeepney';
    return driver.activeJeepneyId ? 'Currently assigned to another jeepney' : 'No active jeepney assignment';
  }

  protected async assignDriver(): Promise<void> {
    const driver = this.pendingDriver();
    if (!driver || !this.eligibleDrivers().some(item => item.driverId === driver.driverId) || this.assigning()) return;
    this.assigning.set(true);
    this.assignmentError.set(null);
    this.assignmentMessage.set(null);
    try {
      await firstValueFrom(this.api.assignDriver(this.jeepneyId, driver.driverId));
      this.pendingDriver.set(null);
      this.assignmentMessage.set(`${driver.displayName} is now assigned to this jeepney.`);
      await this.loadDrivers();
    } catch (error: unknown) {
      this.assignmentError.set(apiErrorMessage(error, 'The Driver could not be assigned.'));
    } finally {
      this.assigning.set(false);
    }
  }

  protected async unassignDriver(): Promise<void> {
    if (!this.currentDriver() || this.assigning()) return;
    this.assigning.set(true);
    this.assignmentError.set(null);
    this.assignmentMessage.set(null);
    try {
      await firstValueFrom(this.api.unassignDriver(this.jeepneyId));
      this.assignmentMessage.set('Driver assignment removed.');
      await this.loadDrivers();
    } catch (error: unknown) {
      this.assignmentError.set(apiErrorMessage(error, 'The assignment could not be removed.'));
    } finally { this.assigning.set(false); }
  }

  private async loadRoute(): Promise<void> {
    const epoch = this.loadEpoch;
    this.route.set({ kind: 'loading' });
    try {
      const route = await firstValueFrom(this.api.effectiveRoute(this.jeepneyId));
      if (epoch !== this.loadEpoch) return;
      this.route.set(route ? { kind: 'route', route } : { kind: 'none' });
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      this.route.set(
        apiErrorCode(error) === 'ROUTE_ASSIGNMENT_CONFLICT'
          ? { kind: 'conflict' }
          : { kind: 'error', message: apiErrorMessage(error, 'The route could not be checked.') },
      );
    }
  }

  protected async requestGps(): Promise<void> {
    const application = this.application();
    if (!application || application.status !== 'APPROVED' || this.gps() || this.requestingGps()) return;
    this.gpsForm.markAllAsTouched();
    if (this.gpsForm.invalid) return;
    const { contactName, contactPhone, preferredInstallationAt } = this.gpsForm.getRawValue();
    const date = new Date(preferredInstallationAt.slice(0, 16) + ':00+08:00');
    if (!Number.isFinite(date.getTime()) || date.getTime() < Date.now()) {
      this.gpsError.set('Choose a future preferred installation date and time in PHT.');
      return;
    }
    this.requestingGps.set(true);
    this.gpsError.set(null);
    try {
      await firstValueFrom(this.api.submitGpsRequest(application.id, { contactName: contactName.trim(), contactPhone: contactPhone.trim(), preferredInstallationAt: date.toISOString() }));
      await this.load();
    } catch (error: unknown) {
      this.gpsError.set(apiErrorMessage(error, 'The GPS installation request could not be submitted.'));
    } finally {
      this.requestingGps.set(false);
    }
  }

  protected async apply(): Promise<void> {
    if (!this.canApply() || this.notes.invalid || this.applying()) return;
    this.applying.set(true);
    this.applyError.set(null);
    try {
      await firstValueFrom(this.api.submitApplication(this.jeepneyId, this.notes.value.trim() || undefined));
      this.notes.reset();
      // Show the state the server now holds (the jeepney becomes PENDING_APPROVAL server-side).
      await this.load();
    } catch (error: unknown) {
      this.applyError.set(apiErrorMessage(error, 'The application could not be submitted.'));
    } finally {
      this.applying.set(false);
    }
  }
}
