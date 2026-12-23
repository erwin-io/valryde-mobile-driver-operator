import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit, type OnDestroy } from '@angular/core';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { FleetApiService } from '../core/fleet-api.service';
import { DriverLiveContext } from './driver-live-context';

@Component({
  standalone: true, selector: 'app-driver-events', providers: [DriverLiveContext],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonCard, IonCardContent, IonSpinner, DatePipe, RouterLink],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Route alerts</ion-title></ion-toolbar></ion-header>
    <ion-content class="page-content"><main class="page-stack">
      <h1>Current route compliance</h1>
      @if (loading()) { <p role="status"><ion-spinner name="crescent"/> Checking assignment…</p> }
      @else if (failed()) { <p role="status">Assignment unavailable.</p><ion-button (click)="load()">Try again</ion-button> }
      @else {
        <ion-card><ion-card-content><h2>{{ compliance() }}</h2>
        @if (live.ownPoint(); as point) { <p>GPS tracker fix: {{point.position.fixTime | date:'short'}}</p> }
        @else { <p>No fresh authorized tracker position. Do not infer compliance from a stale fix.</p> }
        </ion-card-content></ion-card>
        <p>Current compliance only; no driver event history is published for this screen.</p>
        <ion-button routerLink="/driver/map" expand="block">Open route map and sound controls</ion-button>
      }
    </main></ion-content>
  `,
  styles: `h1 {font-size:1.35rem;margin:0;} ion-card{margin:0;}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverEventsPage implements OnInit, OnDestroy {
  protected readonly live = inject(DriverLiveContext);
  private readonly api = inject(FleetApiService);
  private direction = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly compliance = computed(() => {
    const p = this.live.ownPoint();
    return !p || !this.direction() || p.directionId !== this.direction() ? 'Unknown' : p.routeCompliance === 'ON_ROUTE' ? 'On route' : p.routeCompliance === 'OFF_ROUTE' ? 'Off route' : 'Unknown';
  });
  private epoch = 0;
  private entered = false;
  ngOnInit(): void { void this.load(); }
  ionViewWillEnter(): void { if (this.entered) void this.load(); }
  ionViewWillLeave(): void { ++this.epoch; this.live.stop(); this.direction.set(null); }
  ngOnDestroy(): void { this.ionViewWillLeave(); }
  protected async load(): Promise<void> {
    const epoch = ++this.epoch; this.live.stop(); this.direction.set(null); this.loading.set(true); this.failed.set(false);
    try {
      const assignment = await firstValueFrom(this.api.currentAssignment());
      if (!assignment) return;
      const vehicle = (await firstValueFrom(this.api.listJeepneys())).find(j => j.id === assignment.jeepneyId);
      if (!vehicle) return;
      const route = await firstValueFrom(this.api.effectiveRoute(vehicle.id));
      if (epoch !== this.epoch) return;
      this.direction.set(route?.direction.status === 'ACTIVE' ? route.direction.id : null);
      this.live.start(assignment,vehicle);
    } catch { if (epoch === this.epoch) this.failed.set(true); }
    finally { this.entered = true; if (epoch === this.epoch) this.loading.set(false); }
  }
}
