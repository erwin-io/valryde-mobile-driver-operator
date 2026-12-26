import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, peopleOutline } from 'ionicons/icons';

import type { MobileRole } from "../../../core/auth.models";
import { homeFor } from "../../../core/role.guard";
import { SessionService } from "../../../core/session.service";

@Component({
  selector: 'app-role-chooser-page',
  standalone: true,
  imports: [IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar],
  templateUrl: './role-chooser.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleChooserPage {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);

  constructor() {
    addIcons({ busOutline, peopleOutline });
  }

  protected async leave(): Promise<void> {
    await this.session.logout();
    await this.router.navigate(['/auth/sign-in'], {replaceUrl:true});
  }

  protected async choose(role: MobileRole): Promise<void> {
    if (!this.session.selectRole(role)) return;
    await this.router.navigate([homeFor(role)], { replaceUrl: true });
  }
}
