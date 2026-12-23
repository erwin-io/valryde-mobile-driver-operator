import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { cloudOfflineOutline } from 'ionicons/icons';
import { addIcons } from 'ionicons';

import { ConnectivityService } from "../../core/connectivity.service";

@Component({
  selector: 'app-connectivity-banner',
  standalone: true,
  imports: [IonIcon],
  templateUrl: './connectivity-banner.component.html',
  styleUrl: "./connectivity-banner.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectivityBannerComponent {
  protected readonly connectivity = inject(ConnectivityService);

  constructor() {
    addIcons({ cloudOfflineOutline });
  }
}
