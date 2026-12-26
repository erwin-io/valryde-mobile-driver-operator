import { ChangeDetectionStrategy, Component, Injector, inject, signal } from '@angular/core';
import { type AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonNote } from '@ionic/angular/ion-note';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { GOOGLE_SIGN_IN, googleSignInError } from "../../../core/google-sign-in";
import { createAuthPageAttempt } from "../auth-page-attempt";
import { GoogleSignInButton } from "../google-sign-in-button/google-sign-in-button";
import { SessionService, NoMobileRoleError } from "../../../core/session.service";
import { homeFor } from "../../../core/role.guard";
import { apiErrorMessage } from "../../../core/api-error";
import type { MobileRole } from "../../../core/auth.models";
import { newPasswordValidators } from "../../../core/password-validation";
import { AuthApiService } from "../../../core/auth-api.service";

@Component({
  selector: 'app-register-page',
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
    IonInputPasswordToggle,
    IonSpinner,
    GoogleSignInButton,
        IonNote,
    IonRadioGroup,
    IonRadio,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './register.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage {
  private readonly api = inject(AuthApiService);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  protected readonly google = inject(GOOGLE_SIGN_IN);
  protected readonly googleBusy = signal(false);
  protected readonly submitting = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly success = signal(false);
  protected readonly form = new FormGroup({
    role: new FormControl<MobileRole>('DRIVER', { nonNullable: true }),
    displayName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: newPasswordValidators }),
    confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  }, { validators: (group: AbstractControl) => group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true } });

  private readonly attempts = createAuthPageAttempt(() => {
    this.resetBusy();
    this.form.controls.password.reset();
    this.form.controls.confirm.reset();
  });

  ionViewWillLeave(): void { this.attempts.cancel(); }

  private resetBusy(): void {
    this.googleBusy.set(false);
    this.submitting.set(false);
  }

  protected async continueWithGoogle(): Promise<void> {
    if (!this.google.available || this.submitting() || this.success()) return;
    const session = this.injector.get(SessionService);
    const attempt = this.attempts.begin(session);
    if (!attempt) return;
    this.submitting.set(true);
    this.googleBusy.set(true);
    this.message.set(null);
    try {
      if (await session.signInWithGoogle(this.form.controls.role.value, () => this.google.requestIdToken(), attempt.isCurrent) && attempt.isCurrent()) {
        this.form.reset();
        this.attempts.finish(attempt);
        this.resetBusy();
        const role = session.activeRole();
        await this.router.navigate([role ? homeFor(role) : '/role'], { replaceUrl: true });
      }
    } catch (error: unknown) {
      if (attempt.isCurrent())
        this.message.set(error instanceof NoMobileRoleError ? 'This account does not have Driver or Operator access.' : googleSignInError(error));
    } finally {
      if (this.attempts.finish(attempt)) this.resetBusy();
    }
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.submitting() || this.success()) {
      this.form.markAllAsTouched();
      return;
    }
    const attempt = this.attempts.begin();
    if (!attempt) return;
    this.submitting.set(true);
    this.message.set(null);
    try {
      const { role, displayName, email, password } = this.form.getRawValue();
      const response = await firstValueFrom(this.api.register({ role, displayName: displayName.trim(), email: email.trim(), password }));
      if (!attempt.isCurrent()) return;
      this.form.controls.password.reset();
      this.form.controls.confirm.reset();
      this.success.set(true);
      this.message.set(response.message);
      this.form.disable();
    } catch (error: unknown) {
      if (!attempt.isCurrent()) return;
      this.success.set(false);
      this.message.set(apiErrorMessage(error, 'Registration failed. Check your details and try again.'));
    } finally {
      if (this.attempts.finish(attempt)) this.resetBusy();
    }
  }
}
