import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonInput } from '@ionic/angular/ion-input';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { GpsSetupRequest, Jeepney, VehicleApplication, RouteChangeRequest, TransitRoute } from '../core/fleet.models';
import { statusLabel, statusTone } from '../shared/fleet-status';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';

@Component({
  selector: 'app-requests-page',
  standalone: true,
  imports: [ReactiveFormsModule, IonAlert, IonButton, IonButtons, IonInput, IonModal, IonNote, IonSelect, IonSelectOption, IonTextarea, RouterLink, IonContent, IonHeader, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  template: `
    <ion-header><ion-toolbar><ion-title>Requests</ion-title></ion-toolbar></ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        @if (loading()) {
          <p role="status"><ion-spinner name="crescent" /> Loading requests…</p>
        } @else if (error()) {
          <app-state-panel panelId="requests-error" icon="cloud-offline-outline" title="Requests unavailable" [message]="error()!" actionLabel="Try again" (action)="load()" />
        } @else {
          <section aria-labelledby="applications-heading">
            <h2 id="applications-heading" class="section-heading">Vehicle applications</h2>
            @if (applications().length === 0) {
              <p class="supporting-text">No applications yet. Submit one from a jeepney's page.</p>
            } @else {
              <ion-list inset="true">
                @for (a of applications(); track a.id) {
                  <ion-item [routerLink]="['/operator/fleet/jeepneys', a.jeepneyId]" detail="true">
                    <ion-label><h2>{{ plate(a.jeepneyId) }}</h2><p>Submitted {{ a.createdAt.slice(0, 10) }}</p></ion-label>
                    <app-status-pill slot="end" [tone]="tone(a.status)">{{ label(a.status) }}</app-status-pill>
                  </ion-item>
                }
              </ion-list>
            }
          </section>

          <section aria-labelledby="gps-requests-heading">
            <h2 id="gps-requests-heading" class="section-heading">GPS installation requests</h2>
            @if (gpsRequests().length === 0) {
              <p class="supporting-text">No GPS installation requests. They can be made once a jeepney is approved.</p>
            } @else {
              <ion-list inset="true">
                @for (r of gpsRequests(); track r.id) {
                  <ion-item [routerLink]="['/operator/fleet/jeepneys', r.jeepneyId]" detail="true">
                    <ion-label><h2>{{ plate(r.jeepneyId) }}</h2><p>Verification: {{ label(r.verificationStatus) }}</p></ion-label>
                    <app-status-pill slot="end" [tone]="tone(r.status)">{{ label(r.status) }}</app-status-pill>
                  </ion-item>
                }
              </ion-list>
            }
          </section>

          <section aria-labelledby="route-change-heading">
            <h2 id="route-change-heading" class="section-heading">Route change requests</h2>
            @if (routeLoading()) { <p role="status"><ion-spinner name="crescent" /> Loading route requests…</p> }
            @else if (routeError()) {
              <app-state-panel panelId="route-change-gated" icon="lock-closed-outline" title="Route requests unavailable" [message]="routeError()!" actionLabel="Try again" (action)="loadRouteChanges()" />
            } @else {
              <ion-button expand="block" (click)="openEditor()">New route request</ion-button>
              @if (routeRequests().length === 0) { <p class="supporting-text">No route requests yet.</p> }
              <ion-list inset="true">
                @for (r of routeRequests(); track r.id) {
                  <ion-item><ion-label class="ion-text-wrap"><h2>{{ r.title }}</h2><p>{{ r.requestType === 'ADD_ROUTE' ? 'New route' : 'Change route' }} · {{ r.createdAt.slice(0,10) }}</p><p>{{ r.description }}</p>@if(r.reviewNotes){<p>Admin: {{ r.reviewNotes }}</p>}</ion-label><app-status-pill slot="end" [tone]="routeTone(r.status)">{{ routeLabel(r.status) }}</app-status-pill></ion-item>
                  @if (r.status === 'PENDING') { <ion-item><ion-button fill="clear" color="danger" [disabled]="saving()" (click)="withdrawing.set(r)">Withdraw request</ion-button></ion-item> }
                }
              </ion-list>
              @if (routePage() < routePages()) { <ion-button expand="block" fill="outline" (click)="loadRouteChanges(routePage()+1)">Load more</ion-button> }
            }
            @if (submitError() && !editorOpen()) { <ion-note color="danger" role="alert">{{ submitError() }}</ion-note> }
            <ion-modal [isOpen]="editorOpen()" [canDismiss]="!saving()" (didDismiss)="editorOpen.set(false)">
              <ng-template>
                <ion-header><ion-toolbar><ion-title>Route request</ion-title><ion-buttons slot="end"><ion-button [disabled]="saving()" (click)="editorOpen.set(false)">Close</ion-button></ion-buttons></ion-toolbar></ion-header>
                <ion-content><main class="page-stack"><p class="supporting-text">VALRYDE Admin reviews proposals. Submitting a request does not change any official routes.</p>
                  <form class="form-card" [formGroup]="form" (ngSubmit)="submitRouteChange()">
                    <ion-select label="Request type" labelPlacement="stacked" fill="outline" formControlName="requestType" (ionChange)="resetTarget()">
                      <ion-select-option value="ADD_ROUTE">New route</ion-select-option><ion-select-option value="CHANGE_ROUTE">Change an existing route</ion-select-option>
                    </ion-select>
                    @if (form.controls.requestType.value === 'CHANGE_ROUTE') {
                      @if (officialLoading()) { <p role="status"><ion-spinner name="crescent" /> Loading official routes…</p> }
                      @else if (officialError()) { <ion-note color="danger">{{ officialError() }}</ion-note> }
                      @else {
                        <ion-select label="Official route *" labelPlacement="stacked" fill="outline" formControlName="targetRouteId" (ionChange)="form.controls.targetDirectionId.reset()">
                          @for (r of officialRoutes(); track r.id) { <ion-select-option [value]="r.id">{{ r.routeCode }} · {{ r.publicName }}</ion-select-option> }
                        </ion-select>
                        @if (form.controls.targetRouteId.value) {
                          <ion-select label="Direction (optional)" labelPlacement="stacked" fill="outline" formControlName="targetDirectionId">
                            <ion-select-option value="">Whole route</ion-select-option>
                            @for (d of targetDirections(); track d.id) { <ion-select-option [value]="d.id">{{ d.originName }} → {{ d.destinationName }}</ion-select-option> }
                          </ion-select>
                        }
                      }
                    }
                    <ion-input fill="outline" label="Title *" labelPlacement="stacked" maxlength="160" formControlName="title" />
                    @if (form.controls.title.touched && form.controls.title.invalid) { <ion-note color="danger">Enter 3–160 characters.</ion-note> }
                    <ion-textarea fill="outline" label="What should change and why? *" labelPlacement="stacked" rows="5" maxlength="4000" formControlName="description" />
                    @if (form.controls.description.touched && form.controls.description.invalid) { <ion-note color="danger">Enter 10–4000 characters.</ion-note> }
                    @if (submitError()) { <ion-note color="danger" role="alert">{{ submitError() }}</ion-note> }
                    <ion-button expand="block" type="submit" [disabled]="saving()">{{ saving() ? 'Submitting…' : 'Send for review' }}</ion-button>
                  </form>
                </main></ion-content>
              </ng-template>
            </ion-modal>
            <ion-alert [isOpen]="withdrawing() !== null" header="Withdraw request?" message="The request will no longer be pending review." [buttons]="withdrawButtons" (didDismiss)="withdrawing.set(null)" />
          </section>
        }
      </main>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage {
  private readonly api = inject(FleetApiService);
  private entered = false;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly applications = signal<VehicleApplication[]>([]);
  protected readonly gpsRequests = signal<GpsSetupRequest[]>([]);
  private readonly jeepneys = signal<Jeepney[]>([]);
  private readonly plates = computed(() => new Map(this.jeepneys().map((j) => [j.id, j.plateNo])));
  protected readonly routeRequests = signal<RouteChangeRequest[]>([]);
  protected readonly routeLoading = signal(true);
  protected readonly routeError = signal<string|null>(null);
  protected readonly routePage = signal(1);
  protected readonly routePages = signal(1);
  protected readonly editorOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitError = signal<string|null>(null);
  protected readonly withdrawing = signal<RouteChangeRequest|null>(null);
  protected readonly withdrawButtons = [{text:'Cancel',role:'cancel'}, {text:'Withdraw',role:'destructive',handler:()=>void this.withdraw()}];
  protected readonly officialRoutes = signal<TransitRoute[]>([]);
  protected readonly officialLoading = signal(false);
  protected readonly officialError = signal<string|null>(null);
  private routeEpoch = 0;
  protected readonly form = new FormGroup({
    requestType: new FormControl<'ADD_ROUTE'|'CHANGE_ROUTE'>('ADD_ROUTE',{nonNullable:true}),
    targetRouteId: new FormControl('',{nonNullable:true}),
    targetDirectionId: new FormControl('',{nonNullable:true}),
    title: new FormControl('',{nonNullable:true,validators:[Validators.required,Validators.minLength(3),Validators.maxLength(160)]}),
    description: new FormControl('',{nonNullable:true,validators:[Validators.required,Validators.minLength(10),Validators.maxLength(4000)]}),
  });
  protected routeLabel(status: RouteChangeRequest['status']) { return status === 'WITHDRAWN' ? 'Withdrawn' : statusLabel(status); }
  protected routeTone(status: RouteChangeRequest['status']) { return status === 'WITHDRAWN' ? 'unknown' as const : statusTone(status); }
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;

  constructor() {
    void this.load();
    void this.loadRouteChanges();
  }

  ionViewWillEnter(): void {
    if (this.entered) { void this.load(); void this.loadRouteChanges(); }
    this.entered = true;
  }

  protected async loadRouteChanges(page = 1): Promise<void> {
    const epoch = ++this.routeEpoch;
    this.routeLoading.set(true);
    this.routeError.set(null);
    try {
      const result = await firstValueFrom(this.api.listRouteChanges(page));
      if (epoch !== this.routeEpoch) return;
      const records = new Map((page === 1 ? [] : this.routeRequests()).map(r=>[r.id,r]));
      for (const record of result.requests) records.set(record.id, record);
      this.routeRequests.set([...records.values()]);
      this.routePage.set(result.pagination.page);
      this.routePages.set(result.pagination.totalPages);
    } catch {
      if (epoch === this.routeEpoch) this.routeError.set('Route requests are unavailable on the current API. Official routes remain managed by VALRYDE Admin.');
    } finally { if(epoch === this.routeEpoch) this.routeLoading.set(false); }
  }
  protected openEditor(): void {
    if (this.routeError() || this.routeLoading()) return;
    this.form.reset();
    this.submitError.set(null);
    this.editorOpen.set(true);
  }
  protected resetTarget(): void {
    this.form.controls.targetRouteId.reset();
    this.form.controls.targetDirectionId.reset();
    if (this.form.controls.requestType.value === 'CHANGE_ROUTE') void this.loadOfficialRoutes();
  }
  protected targetDirections() {
    return this.officialRoutes().find(r => r.id === this.form.controls.targetRouteId.value)?.directions ?? [];
  }
  private async loadOfficialRoutes(): Promise<void> {
    if (this.officialLoading()) return;
    this.officialLoading.set(true); this.officialError.set(null);
    try {
      const records = new Map<string,TransitRoute>();
      for (let page=1;page<=100;page++) {
        const result = await firstValueFrom(this.api.listRoutes({page,pageSize:100}));
        for (const record of result.routes) records.set(record.id, record);
        if (page>=result.pagination.totalPages) {this.officialRoutes.set([...records.values()]); return;}
      }
      throw new Error('Official route list exceeded limit');
    } catch {this.officialError.set('Official routes could not be loaded.'); this.officialRoutes.set([]);}
    finally {this.officialLoading.set(false);}
  }
  protected async submitRouteChange(): Promise<void> {
    if (!this.editorOpen() || this.saving() || this.routeError()) return;
    this.form.markAllAsTouched();
    const {requestType,targetRouteId,targetDirectionId,title,description}=this.form.getRawValue();
    if (this.form.invalid || title.trim().length<3 || description.trim().length<10) {this.submitError.set('Complete the request title and description.');return;}
    if (requestType==='CHANGE_ROUTE' && (!this.officialRoutes().some(r=>r.id===targetRouteId) || (targetDirectionId && !this.targetDirections().some(d=>d.id===targetDirectionId)))) {this.submitError.set('Select a valid official route and optional direction.');return;}
    this.saving.set(true);this.submitError.set(null);
    try {
      await firstValueFrom(this.api.createRouteChange({requestType,title:title.trim(),description:description.trim(),...(requestType==='CHANGE_ROUTE' ? {targetRouteId,...(targetDirectionId ? {targetDirectionId}: {})}: {})}));
      this.saving.set(false);this.editorOpen.set(false);this.form.reset();
      await this.loadRouteChanges();
    } catch(error:unknown){this.submitError.set(apiErrorMessage(error,'The route request could not be submitted.'));}
    finally{this.saving.set(false);}
  }
  protected async withdraw(): Promise<void> {
    const record=this.withdrawing();
    if (!record || record.status!=='PENDING' || this.saving()) return;
    this.saving.set(true);this.submitError.set(null);
    try {await firstValueFrom(this.api.withdrawRouteChange(record.id));await this.loadRouteChanges();}
    catch(error:unknown){this.submitError.set(apiErrorMessage(error,'The request could not be withdrawn.'));}
    finally{this.saving.set(false);}
  }

  protected plate(jeepneyId: string): string {
    return this.plates().get(jeepneyId) ?? 'Jeepney';
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [applications, gpsRequests, jeepneys] = await Promise.all([
        firstValueFrom(this.api.listApplications()),
        firstValueFrom(this.api.listGpsRequests()),
        firstValueFrom(this.api.listJeepneys()),
      ]);
      this.applications.set(applications);
      this.gpsRequests.set(gpsRequests);
      this.jeepneys.set(jeepneys);
    } catch (error: unknown) {
      this.error.set(apiErrorMessage(error, 'Your requests could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }
}
