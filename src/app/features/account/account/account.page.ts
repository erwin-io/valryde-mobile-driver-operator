import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';

import type { MobileRole } from "../../../core/auth.models";
import { homeFor } from "../../../core/role.guard";
import { SessionService } from "../../../core/session.service";
import { TokenVaultService } from "../../../core/token-vault.service";

const roleLabel = (role: MobileRole | null) => (role === 'OPERATOR' ? 'Operator' : role === 'DRIVER' ? 'Driver' : '—');

@Component({
  selector: 'app-account-page',
  standalone: true,
  imports: [RouterLink, IonAlert, IonButton, IonContent, IonHeader, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonTitle, IonToolbar],
  templateUrl: './account.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly persistent = inject(TokenVaultService).persistent;
  protected readonly label = roleLabel;
  protected readonly activeLabel = computed(() => roleLabel(this.session.activeRole()));
  protected readonly otherRole = computed(
    () => this.session.availableRoles().find((role) => role !== this.session.activeRole()) ?? null,
  );
  protected readonly signOutButtons = [
    { text: 'Cancel', role: 'cancel' },
    { text: 'Sign out', role: 'destructive', handler: () => void this.signOut() },
  ];

  /** Ionic keeps tab pages alive, so refresh the server profile on every visit; on failure the snapshot stays. */
  ionViewWillEnter(): void {
    this.session.reloadUser().catch(() => undefined);
  }

  protected switchTo(role: MobileRole) {
    return () => {
      if (this.session.selectRole(role)) void this.router.navigate([homeFor(role)], { replaceUrl: true });
    };
  }

  protected async signOut(): Promise<void> {
    await this.session.logout();
    await this.router.navigate(['/auth/sign-in'], { replaceUrl: true });
  }
}
