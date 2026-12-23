import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonNote } from '@ionic/angular/ion-note';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { AuthApiService } from "../../../core/auth-api.service";

@Component({
  selector: 'app-forgot-password-page',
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
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './forgot-password.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage {
  private readonly api = inject(AuthApiService);
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
  });
  private readonly email = this.form.controls.email;

  protected async submit(): Promise<void> {
    if (this.email.invalid || this.sending() || this.sent()) {
      this.email.markAsTouched();
      return;
    }
    this.sending.set(true);
    this.notice.set(null);
    try {
      // The server answers the same way whether or not the account exists (enumeration-resistant).
      const response = await firstValueFrom(this.api.forgotPassword(this.email.value));
      this.noticeIsError.set(false);
      this.notice.set(response.message);
      this.sent.set(true);
    } catch (error: unknown) {
      this.noticeIsError.set(true);
      this.notice.set(apiErrorMessage(error, 'The reset link could not be sent. Try again shortly.'));
    } finally {
      this.sending.set(false);
    }
  }
}
