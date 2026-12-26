import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, PRIMARY_OUTLET, Router } from '@angular/router';
import { filter, map } from 'rxjs';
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
  private readonly router = inject(Router);
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly hideTabs = computed(() => {
    const segments = this.router.parseUrl(this.currentUrl()).root.children[PRIMARY_OUTLET]?.segments ?? [];
    return segments[0]?.path === 'operator' && segments.length > 2;
  });

  constructor() {
    addIcons({ busOutline, documentTextOutline, gridOutline, mapOutline, personCircleOutline });
  }
}
