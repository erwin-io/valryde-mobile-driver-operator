import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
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
import type { DriverDirectoryEntry, Jeepney, Pagination } from "../../../core/fleet.models";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-drivers-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonModal,
    IonSearchbar,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
    StatePanelComponent,
    StatusPillComponent,
  ],
  templateUrl: './drivers.page.html',
  styleUrl: "./drivers.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriversPage {
  private readonly api = inject(FleetApiService);
  private readonly jeepneys = signal<Jeepney[]>([]);
  private loadEpoch = 0;
  private entered = false;
  protected query = '';
  protected readonly drivers = signal<DriverDirectoryEntry[]>([]);
  protected readonly pagination = signal<Pagination | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly associationOpen = signal(false);
  protected readonly associating = signal(false);
  protected readonly associationError = signal<string | null>(null);
  protected readonly associationNotice = signal<string | null>(null);
  protected readonly associationEmail = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(320)] });
  protected readonly canDismissAssociation = async () => !this.associating();

  constructor() {
    void this.load(true);
  }

  ionViewWillEnter(): void {
    if (this.entered) void this.load(true);
    this.entered = true;
  }

  protected search(value: string): void {
    this.query = value.trim().slice(0, 100);
    void this.load(true);
  }

  protected async load(reset: boolean): Promise<void> {
    const epoch = ++this.loadEpoch;
    const page = reset ? 1 : (this.pagination()?.page ?? 0) + 1;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [directory, jeepneys] = await Promise.all([
        firstValueFrom(this.api.listDrivers({ q: this.query || undefined, page, pageSize: 20 })),
        page === 1 ? firstValueFrom(this.api.listJeepneys()) : Promise.resolve(this.jeepneys()),
      ]);
      if (epoch !== this.loadEpoch) return;
      this.jeepneys.set(jeepneys);
      this.drivers.set(reset ? directory.drivers : [...this.drivers(), ...directory.drivers]);
      this.pagination.set(directory.pagination);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'The Driver directory could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }

  protected openAssociation(): void {
    this.associationEmail.reset();
    this.associationError.set(null);
    this.associationNotice.set(null);
    this.associationOpen.set(true);
  }

  protected async associate(): Promise<void> {
    if (this.associating()) return;
    this.associationEmail.setValue(this.associationEmail.value.trim());
    if (this.associationEmail.invalid) {
      this.associationEmail.markAsTouched();
      return;
    }
    this.associating.set(true);
    this.associationError.set(null);
    try {
      const linked = await firstValueFrom(this.api.associateDriver(this.associationEmail.value));
      this.associating.set(false);
      this.associationOpen.set(false);
      this.associationNotice.set(`${linked.displayName} is linked to your fleet.`);
      this.query = '';
      await this.load(true);
    } catch (error: unknown) {
      this.associationError.set(apiErrorCode(error) === 'DRIVER_NOT_READY'
        ? 'The driver needs to register and verify this email before you can link their account.'
        : apiErrorMessage(error, 'The driver could not be linked.'));
    } finally {
      this.associating.set(false);
    }
  }

  protected isEligible(driver: DriverDirectoryEntry): boolean {
    return driver.status === 'ACTIVE' && driver.userStatus === 'ACTIVE' && driver.emailVerified;
  }

  protected assignmentLabel(driver: DriverDirectoryEntry): string {
    if (!driver.activeJeepneyId) return 'No active jeepney assignment';
    const jeepney = this.jeepneys().find(({ id }) => id === driver.activeJeepneyId);
    return jeepney ? `Assigned to ${jeepney.plateNo}` : 'Assigned to a scoped jeepney';
  }
}
