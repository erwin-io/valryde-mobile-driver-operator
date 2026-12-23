import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { AuthApiService } from "../../../core/auth-api.service";

type VerifyState = 'idle' | 'verifying' | 'verified' | 'failed';

@Component({
  selector: 'app-verify-email-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './verify-email.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailPage {
  private readonly api = inject(AuthApiService);
  private readonly router = inject(Router);
  protected readonly state = signal<VerifyState>('idle');
  protected readonly failure = signal('');
  protected readonly sending = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
  });
  private readonly email = this.form.controls.email;

  constructor() {
    const route = inject(ActivatedRoute);
    const query = route.snapshot.queryParamMap;
    // The email arrives as navigation state, never in the URL.
    const state = globalThis.history?.state as { email?: unknown } | null;
    this.email.setValue(typeof state?.email === 'string' ? state.email : '');
    const token = query.get('token');
    if (token) {
      // Keep the one-time token out of history once it has been read.
      void this.router.navigate([], { relativeTo: route, queryParams: {}, replaceUrl: true });
      if (/^[A-Za-z0-9_-]{20,512}$/.test(token)) void this.verify(token);
      else { this.failure.set('This link is incomplete or damaged.'); this.state.set('failed'); }
    }
  }

  private async verify(token: string): Promise<void> {
    this.state.set('verifying');
    try {
      await firstValueFrom(this.api.verifyEmail(token));
      this.state.set('verified');
    } catch (error: unknown) {
      this.failure.set(apiErrorMessage(error, 'This verification link is invalid or has expired.'));
      this.state.set('failed');
    }
  }

  protected async resend(): Promise<void> {
    if (this.email.invalid || this.sending()) {
      this.email.markAsTouched();
      return;
    }
    this.sending.set(true);
    this.notice.set(null);
    try {
      const response = await firstValueFrom(this.api.resendVerification(this.email.value));
      this.noticeIsError.set(false);
      this.notice.set(response.message);
    } catch (error: unknown) {
      this.noticeIsError.set(true);
      this.notice.set(apiErrorMessage(error, 'A new link could not be sent. Try again shortly.'));
    } finally {
      this.sending.set(false);
    }
  }
}
