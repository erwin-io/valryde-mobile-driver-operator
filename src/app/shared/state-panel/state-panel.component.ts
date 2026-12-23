import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import {
  busOutline,
  cloudOfflineOutline,
  constructOutline,
  hardwareChipOutline,
  lockClosedOutline,
  mapOutline,
  peopleOutline,
} from 'ionicons/icons';

@Component({
  selector: 'app-state-panel',
  standalone: true,
  imports: [IonButton, IonIcon],
  templateUrl: './state-panel.component.html',
  styleUrl: "./state-panel.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatePanelComponent {
  readonly panelId = input.required<string>();
  readonly icon = input.required<string>();
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly actionLabel = input<string>();
  readonly action = output<void>();

  constructor() {
    // Every icon a state panel may show; pages pass names only.
    addIcons({ busOutline, cloudOfflineOutline, constructOutline, hardwareChipOutline, lockClosedOutline, mapOutline, peopleOutline });
  }
}
