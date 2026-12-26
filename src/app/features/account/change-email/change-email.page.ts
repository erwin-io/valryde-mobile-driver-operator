import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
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
import { workspaceFor } from "../../../core/role.guard";
import { SessionService } from "../../../core/session.service";

@Component({
  selector: 'app-change-email-page',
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
  templateUrl: './change-email.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangeEmailPage {
  private readonly api = inject(AuthApiService);
  protected readonly session = inject(SessionService);
  protected readonly accountHref = `${workspaceFor(this.session.activeRole() ?? 'DRIVER')}/account`;
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.sending() || this.sent()) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.notice.set(null);
    try {
      await firstValueFrom(this.api.requestEmailChange(this.form.controls.email.value));
      this.noticeIsError.set(false);
      this.notice.set('Check the new inbox and open the confirmation link to finish.');
      this.sent.set(true);
    } catch (error: unknown) {
      this.noticeIsError.set(true);
      this.notice.set(apiErrorMessage(error, 'The confirmation link could not be sent.'));
    } finally {
      this.sending.set(false);
    }
  }
}
