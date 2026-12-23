import { Component, ChangeDetectionStrategy, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonButton } from '@ionic/angular/ion-button';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { firstValueFrom } from 'rxjs';
import { FleetApiService } from '../core/fleet-api.service';
import { DriverLiveContext } from './driver-live-context';
import { StaticRouteMapComponent, type MapVehicle } from './static-route-map.component';
import { computed } from '@angular/core';

@Component({
  standalone: true, selector: 'app-driver-group',
  providers: [DriverLiveContext],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonItem, IonLabel, IonList, IonSelect, IonSelectOption, IonSpinner, StaticRouteMapComponent],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>My group</ion-title></ion-toolbar></ion-header>
    <ion-content class="page-content"><main class="page-stack">
      <h1>Group tracking</h1>
      @if (loading() || live.groupsLoading()) { <p role="status"><ion-spinner name="crescent"/> Loading group…</p> }
      @if (failed() || live.groupError()) { <p role="status">Group tracking is unavailable or access has changed.</p><ion-button (click)="load()">Try again</ion-button> }
      @else if (!loading() && !live.groupsLoading() && !live.groups().length) { <p>No verified active group membership is available.</p> }
      @if (live.groups().length) {
        <ion-item><ion-select label="Fleet group" [value]="live.groupId()" (ionChange)="live.chooseGroup($event.detail.value)">
          @for (g of live.groups(); track g.id) { <ion-select-option [value]="g.id">{{ g.name }}</ion-select-option> }
        </ion-select></ion-item>
        <p>{{ live.groupPoints().length }} vehicles with fresh GPS positions</p>
        <app-static-route-map [coordinates]="[]" routeColor="#147D75" originName="Fleet group" destinationName="Live vehicles" [vehicles]="mapVehicles()"/>
        @if (live.group()?.status !== 'available') { <p role="status">Live location unavailable. Membership details remain below.</p> }
        <ion-list>
          @for (m of live.members(); track m.memberType === 'JEEPNEY' ? m.jeepneyId : m.driverId) {
            @if (m.memberType === 'DRIVER') { <ion-item><ion-label>{{m.displayName}}<p>Driver • {{m.status}}</p></ion-label></ion-item> }
            @else { <ion-item><span slot="start" class="swatch" [style.background]="m.colorHex"></span><ion-label>{{m.plateNo}}<p>{{m.status}} • {{fresh(m.jeepneyId) ? 'Fresh GPS' : 'No fresh GPS'}}</p></ion-label></ion-item> }
          }
        </ion-list>
      }
    </main></ion-content>
  `,
  styles: `h1 { margin:0; font-size:1.35rem; } p {margin:0;} .swatch { width:1rem;height:1rem;border-radius:50%;border:1px solid var(--vr-color-border); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverGroupPage implements OnInit, OnDestroy {
  protected readonly live = inject(DriverLiveContext);
  private readonly api = inject(FleetApiService);
  private epoch = 0;
  private entered = false;
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly mapVehicles = computed<readonly MapVehicle[]>(() => this.live.groupPoints().map(v => ({ id:v.jeepneyId,plate:v.plateNo,color:v.colorHex,own:v.own,...v.position })));
  protected fresh(id: string): boolean { return this.live.groupPoints().some(v => v.jeepneyId === id); }
  ngOnInit(): void { void this.load(); }
  ionViewWillEnter(): void { if (this.entered) void this.load(); }
  ionViewWillLeave(): void { ++this.epoch; this.live.stop(); }
  ngOnDestroy(): void { this.ionViewWillLeave(); }
  protected async load(): Promise<void> {
    const epoch = ++this.epoch;
    this.live.stop(); this.loading.set(true); this.failed.set(false);
    try {
      const assignment = await firstValueFrom(this.api.currentAssignment());
      const vehicle = assignment ? (await firstValueFrom(this.api.listJeepneys())).find(j => j.id === assignment.jeepneyId) ?? null : null;
      if (epoch === this.epoch) this.live.start(assignment, vehicle, true);
    } catch { if (epoch === this.epoch) this.failed.set(true); }
    finally { this.entered = true; if (epoch === this.epoch) this.loading.set(false); }
  }
}
