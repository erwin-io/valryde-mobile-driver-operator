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

import { FleetApiService } from '../core/fleet-api.service';
import type { FleetGroup } from '../core/fleet.models';
import { scopedTracking, type TrackingView } from '../core/scoped-mobile-tracking';
import { TokenStoreService } from '../core/token-store.service';
import { environment } from '../../environments/environment';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';
import { OperatorTrackingService, type GroupJeepney } from './operator-tracking.service';
import { OperatorGroupMapComponent, type GroupLiveVehicle } from './operator-group-map.component';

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
  template:`
    <ion-header><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/operator/dashboard" /></ion-buttons>
      <ion-title>Group live map</ion-title>
    </ion-toolbar></ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        <section class="section-bar">
          <h1>Live tracking</h1>
          <ion-button fill="outline" [disabled]="groupsLoading()" (click)="loadGroups()">Refresh</ion-button>
        </section>
        @if (groupsLoading()) {
          <p role="status"><ion-spinner name="crescent" /> Loading your groups…</p>
        } @else if (groupsError()) {
          <app-state-panel panelId="live-groups-error" icon="cloud-offline-outline" title="Fleet groups unavailable" message="Your permitted fleet groups could not be loaded." actionLabel="Try again" (action)="loadGroups()" />
        } @else if (!groups().length) {
          <app-state-panel panelId="live-groups-empty" icon="people-outline" title="No active groups" message="Create or activate an owned fleet group before opening its live map." />
          <ion-button routerLink="/operator/fleet/groups" fill="outline" expand="block">Manage groups</ion-button>
        } @else {
          <ion-list inset="true" class="group-select"><ion-item>
            <ion-select label="Fleet group" labelPlacement="stacked" interface="action-sheet"
              placeholder="Choose a group" [value]="groupId()" (ionChange)="choose($event.detail.value)">
              @for (group of groups();track group.id) {<ion-select-option [value]="group.id">{{group.name}}</ion-select-option>}
            </ion-select>
          </ion-item></ion-list>
          @if (!groupId()) {
            <p class="supporting-text">Choose an active group to view its current positions.</p>
          } @else if (scopeState() === 'loading') {
            <p role="status"><ion-spinner name="crescent" /> Connecting to selected group…</p>
          } @else if (scopeState() === 'unavailable' || scopeState() === 'scope-lost') {
            <app-state-panel panelId="live-scope-error" icon="lock-closed-outline"
              [title]="scopeState() === 'scope-lost' ? 'Group access unavailable' : 'Tracking unavailable'"
              message="No current position is shown when the scope or tracking feed is unavailable." actionLabel="Try again" (action)="loadGroups()" />
          } @else if (visible() && groupId()) {
            <p class="live-note"><strong>{{liveVehicles().length}}</strong> current of <strong>{{members().length}}</strong> group vehicles</p>
            <app-operator-group-map [vehicles]="liveVehicles()" (markerSelected)="selectVehicle($event)" />
            <p class="supporting-text note">Markers are the latest reported positions, not phone GPS or predictions. Red ring = off route. Missing fixes do not imply offline status.</p>
            <section>
              <h2 class="section-heading">Group vehicles</h2>
              @if (members().length) {
                <ion-list inset="true" class="member-list">
                  @for (member of members(); track member.jeepneyId) {
                    @let vehicle = liveFor(member.jeepneyId);
                    <ion-item button="true" detail="true" (click)="selectVehicle(member.jeepneyId)">
                      <span class="swatch" slot="start" [style.background]="member.colorHex" aria-hidden="true"></span>
                      <ion-label class="ion-text-wrap"><h3>{{member.plateNo}}</h3>
                        <p>{{vehicle ? ('Fix: ' + (vehicle.position.fixTime | date:'h:mm:ss a')) : 'No current position'}}</p>
                      </ion-label>
                      <app-status-pill slot="end" [tone]="vehicle?.routeCompliance === 'OFF_ROUTE' ? 'warning' : vehicle ? 'success' : 'unknown'">
                        {{vehicle?.routeCompliance === 'OFF_ROUTE' ? 'Off route' : vehicle ? 'Current' : 'Unknown'}}
                      </app-status-pill>
                    </ion-item>
                  }
                </ion-list>
              } @else {
                <app-state-panel panelId="live-group-empty" icon="bus-outline" title="No group vehicles" message="This group does not currently have any permitted jeepney members." />
              }
            </section>
          }
        }
      </main>
      <ion-modal [isOpen]="selectedMember() !== null" [initialBreakpoint]="0.48" [breakpoints]="[0,0.48,0.85]" (didDismiss)="selectedId.set(null)">
        <ng-template>
          <ion-header><ion-toolbar><ion-title>Vehicle details</ion-title><ion-buttons slot="end"><ion-button (click)="selectedId.set(null)">Close</ion-button></ion-buttons></ion-toolbar></ion-header>
          <ion-content>
            @if (selectedMember(); as member) {
              @let vehicle = liveFor(member.jeepneyId);
              <section class="page-stack">
                <h2>{{member.plateNo}}</h2>
                <p>Registration: {{member.status}}</p>
                @if (vehicle) {
                  <app-status-pill [tone]="vehicle.routeCompliance === 'OFF_ROUTE' ? 'warning' : 'success'">Current fix</app-status-pill>
                  <p>Route status: {{vehicle.routeCompliance === 'ON_ROUTE' ? 'On route' : vehicle.routeCompliance === 'OFF_ROUTE' ? 'Off route' : 'Unknown'}}</p>
                  <p>Heading: {{vehicle.position.heading}}°</p>
                  <p>Last fix: {{vehicle.position.fixTime | date:'MMM d, h:mm:ss a'}}</p>
                } @else { <p>No current position is available.</p> }
                <ion-button fill="outline" [routerLink]="['/operator/fleet/jeepneys',member.jeepneyId]" (click)="selectedId.set(null)">Vehicle details</ion-button>
              </section>
            }
          </ion-content>
        </ng-template>
      </ion-modal>
    </ion-content>
  `,
  styles:`
    .section-bar{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
    h1{font-size:1.35rem;font-weight:750;margin:0}
    ion-button{min-height:44px;text-transform:none}
    ion-spinner{height:1rem;width:1rem;vertical-align:middle}
    ion-list{margin:0;border:1px solid var(--vr-color-border);border-radius:var(--vr-radius-md);overflow:hidden}
    ion-item{--min-height:60px}
    .member-list{margin-top:.75rem}.note{margin:0}
    .swatch{width:1.1rem;height:1.1rem;border-radius:50%;border:1px solid var(--vr-color-border);flex-shrink:0}
    .live-note{font-size:.85rem;margin:0;color:var(--vr-color-text-muted)}
    ion-modal section{gap:.5rem}
    ion-modal section p,ion-modal section h2{margin:0}
  `,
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
