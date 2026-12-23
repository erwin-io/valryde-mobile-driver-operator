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
import { FleetApiService } from "../../../core/fleet-api.service";
import { DriverLiveContext } from "../driver-live-context";
import { StaticRouteMapComponent, type MapVehicle } from "../static-route-map/static-route-map.component";
import { computed } from '@angular/core';

@Component({
  standalone: true, selector: 'app-driver-group',
  providers: [DriverLiveContext],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonItem, IonLabel, IonList, IonSelect, IonSelectOption, IonSpinner, StaticRouteMapComponent],
  templateUrl: './driver-group.page.html',
  styleUrl: "./driver-group.page.scss",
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
