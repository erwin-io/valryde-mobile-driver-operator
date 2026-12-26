import { dismissLateTaskPresentation, dismissTaskModal } from '../../../shared/task-overlay';
import { routeOptionLabel } from '../route-presentation';
import { ChangeDetectionStrategy, Component, type OnDestroy, ElementRef, viewChild, computed, inject, signal } from '@angular/core';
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

import { apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import type { GpsSetupRequest, Jeepney, VehicleApplication, RouteChangeRequest, TransitRoute } from "../../../core/fleet.models";
import { statusLabel, statusTone } from "../../../shared/fleet-status";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";

@Component({
  selector: 'app-requests-page',
  standalone: true,
  imports: [ReactiveFormsModule, IonAlert, IonButton, IonButtons, IonInput, IonModal, IonNote, IonSelect, IonSelectOption, IonTextarea, RouterLink, IonContent, IonHeader, IonItem, IonLabel, IonList, IonSpinner, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  templateUrl: './requests.page.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage implements OnDestroy {
  protected readonly routeOptionLabel = routeOptionLabel;
  private readonly taskModal = viewChild<IonModal, ElementRef<HTMLIonModalElement>>('taskModal', { read: ElementRef });
  private readonly api = inject(FleetApiService);
  private entered = false;
  private visible = true;
  private viewEpoch = 0;
  private loadEpoch = 0;
  private officialEpoch = 0;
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
  protected readonly canDismissEditor = async () => !this.visible || !this.saving();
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
    this.visible = true;
    if (this.entered) { void this.load(); void this.loadRouteChanges(); }
    this.entered = true;
  }

  ionViewWillLeave(): void {
    const modal = this.editorOpen() ? this.taskModal()?.nativeElement : undefined;
    this.visible = false;
    ++this.viewEpoch;
    ++this.loadEpoch;
    ++this.routeEpoch;
    ++this.officialEpoch;
    this.editorOpen.set(false);
    dismissTaskModal(modal);
    this.withdrawing.set(null);
    this.form.reset();
    this.submitError.set(null);
    this.officialLoading.set(false);
    this.officialRoutes.set([]);
    this.officialError.set(null);
  }

  ngOnDestroy(): void { this.ionViewWillLeave(); }

  protected taskPresented(event: Event): void {
    dismissLateTaskPresentation(event, this.visible && this.editorOpen());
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
    if (!this.visible || this.saving() || this.routeError() || this.routeLoading()) return;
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
    if (!this.visible || this.officialLoading()) return;
    const epoch = ++this.officialEpoch;
    this.officialLoading.set(true); this.officialError.set(null);
    try {
      const records = new Map<string,TransitRoute>();
      for (let page=1;page<=100;page++) {
        const result = await firstValueFrom(this.api.listRoutes({page,pageSize:100}));
        if (epoch !== this.officialEpoch) return;
        for (const record of result.routes) records.set(record.id, record);
        if (page>=result.pagination.totalPages) {this.officialRoutes.set([...records.values()]); return;}
      }
      throw new Error('Official route list exceeded limit');
    } catch { if (epoch === this.officialEpoch) { this.officialError.set('Official routes could not be loaded.'); this.officialRoutes.set([]); } }
    finally { if (epoch === this.officialEpoch) this.officialLoading.set(false); }
  }
  protected async submitRouteChange(): Promise<void> {
    if (!this.visible || !this.editorOpen() || this.saving() || this.routeError()) return;
    this.form.markAllAsTouched();
    const {requestType,targetRouteId,targetDirectionId,title,description}=this.form.getRawValue();
    if (this.form.invalid || title.trim().length<3 || description.trim().length<10) {this.submitError.set('Complete the request title and description.');return;}
    if (requestType==='CHANGE_ROUTE' && (!this.officialRoutes().some(r=>r.id===targetRouteId) || (targetDirectionId && !this.targetDirections().some(d=>d.id===targetDirectionId)))) {this.submitError.set('Select a valid official route and optional direction.');return;}
    const epoch = this.viewEpoch;
    this.saving.set(true);this.submitError.set(null);
    try {
      await firstValueFrom(this.api.createRouteChange({requestType,title:title.trim(),description:description.trim(),...(requestType==='CHANGE_ROUTE' ? {targetRouteId,...(targetDirectionId ? {targetDirectionId}: {})}: {})}));
      this.saving.set(false);
      if (epoch === this.viewEpoch) { this.editorOpen.set(false); this.form.reset(); }
      if (this.visible) await this.loadRouteChanges();
    } catch(error:unknown){if (epoch === this.viewEpoch) this.submitError.set(apiErrorMessage(error,'The route request could not be submitted.'));}
    finally{this.saving.set(false);}
  }
  protected async withdraw(): Promise<void> {
    const record=this.withdrawing();
    if (!this.visible || !record || record.status!=='PENDING' || this.saving()) return;
    const epoch = this.viewEpoch;
    this.saving.set(true);this.submitError.set(null);
    try {await firstValueFrom(this.api.withdrawRouteChange(record.id));if (this.visible) await this.loadRouteChanges();}
    catch(error:unknown){if (epoch === this.viewEpoch) this.submitError.set(apiErrorMessage(error,'The request could not be withdrawn.'));}
    finally{this.saving.set(false);}
  }

  protected plate(jeepneyId: string): string {
    return this.plates().get(jeepneyId) ?? 'Jeepney';
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [applications, gpsRequests, jeepneys] = await Promise.all([
        firstValueFrom(this.api.listApplications()),
        firstValueFrom(this.api.listGpsRequests()),
        firstValueFrom(this.api.listJeepneys()),
      ]);
      if (epoch !== this.loadEpoch) return;
      this.applications.set(applications);
      this.gpsRequests.set(gpsRequests);
      this.jeepneys.set(jeepneys);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'Your requests could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }
}
