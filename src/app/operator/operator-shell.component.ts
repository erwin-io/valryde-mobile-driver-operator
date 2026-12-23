import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTabBar } from '@ionic/angular/ion-tab-bar';
import { IonTabButton } from '@ionic/angular/ion-tab-button';
import { IonTabs } from '@ionic/angular/ion-tabs';
import { addIcons } from 'ionicons';
import { busOutline, documentTextOutline, gridOutline, mapOutline, personCircleOutline } from 'ionicons/icons';

@Component({
  selector: 'app-operator-shell',
  standalone: true,
  imports: [IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="dashboard" href="/operator/dashboard"><ion-icon name="grid-outline" /><ion-label>Dashboard</ion-label></ion-tab-button>
        <ion-tab-button tab="fleet" href="/operator/fleet"><ion-icon name="bus-outline" /><ion-label>Fleet</ion-label></ion-tab-button>
        <ion-tab-button tab="transits" href="/operator/transits"><ion-icon name="map-outline" /><ion-label>Transits</ion-label></ion-tab-button>
        <ion-tab-button tab="requests" href="/operator/requests"><ion-icon name="document-text-outline" /><ion-label>Requests</ion-label></ion-tab-button>
        <ion-tab-button tab="account" href="/operator/account"><ion-icon name="person-circle-outline" /><ion-label>Account</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  styles: `
    @media (max-width: 360px) {
      ion-tab-button { min-width: 0; --padding-start: 2px; --padding-end: 2px; }
      ion-label { font-size: 10px; white-space: nowrap; letter-spacing: 0; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorShellComponent {
  constructor() {
    addIcons({ busOutline, documentTextOutline, gridOutline, mapOutline, personCircleOutline });
  }
}
