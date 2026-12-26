import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { AuthApiService } from "../../../core/auth-api.service";
import { SessionService } from "../../../core/session.service";

type ConfirmState = 'confirming' | 'confirmed' | 'failed' | 'missing';

@Component({
  selector: 'app-confirm-email-change-page',
  standalone: true,
  imports: [RouterLink, IonButton, IonContent, IonHeader, IonNote, IonSpinner, IonTitle, IonToolbar],
  styleUrl: "../../../shared/styles/auth-form.scss",
  templateUrl: './confirm-email-change.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmEmailChangePage {
  private readonly api = inject(AuthApiService);
  private readonly session = inject(SessionService);
  protected readonly state = signal<ConfirmState>('missing');
  protected readonly failure = signal('');

  constructor() {
    const route = inject(ActivatedRoute);
    const token = route.snapshot.queryParamMap.get('token');
    if (!token) return;
    // Keep the one-time token out of history once it has been read.
    void inject(Router).navigate([], { relativeTo: route, queryParams: {}, replaceUrl: true });
    if (/^[A-Za-z0-9_-]{20,512}$/.test(token)) void this.confirm(token);
    else { this.failure.set('This link is incomplete or damaged.'); this.state.set('failed'); }
  }

  private async confirm(token: string): Promise<void> {
    this.state.set('confirming');
    const generation = this.session.sessionGeneration();
    let confirmedUserId: string;
    try {
      const response = await firstValueFrom(this.api.confirmEmailChange(token));
      confirmedUserId = response.user.id;
    } catch (error: unknown) {
      this.failure.set(apiErrorMessage(error, 'This confirmation link is invalid or has expired.'));
      this.state.set('failed');
      return;
    }
    // The server revoked every session when the email changed; drop any local one too.
    if (generation === this.session.sessionGeneration() && this.session.status() === 'authenticated' && this.session.user()?.id === confirmedUserId) await this.session.logout();
    this.state.set('confirmed');
  }
}
