import { HttpClient } from '@angular/common/http';
import { TokenStoreService } from '../core/token-store.service';
import { environment } from '../../environments/environment';
import { scopedTracking, type TrackingView } from '../core/scoped-mobile-tracking';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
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
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from '../core/api-error';
import { FleetApiService } from '../core/fleet-api.service';
import type { DriverDirectoryEntry, FleetGroup, Jeepney, GroupMember, GroupDriverMember, GroupJeepneyMember } from '../core/fleet.models';
import { statusLabel, statusTone } from '../shared/fleet-status';
import { StatePanelComponent } from '../shared/state-panel.component';
import { StatusPillComponent } from '../shared/status-pill.component';

@Component({
  selector: 'app-group-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    IonAlert,
    IonModal,
    IonSearchbar,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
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
        <ion-buttons slot="start"><ion-back-button defaultHref="/operator/fleet/groups" /></ion-buttons>
        <ion-title>{{ group()?.name ?? 'Group' }}</ion-title>
        @if (group()) {
          <ion-buttons slot="end"><ion-button [routerLink]="['/operator/fleet/groups', groupId, 'edit']">Edit</ion-button></ion-buttons>
        }
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <main class="page-stack">
        @if (loading()) {
          <p role="status"><ion-spinner name="crescent" /> Loading group…</p>
        } @else if (error()) {
          <app-state-panel panelId="group-error" icon="cloud-offline-outline" title="Group unavailable" [message]="error()!" actionLabel="Try again" (action)="load()" />
        } @else if (!group()) {
          <app-state-panel panelId="group-missing" icon="people-outline" title="Group not available" message="It does not exist or is not one of your groups." />
        } @else {
          @let g = group()!;
          <ion-list inset="true">
            <ion-item>
              <ion-label><p>Group</p><h2>{{ g.name }}</h2></ion-label>
              <app-status-pill slot="end" [tone]="tone(g.status)">{{ label(g.status) }}</app-status-pill>
            </ion-item>
            @if (g.description) {
              <ion-item><ion-label class="ion-text-wrap"><p>Description</p><h2>{{ g.description }}</h2></ion-label></ion-item>
            }
          </ion-list>
          @if (group()?.status === 'ACTIVE') { <ion-button expand="block" fill="outline" [routerLink]="['/operator/fleet/live']" [queryParams]="{groupId: groupId}">View group map</ion-button> }
          @if (tracking(); as live) { <p role="status">{{ live.status === 'available' ? live.vehicles.length + ' current group jeepneys' : 'Live tracking unavailable' }}</p> }
          <section aria-labelledby="members-heading">
            <h2 id="members-heading" class="section-heading">Members</h2>
            <p class="supporting-text">Manage the drivers and vehicles assigned to this group. Removing a member does not delete their account or vehicle.</p>
            @if (membersLoading()) {
              <p role="status"><ion-spinner name="crescent" /> Loading group members…</p>
            } @else if (membersError()) {
              <app-state-panel panelId="group-members-error" icon="lock-closed-outline" title="Member controls unavailable" [message]="membersError()!" actionLabel="Try again" (action)="loadMemberOptions()" />
            } @else {
              @if (memberMessage()) { <ion-note color="success" role="status">{{ memberMessage() }}</ion-note> }
              @if (memberActionError()) { <ion-note color="danger" role="alert">{{ memberActionError() }}</ion-note> }

              <ion-toolbar>
                <ion-title size="small">Drivers ({{ driverMembers().length }})</ion-title>
                <ion-buttons slot="end"><ion-button [disabled]="addingId() !== null" (click)="openPicker('DRIVER')">Add</ion-button></ion-buttons>
              </ion-toolbar>
              @if (driverMembers().length) {
                <ion-list inset="true">
                  @for (member of driverMembers(); track member.driverId) {
                    <ion-item>
                      <ion-label class="ion-text-wrap"><h3>{{ member.displayName }}</h3><p>{{ member.status === "DISABLED" ? "Disabled" : label($any(member.status)) }}</p></ion-label>
                      <ion-button slot="end" color="danger" fill="clear" [disabled]="addingId() !== null" (click)="requestRemoval(member)">Remove</ion-button>
                    </ion-item>
                  }
                </ion-list>
              } @else {
                <p class="supporting-text">No drivers in this group yet.</p>
              }

              <ion-toolbar>
                <ion-title size="small">Jeepneys ({{ jeepneyMembers().length }})</ion-title>
                <ion-buttons slot="end"><ion-button [disabled]="addingId() !== null" (click)="openPicker('JEEPNEY')">Add</ion-button></ion-buttons>
              </ion-toolbar>
              @if (jeepneyMembers().length) {
                <ion-list inset="true">
                  @for (member of jeepneyMembers(); track member.jeepneyId) {
                    <ion-item>
                      <span class="swatch" slot="start" [style.background]="member.colorHex" aria-hidden="true"></span>
                      <ion-label class="ion-text-wrap"><h3>{{ member.plateNo }}</h3><p>{{ label(member.status) }}</p></ion-label>
                      <ion-button slot="end" color="danger" fill="clear" [disabled]="addingId() !== null" (click)="requestRemoval(member)">Remove</ion-button>
                    </ion-item>
                  }
                </ion-list>
              } @else {
                <p class="supporting-text">No jeepneys in this group yet.</p>
              }
            }
          </section>
        }
      </main>
      <ion-modal [isOpen]="picker() !== null" [canDismiss]="canDismissPicker" (didDismiss)="picker.set(null)">
        <ng-template>
          <ion-header><ion-toolbar>
            <ion-title>{{ picker() === 'DRIVER' ? 'Add drivers' : 'Add jeepneys' }}</ion-title>
            <ion-buttons slot="end"><ion-button [disabled]="addingId() !== null" (click)="picker.set(null)">Done</ion-button></ion-buttons>
          </ion-toolbar><ion-toolbar>
            <ion-searchbar aria-label="Search available members" placeholder="Search available members" [value]="memberQuery()" (ionInput)="memberQuery.set($any($event).detail.value ?? '')" />
          </ion-toolbar></ion-header>
          <ion-content class="page-content">
            <main class="page-stack">
              @if (membersLoading()) { <p role="status"><ion-spinner name="crescent" /> Refreshing members…</p> }
              @if (memberMessage()) { <ion-note color="success" role="status">{{ memberMessage() }}</ion-note> }
              @if (memberActionError()) { <ion-note color="danger" role="alert">{{ memberActionError() }}</ion-note> }
              @if (membersError()) {
                <app-state-panel panelId="group-picker-error" icon="cloud-offline-outline" title="Member options unavailable" [message]="membersError()!" actionLabel="Try again" (action)="loadMemberOptions()" />
              } @else if (!membersLoading()) {
                @if (picker() === 'DRIVER') {
                  <ion-list inset="true">
                    @for (driver of visibleDrivers(); track driver.driverId) {
                      <ion-item><ion-label class="ion-text-wrap"><h3>{{ driver.displayName }}</h3><p>{{ driver.email }}</p></ion-label>
                        <ion-button slot="end" fill="outline" [disabled]="addingId() !== null" (click)="addDriver(driver)">Add</ion-button>
                      </ion-item>
                    } @empty { <ion-item><ion-label class="ion-text-wrap">No eligible drivers match. Link a verified driver from the Drivers page first.</ion-label></ion-item> }
                  </ion-list>
                } @else {
                  <ion-list inset="true">
                    @for (jeepney of visibleJeepneys(); track jeepney.id) {
                      <ion-item><span class="swatch" slot="start" [style.background]="jeepney.colorHex" aria-hidden="true"></span>
                        <ion-label class="ion-text-wrap"><h3>{{ jeepney.plateNo }}</h3><p>{{ label(jeepney.status) }}</p></ion-label>
                        <ion-button slot="end" fill="outline" [disabled]="addingId() !== null" (click)="addJeepney(jeepney)">Add</ion-button>
                      </ion-item>
                    } @empty { <ion-item><ion-label class="ion-text-wrap">No available jeepneys match.</ion-label></ion-item> }
                  </ion-list>
                }
              }
            </main>
          </ion-content>
        </ng-template>
      </ion-modal>
      <ion-alert [isOpen]="removal() !== null" header="Remove member?"
        [message]="removalMessage()" [buttons]="removalButtons" (didDismiss)="removal.set(null)" />
    </ion-content>
  `,
  styles: `
    .swatch { border: 1px solid var(--vr-color-border); border-radius: 50%; height: 1.5rem; width: 1.5rem; flex: none; }
    ion-button { min-height: 44px; }
    section > ion-toolbar { --background: transparent; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupDetailPage {
  private readonly api = inject(FleetApiService);
  private entered = false;
  private loadEpoch = 0;
  private membersEpoch = 0;
  protected readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly group = signal<FleetGroup | null>(null);
  protected readonly drivers = signal<DriverDirectoryEntry[]>([]);
  protected readonly jeepneys = signal<Jeepney[]>([]);
  protected readonly membersLoading = signal(false);
  protected readonly membersError = signal<string | null>(null);
  protected readonly memberMessage = signal<string | null>(null);
  protected readonly memberActionError = signal<string | null>(null);
  protected readonly addingId = signal<string | null>(null);
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;
  protected readonly members = signal<GroupMember[]>([]);
  protected readonly driverMembers = computed(() => this.members().filter((member): member is GroupDriverMember => member.memberType === 'DRIVER'));
  protected readonly jeepneyMembers = computed(() => this.members().filter((member): member is GroupJeepneyMember => member.memberType === 'JEEPNEY'));
  protected readonly availableDrivers = computed(() => {
    const ids = new Set(this.driverMembers().map(m => m.driverId));
    return this.drivers().filter(driver => !ids.has(driver.driverId) && !driver.groupIds.includes(this.groupId) &&
      driver.status === 'ACTIVE' && driver.userStatus === 'ACTIVE' && driver.emailVerified);
  });
  protected readonly availableJeepneys = computed(() => {
    const ids = new Set(this.jeepneyMembers().map(m => m.jeepneyId));
    return this.jeepneys().filter(j => !ids.has(j.id));
  });
  protected readonly picker = signal<'DRIVER' | 'JEEPNEY' | null>(null);
  protected readonly memberQuery = signal('');
  protected readonly visibleDrivers = computed(() => {
    const q = this.memberQuery().trim().toLowerCase();
    return this.availableDrivers().filter(d => !q || `${d.displayName} ${d.email}`.toLowerCase().includes(q));
  });
  protected readonly visibleJeepneys = computed(() => {
    const q = this.memberQuery().trim().toLowerCase();
    return this.availableJeepneys().filter(j => !q || j.plateNo.toLowerCase().includes(q));
  });
  protected readonly canDismissPicker = async () => this.addingId() === null;
  protected readonly removal = signal<GroupMember | null>(null);
  protected readonly removalMessage = computed(() => {
    const member = this.removal();
    return member ? `Remove ${member.memberType === 'DRIVER' ? member.displayName : member.plateNo} from this group? Vehicle route inheritance may change when a jeepney is removed.` : '';
  });
  protected readonly removalButtons = [
    { text: 'Cancel', role: 'cancel' },
    { text: 'Remove', role: 'destructive', handler: () => { const member = this.removal(); if (member) void this.removeMember(member); } },
  ];

  protected readonly tracking = signal<TrackingView | null>(null);
  private readonly trackingVisible = signal(true);

  constructor() {
    const http = inject(HttpClient, { optional: true });
    const tokens = inject(TokenStoreService, { optional: true });
    effect(onCleanup => {
      const group = this.group();
      this.tracking.set(null);
      if (!http || !tokens?.accessToken() || !this.trackingVisible() || !group || group.status !== 'ACTIVE') return;
      const path = `${environment.apiBaseUrl}/tracking/groups/${encodeURIComponent(this.groupId)}/vehicles`;
      const subscription = scopedTracking(() => http.get<unknown>(path), 'fleet-group', this.groupId, environment.trackingPreviewWsEndpoint ? {
        endpoint: environment.trackingPreviewWsEndpoint, trustedPreviewOrigin: environment.trackingPreviewWsTrustedOrigin, apiBase: environment.apiBaseUrl,
        pageUrl: window.location.href, token: () => tokens.accessToken(),
      } : undefined)
        .subscribe(result => this.tracking.set(result));
      onCleanup(() => subscription.unsubscribe());
    });
    void this.load();
  }

  ionViewWillLeave(): void { this.trackingVisible.set(false); }

  ionViewWillEnter(): void {
    this.trackingVisible.set(true);
    if (this.entered) void this.load();
    this.entered = true;
  }

  protected async load(): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const group = (await firstValueFrom(this.api.listGroups())).find((g) => g.id === this.groupId) ?? null;
      if (epoch !== this.loadEpoch) return;
      this.group.set(group);
      if (group) void this.loadMemberOptions();
    } catch (error: unknown) {
      if (epoch !== this.loadEpoch) return;
      this.error.set(apiErrorMessage(error, 'This group could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }

  protected async loadMemberOptions(): Promise<void> {
    const epoch = ++this.membersEpoch;
    this.membersLoading.set(true);
    this.membersError.set(null);
    try {
      const [drivers, jeepneys, members] = await Promise.all([
        this.readDrivers(),
        firstValueFrom(this.api.listJeepneys()),
        this.readMembers(),
      ]);
      if (epoch !== this.membersEpoch) return;
      this.drivers.set(drivers);
      this.members.set(members);
      this.jeepneys.set(jeepneys);
    } catch (error: unknown) {
      if (epoch !== this.membersEpoch) return;
      this.membersError.set(apiErrorMessage(error, 'Group member controls could not be loaded.'));
    } finally {
      if (epoch === this.membersEpoch) this.membersLoading.set(false);
    }
  }

  protected async addDriver(driver: DriverDirectoryEntry): Promise<void> {
    if (this.addingId() || this.membersLoading() || this.membersError() || !this.availableDrivers().some(d => d.driverId === driver.driverId)) return;
    this.addingId.set(driver.driverId);
    this.memberActionError.set(null);
    this.memberMessage.set(null);
    try {
      await firstValueFrom(this.api.addDriverToGroup(this.groupId, driver.driverId));
      this.memberMessage.set(`${driver.displayName} was added. Group memberships were refreshed.`);
      await this.loadMemberOptions();
    } catch (error: unknown) {
      this.memberActionError.set(apiErrorMessage(error, 'The Driver could not be added to this group.'));
    } finally {
      this.addingId.set(null);
    }
  }

  protected async addJeepney(jeepney: Jeepney): Promise<void> {
    if (this.addingId() || this.membersLoading() || this.membersError() || !this.availableJeepneys().some(j => j.id === jeepney.id)) return;
    this.addingId.set(jeepney.id);
    this.memberActionError.set(null);
    this.memberMessage.set(null);
    try {
      await firstValueFrom(this.api.addJeepneyToGroup(this.groupId, jeepney.id));
      this.memberMessage.set(`${jeepney.plateNo} was added to this group.`);
      await this.loadMemberOptions();
    } catch (error: unknown) {
      this.memberActionError.set(apiErrorMessage(error, 'The jeepney could not be added to this group.'));
    } finally {
      this.addingId.set(null);
    }
  }
  protected openPicker(kind: 'DRIVER' | 'JEEPNEY'): void {
    this.memberQuery.set('');
    this.memberActionError.set(null);
    this.memberMessage.set(null);
    this.picker.set(kind);
  }

  protected requestRemoval(member: GroupMember): void { this.removal.set(member); }

  protected async removeMember(member: GroupMember): Promise<void> {
    if (this.addingId() || this.membersLoading() || this.membersError()) return;
    const id = member.memberType === 'DRIVER' ? member.driverId : member.jeepneyId;
    if (!this.members().some(m => m.memberType === member.memberType &&
      (m.memberType === 'DRIVER' ? m.driverId : m.jeepneyId) === id)) return;
    this.addingId.set(id);
    this.memberActionError.set(null);
    this.memberMessage.set(null);
    try {
      await firstValueFrom(member.memberType === 'DRIVER'
        ? this.api.removeDriverFromGroup(this.groupId, id)
        : this.api.removeJeepneyFromGroup(this.groupId, id));
      this.memberMessage.set(`${member.memberType === 'DRIVER' ? member.displayName : member.plateNo} was removed from this group.`);
      await this.loadMemberOptions();
    } catch (error: unknown) {
      this.memberActionError.set(apiErrorMessage(error, 'The member could not be removed.'));
    } finally {
      this.addingId.set(null);
    }
  }

  // Server pagination prevents silently displaying the first page as the whole group.
  // Guard against inconsistent pagination; never enable mutations on a partial read.
  private async readMembers(): Promise<GroupMember[]> {
    const result = new Map<string, GroupMember>();
    for (let page = 1; page <= 100; page++) {
      const { members, pagination } = await firstValueFrom(this.api.listGroupMembers(this.groupId, { page, pageSize: 100 }));
      for (const m of members) result.set(m.memberType === 'DRIVER' ? `d:${m.driverId}` : `j:${m.jeepneyId}`, m);
      if (pagination.page !== page) throw new Error('Unexpected member pagination');
      if (pagination.totalPages <= page) return [...result.values()];
    }
    throw new Error('Group membership exceeds the current mobile listing limit');
  }

  private async readDrivers(): Promise<DriverDirectoryEntry[]> {
    const result = new Map<string, DriverDirectoryEntry>();
    for (let page = 1; page <= 100; page++) {
      const { drivers, pagination } = await firstValueFrom(this.api.listDrivers({ status: 'ACTIVE', page, pageSize: 100 }));
      for (const d of drivers) result.set(d.driverId, d);
      if (pagination.page !== page) throw new Error('Unexpected driver pagination');
      if (pagination.totalPages <= page) return [...result.values()];
    }
    throw new Error('Driver directory exceeds the current mobile listing limit');
  }

}
