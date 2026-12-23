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

import { apiErrorCode, apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { DriverDirectoryEntry, Jeepney, Pagination } from '../core/fleet.models';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';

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
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/operator/fleet" /></ion-buttons>
        <ion-title>Drivers</ion-title>
        <ion-buttons slot="end"><ion-button (click)="openAssociation()">Link driver</ion-button></ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          class="search"
          aria-label="Search drivers"
          placeholder="Search name or email"
          [value]="query"
          [debounce]="300"
          (ionInput)="search($any($event).detail.value ?? '')"
        />
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        <p class="supporting-text">Manage drivers linked to your fleet. Assign vehicles from their jeepney details.</p>
        @if (associationNotice()) { <ion-note role="status" color="success">{{ associationNotice() }}</ion-note> }
        @if (loading() && drivers().length === 0) {
          <p role="status"><ion-spinner name="crescent" /> Loading drivers…</p>
        } @else if (error()) {
          <app-state-panel panelId="drivers-error" icon="people-outline" title="Driver directory unavailable" [message]="error()!" actionLabel="Try again" (action)="load(true)" />
        } @else if (drivers().length === 0) {
          <app-state-panel panelId="drivers-empty" icon="people-outline" title="No drivers found" [message]="query ? 'No Driver matches your search.' : 'No driver is linked to your fleet yet.'" />
        } @else {
          <ion-list inset="true">
            @for (driver of drivers(); track driver.driverId) {
              <ion-item>
                <ion-label class="ion-text-wrap">
                  <h2>{{ driver.displayName }}</h2>
                  <p>{{ driver.email }}</p>
                  <p>{{ assignmentLabel(driver) }}</p>
                  @if (driver.groupIds.length) { <p>{{ driver.groupIds.length }} {{ driver.groupIds.length === 1 ? 'group' : 'groups' }}</p> }
                </ion-label>
                <app-status-pill slot="end" [tone]="isEligible(driver) ? 'success' : 'danger'">{{ isEligible(driver) ? 'Ready' : 'Unavailable' }}</app-status-pill>
              </ion-item>
            }
          </ion-list>
          @if (pagination(); as page) {
            <ion-note>{{ page.total }} {{ page.total === 1 ? 'driver' : 'drivers' }} in this scope</ion-note>
            @if (page.page < page.totalPages) {
              <ion-button expand="block" fill="outline" [disabled]="loading()" (click)="load(false)">{{ loading() ? 'Loading…' : 'Load more' }}</ion-button>
            }
          }
        }
      </main>
      <ion-modal [isOpen]="associationOpen()" [canDismiss]="canDismissAssociation" (didDismiss)="associationOpen.set(false)">
        <ng-template>
          <ion-header><ion-toolbar>
            <ion-title>Link a driver</ion-title>
            <ion-buttons slot="end"><ion-button [disabled]="associating()" (click)="associationOpen.set(false)">Cancel</ion-button></ion-buttons>
          </ion-toolbar></ion-header>
          <ion-content class="page-content">
            <main class="page-stack narrow">
              <p class="supporting-text">Ask the driver to register and verify their email first. Link their verified email to your fleet; this does not create an account or send an invitation.</p>
              <form class="form-card" (submit)="$event.preventDefault(); associate()">
                <ion-input fill="outline" type="email" inputmode="email" autocomplete="email" label="Verified driver email" labelPlacement="stacked"
                  maxlength="320" [formControl]="associationEmail" errorText="Enter a valid email address." />
                @if (associationError()) { <ion-note role="alert" color="danger">{{ associationError() }}</ion-note> }
                <ion-button type="submit" expand="block" [disabled]="associating()">
                  @if (associating()) { <ion-spinner slot="start" name="crescent" /> }
                  {{ associating() ? 'Linking…' : 'Link driver' }}
                </ion-button>
              </form>
            </main>
          </ion-content>
        </ng-template>
      </ion-modal>
    </ion-content>
  `,
  styles: `.search { padding-inline: var(--vr-space-3); } ion-button { min-height: 44px; }`,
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
