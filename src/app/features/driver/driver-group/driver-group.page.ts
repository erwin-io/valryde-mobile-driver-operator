import { Component, ChangeDetectionStrategy, computed, effect, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { firstValueFrom } from 'rxjs';
import { FleetApiService } from "../../../core/fleet-api.service";
import { DriverLiveContext } from "../driver-live-context";
import { StaticRouteMapComponent, type MapVehicle } from "../static-route-map/static-route-map.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";
import { groupMemberDetails } from "./group-member-details";

@Component({
  standalone: true, selector: 'app-driver-group',
  providers: [DriverLiveContext],
  imports: [DatePipe, IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonButtons, IonItem, IonLabel, IonList,
    IonModal, IonSelect, IonSelectOption, IonSpinner, StaticRouteMapComponent, StatusPillComponent],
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
  protected readonly mapVehicles = computed<readonly MapVehicle[]>(() =>
    this.live.groupPoints().map(v => ({ id:v.jeepneyId, plate:v.plateNo, color:v.colorHex, own:v.own, ...v.position })));
  protected readonly details = computed(() =>
    groupMemberDetails(this.live.members(), this.live.groupPoints(), this.live.groupLastSeen()));
  protected readonly vehicles = computed(() => this.details().filter(member => member.memberType === 'JEEPNEY'));
  protected readonly drivers = computed(() => this.details().filter(member => member.memberType === 'DRIVER'));
  protected readonly selectedKey = signal<string | null>(null);
  protected readonly selectedMember = computed(() => this.details().find(member => member.key === this.selectedKey()) ?? null);

  constructor() {
    // A removed member (including a revoked scope) must not leave a stale modal open.
    effect(() => { if (this.selectedKey() && !this.selectedMember()) this.selectedKey.set(null); });
  }

  protected selectMember(key: string): void {
    if (this.details().some(member => member.key === key)) this.selectedKey.set(key);
  }

  protected chooseGroup(groupId: string): void {
    if (groupId === this.live.groupId()) return;
    this.selectedKey.set(null);
    void this.live.chooseGroup(groupId);
  }

  ngOnInit(): void { void this.load(); }
  ionViewWillEnter(): void { if (this.entered) void this.load(); }
  ionViewWillLeave(): void { this.entered = true; ++this.epoch; this.selectedKey.set(null); this.live.stop(); }
  ngOnDestroy(): void { this.ionViewWillLeave(); }
  protected async load(): Promise<void> {
    const epoch = ++this.epoch;
    this.selectedKey.set(null); this.live.stop(); this.loading.set(true); this.failed.set(false);
    try {
      const assignment = await firstValueFrom(this.api.currentAssignment());
      const vehicle = assignment ? (await firstValueFrom(this.api.listJeepneys())).find(j => j.id === assignment.jeepneyId) ?? null : null;
      if (epoch === this.epoch) this.live.start(assignment, vehicle, true);
    } catch { if (epoch === this.epoch) this.failed.set(true); }
    finally { this.entered = true; if (epoch === this.epoch) this.loading.set(false); }
  }
}
