import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonApp } from '@ionic/angular/ion-app';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';

import { NativeShellService } from "./core/native-shell.service";
import { ConnectivityBannerComponent } from "./shared/connectivity-banner/connectivity-banner.component";

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, ConnectivityBannerComponent],
  templateUrl: './app.component.html',
  // ion-app is a flex column; a flex-filling outlet lets the offline banner push pages down instead of covering toolbars.
  styleUrl: "./app.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  constructor() { inject(NativeShellService).start(); }
}
