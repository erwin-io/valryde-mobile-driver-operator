import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, DestroyRef, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonModal } from '@ionic/angular/ion-modal';
import { switchMap, timeout, type Subscription } from 'rxjs';

import { FleetApiService } from "../../../core/fleet-api.service";
import type { FleetGroup } from "../../../core/fleet.models";
import { scopedTracking, type TrackingView } from "../../../core/scoped-mobile-tracking";
import { TokenStoreService } from "../../../core/token-store.service";
import { environment } from "../../../../environments/environment";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";
import { StatusPillComponent } from "../../../shared/status-pill/status-pill.component";
import { OperatorTrackingService, type GroupJeepney } from "../operator-tracking.service";
import { OperatorGroupMapComponent, type GroupLiveVehicle } from "../operator-group-map/operator-group-map.component";

/** Only join GPS rows to server-authorized, currently selected fleet members. */
export function permittedGroupVehicles(members: readonly GroupJeepney[], view: TrackingView | null): GroupLiveVehicle[] {
  if (view?.status !== 'available') return [];
  const allowed = new Map(members.filter(v => v.status === 'ACTIVE').map(v => [v.jeepneyId,v]));
  return view.vehicles.flatMap(row => {
    const member = allowed.get(row.jeepneyId);
    return member ? [{...row,plateNo:member.plateNo,colorHex:member.colorHex}] : [];
  });
}

@Component({
  selector:'app-operator-group-live-page',
  standalone:true,
  imports:[DatePipe,RouterLink,IonBackButton,IonButton,IonButtons,IonContent,IonHeader,IonItem,IonLabel,IonList,
    IonSelect,IonSelectOption,IonSpinner,IonTitle,IonToolbar,IonModal,StatePanelComponent,StatusPillComponent,OperatorGroupMapComponent],
  templateUrl: './operator-group-live.page.html',
  styleUrl: "./operator-group-live.page.scss",
  changeDetection:ChangeDetectionStrategy.OnPush,
})
export class OperatorGroupLivePage {
  private readonly api=inject(FleetApiService);
  private readonly tracking=inject(OperatorTrackingService);
  private readonly http=inject(HttpClient);
  private readonly tokens=inject(TokenStoreService);
  private readonly route=inject(ActivatedRoute);
  private groupLoad?:Subscription;
  private lastToken=this.tokens.accessToken();
  protected readonly visible=signal(false);
  protected readonly groups=signal<FleetGroup[]>([]);
  protected readonly groupsLoading=signal(true);
  protected readonly groupsError=signal(false);
  protected readonly groupId=signal<string|null>(null);
  protected readonly members=signal<GroupJeepney[]>([]);
  protected readonly trackingView=signal<TrackingView|null>(null);
  protected readonly scopeState=signal<'loading'|'available'|'unavailable'|'scope-lost'>('loading');
  protected readonly selectedId=signal<string|null>(null);
  protected readonly selectedMember=computed(()=>this.members().find(member=>member.jeepneyId===this.selectedId()) ?? null);
  protected readonly liveVehicles=computed(()=>permittedGroupVehicles(this.members(),this.trackingView()));
  private readonly liveIndex=computed(()=>new Map(this.liveVehicles().map(v=>[v.jeepneyId,v])));
  private readonly refreshEpoch=signal(0);

  constructor() {
    effect(()=>{
      const token=this.tokens.accessToken();
      if(token!==this.lastToken){this.lastToken=token;untracked(()=>{if(this.visible())this.loadGroups();else this.clear();});}
    });
    effect(onCleanup=>{
      const groupId=this.groupId(),token=this.tokens.accessToken(),visible=this.visible();
      const version=this.refreshEpoch();
      const allowed=this.groups().some(g=>g.id===groupId && g.status==='ACTIVE');
      this.members.set([]);this.trackingView.set(null);this.scopeState.set('loading');this.selectedId.set(null);
      if(!visible||!token||!groupId||!allowed)return;
      const valid=()=>this.visible()&&this.groupId()===groupId&&this.tokens.accessToken()===token&&this.refreshEpoch()===version;
      const sub=this.tracking.groupMembers(groupId).pipe(switchMap(members=>{
        if(valid())this.members.set(members);
        const path=`${environment.apiBaseUrl}/tracking/groups/${encodeURIComponent(groupId)}/vehicles`;
        return scopedTracking(()=>this.http.get<unknown>(path),'fleet-group',groupId,environment.trackingPreviewWsEndpoint ? {
          endpoint:environment.trackingPreviewWsEndpoint,trustedPreviewOrigin:environment.trackingPreviewWsTrustedOrigin,
          apiBase:environment.apiBaseUrl,pageUrl:window.location.href,token:()=>this.tokens.accessToken(),
        }:undefined);
      })).subscribe({
        next:view=>{if(!valid())return;this.scopeState.set(view.status);this.trackingView.set(view);
          if(view.status!=='available')this.selectedId.set(null);
          if(view.status==='scope-lost')this.members.set([]);
        },
        error:()=>{if(!valid())return;this.members.set([]);this.trackingView.set(null);this.scopeState.set('unavailable');},
      });
      onCleanup(()=>sub.unsubscribe());
    });
    inject(DestroyRef).onDestroy(()=>this.ionViewWillLeave());
  }

  ionViewWillEnter():void {this.visible.set(true);this.loadGroups();}
  ionViewWillLeave():void {this.visible.set(false);this.clear();}
  private clear():void {
    this.refreshEpoch.update(x=>x+1);this.groupLoad?.unsubscribe();this.groups.set([]);this.groupId.set(null);this.members.set([]);
    this.trackingView.set(null);this.selectedId.set(null);this.scopeState.set('loading');
  }
  protected loadGroups():void {
    const previous=this.groupId() ?? this.route.snapshot.queryParamMap.get('groupId');
    this.clear();this.groupsLoading.set(true);this.groupsError.set(false);
    const token=this.tokens.accessToken();
    if(!token||!this.visible()){this.groupsLoading.set(false);this.groupsError.set(true);return;}
    this.groupLoad=this.api.listGroups().pipe(timeout(8000)).subscribe({
      next:groups=>{
        if(!this.visible()||token!==this.tokens.accessToken())return;
        const owned=groups.filter(g=>g.status==='ACTIVE'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(g.id));
        this.groups.set(owned);
        this.groupId.set(owned.some(g=>g.id===previous)?previous:owned[0]?.id??null);
        this.groupsLoading.set(false);this.refreshEpoch.update(x=>x+1);
      },
      error:()=>{if(this.visible()&&token===this.tokens.accessToken()){this.groupsLoading.set(false);this.groupsError.set(true);}},
    });
  }
  protected choose(value:unknown):void {
    if(typeof value!=='string'||!this.groups().some(g=>g.id===value)||value===this.groupId())return;
    this.refreshEpoch.update(x=>x+1);this.members.set([]);this.trackingView.set(null);this.selectedId.set(null);this.scopeState.set('loading');this.groupId.set(value);
  }
  protected liveFor(id:string){return this.liveIndex().get(id);}
  protected selectVehicle(id:string):void {if(this.members().some(member=>member.jeepneyId===id))this.selectedId.set(id);}
}
