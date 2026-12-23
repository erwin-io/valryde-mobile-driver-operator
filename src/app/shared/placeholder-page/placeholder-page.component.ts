import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';

import { StatePanelComponent } from "../state-panel/state-panel.component";

@Component({
  selector: 'app-placeholder-page',
  standalone: true,
  imports: [IonContent, IonHeader, IonTitle, IonToolbar, StatePanelComponent],
  templateUrl: './placeholder-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaceholderPageComponent {
  readonly title = input.required<string>();
  readonly stateTitle = input.required<string>();
  readonly message = input.required<string>();
}
