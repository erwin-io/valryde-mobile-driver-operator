import { computed, effect, inject, Injectable, signal, untracked, DestroyRef } from '@angular/core';
import { type Subscription } from 'rxjs';
import { SessionService } from "../../core/session.service";
import type { DriverAssignment, Jeepney, FleetGroup } from "../../core/fleet.models";
import { DriverTrackingService, groupVehicles, updateLastSeen, type GroupMember } from './driver-tracking.service';
import type { TrackingView } from "../../core/scoped-mobile-tracking";

@Injectable()
export class DriverLiveContext {
  private readonly api = inject(DriverTrackingService, { optional: true });
  private readonly session = inject(SessionService, { optional: true });
  private ownSub?: Subscription;
  private groupSub?: Subscription;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private epoch = 0;
  private groupEpoch = 0;
  private assignment: DriverAssignment | null = null;
  private vehicle: Jeepney | null = null;
  private active = false;
  private wantGroups = false;
  readonly own = signal<TrackingView | null>(null);
  readonly groups = signal<FleetGroup[]>([]);
  readonly groupId = signal<string | null>(null);
  readonly members = signal<GroupMember[]>([]);
  readonly group = signal<TrackingView | null>(null);
  readonly groupLastSeen = signal<ReadonlyMap<string, string>>(new Map());
  readonly groupError = signal(false);
  readonly groupsLoading = signal(false);
  readonly groupPoints = computed(() => groupVehicles(this.members(), this.group(), this.vehicle?.id ?? null));
  readonly ownPoint = computed(() => {
    const own = this.own();
    if (own?.status === 'scope-lost') return null;
    const self = own?.status === 'available' ? own.vehicles[0] : undefined;
    const group = this.groupPoints().find(p => p.own);
    if (self && group) return Date.parse(self.position.fixTime) >= Date.parse(group.position.fixTime) ? self : group;
    return self ?? group ?? null;
  });

  constructor() {
    const visibility = () => { if (document.hidden) this.disconnect(); else if (this.active) void this.connect(); };
    document.addEventListener('visibilitychange', visibility);
    inject(DestroyRef).onDestroy(() => { document.removeEventListener('visibilitychange', visibility); this.stop(); });
    effect(() => {
      if (this.session && this.session.activeRole() !== 'DRIVER') untracked(() => this.stop());
    });
  }

  start(assignment: DriverAssignment | null, vehicle: Jeepney | null, groups = false): void {
    this.stop(); this.assignment = assignment; this.vehicle = vehicle; this.wantGroups = groups; this.active = true;
    if (!document.hidden) void this.connect();
  }

  stop(): void { this.active = false; this.disconnect(); this.assignment = null; this.vehicle = null; }

  private disconnect(): void {
    ++this.epoch; ++this.groupEpoch; this.ownSub?.unsubscribe(); this.groupSub?.unsubscribe(); clearInterval(this.refreshTimer);
    this.own.set(null); this.group.set(null); this.groupLastSeen.set(new Map()); this.members.set([]); this.groups.set([]); this.groupId.set(null);
    this.groupsLoading.set(false); this.groupError.set(false);
  }

  private async connect(): Promise<void> {
    this.disconnect();
    if (!this.api || !this.active || (this.session && this.session.activeRole() !== 'DRIVER')) return;
    const epoch = this.epoch;
    if (this.vehicle?.status === 'ACTIVE') this.ownSub = this.api.own(this.vehicle.id).subscribe(view => {
      this.own.set(view);
      if (view.status === 'scope-lost') {
        this.vehicle = null; this.groupSub?.unsubscribe(); clearInterval(this.refreshTimer);
        ++this.epoch; ++this.groupEpoch; this.group.set(null); this.groupLastSeen.set(new Map());
        this.members.set([]); this.groups.set([]); this.groupId.set(null); this.groupsLoading.set(false); this.groupError.set(true);
      }
    });
    if (!this.wantGroups || epoch !== this.epoch) return;
    this.groupsLoading.set(true);
    try {
      const groups = await this.api.permittedGroups(this.assignment, this.vehicle?.operatorId ?? null);
      if (epoch !== this.epoch) return;
      this.groups.set(groups);
      if (groups[0]) void this.chooseGroup(groups[0].id);
    } catch { if (epoch === this.epoch) this.groupError.set(true); }
    finally { if (epoch === this.epoch) this.groupsLoading.set(false); }
  }

  async chooseGroup(groupId: string): Promise<void> {
    if (!this.api || !this.active || !this.groups().some(g => g.id === groupId)) return;
    const epoch = ++this.groupEpoch;
    this.groupSub?.unsubscribe(); clearInterval(this.refreshTimer); this.group.set(null); this.groupLastSeen.set(new Map()); this.members.set([]);
    this.groupId.set(groupId); this.groupError.set(false); this.groupsLoading.set(true);
    let reloading = false;
    const reload = async () => {
      if (reloading || epoch !== this.groupEpoch) return false;
      reloading = true;
      try {
        const members = await this.api!.members(groupId);
        if (epoch !== this.groupEpoch) return false;
        if (this.session?.user()?.roles.includes('OPERATOR') && !members.some(m => m.memberType === 'DRIVER' &&
          m.driverId === this.assignment?.driverId && m.status === 'ACTIVE')) throw new Error('Group membership lost');
        this.members.set(members);
        this.groupLastSeen.update(previous => updateLastSeen(members, this.groupPoints(), previous, true));
        return true;
      } catch {
        if (epoch === this.groupEpoch) {
          this.members.set([]); this.group.set(null); this.groupLastSeen.set(new Map()); this.groupSub?.unsubscribe(); clearInterval(this.refreshTimer);
          ++this.groupEpoch; this.groupError.set(true); this.groupsLoading.set(false);
        }
        return false;
      } finally { reloading = false; if (epoch === this.groupEpoch) this.groupsLoading.set(false); }
    };
    if (!await reload() || epoch !== this.groupEpoch) return;
    this.groupSub = this.api.group(groupId).subscribe(view => {
      if (epoch !== this.groupEpoch) return;
      this.group.set(view);
      if (view.status === 'scope-lost') {
        ++this.groupEpoch; this.members.set([]); this.groupLastSeen.set(new Map());
        clearInterval(this.refreshTimer); this.groupError.set(true); this.groupsLoading.set(false);
      } else {
        this.groupLastSeen.update(previous => updateLastSeen(this.members(), this.groupPoints(), previous));
      }
    });
    if (epoch === this.groupEpoch) this.refreshTimer = setInterval(() => void reload(), 30_000);
  }
}
