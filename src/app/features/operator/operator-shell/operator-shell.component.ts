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
  templateUrl: './operator-shell.component.html',
  styleUrl: "../../../shared/styles/role-tabs.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorShellComponent {
  constructor() {
    addIcons({ busOutline, documentTextOutline, gridOutline, mapOutline, personCircleOutline });
  }
}
