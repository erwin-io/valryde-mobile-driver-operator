import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { type AbstractControl, FormControl, FormGroup, ReactiveFormsModule, type ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonNote } from '@ionic/angular/ion-note';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { newPasswordValidators } from "../../../core/password-validation";
import { AuthApiService } from "../../../core/auth-api.service";
import { workspaceFor } from "../../../core/role.guard";
import { SessionService } from "../../../core/session.service";

const password = () =>
  new FormControl('', { nonNullable: true, validators: newPasswordValidators });
const newPasswordRules = (group: AbstractControl): ValidationErrors | null => {
  const { current, next, confirm } = group.value as { current: string; next: string; confirm: string };
  if (next !== confirm) return { mismatch: true };
  return next && next === current ? { unchanged: true } : null;
};

@Component({
  selector: 'app-change-password-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonInputPasswordToggle,
    IonNote,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './change-password.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangePasswordPage {
  private readonly api = inject(AuthApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly accountHref = `${workspaceFor(this.session.activeRole() ?? 'DRIVER')}/account`;
  protected readonly submitting = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly form = new FormGroup(
    { current: new FormControl('', { nonNullable: true, validators: [Validators.required] }), next: password(), confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }) },
    { validators: newPasswordRules },
  );

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.failure.set(null);
    const { current, next } = this.form.getRawValue();
    const generation = this.session.sessionGeneration();
    try {
      await firstValueFrom(this.api.changePassword(current, next));
    } catch (error: unknown) {
      this.failure.set(apiErrorMessage(error, 'Your password could not be changed.'));
      this.submitting.set(false);
      return;
    }
    // The server has revoked every session for this account; end ours and explain why.
    if (generation !== this.session.sessionGeneration()) { this.submitting.set(false); return; }
    this.form.reset();
    await this.session.logout();
    await this.router.navigate(['/auth/sign-in'], {
      replaceUrl: true,
      state: { notice: 'Password changed. Sign in with your new password.' },
    });
  }
}
