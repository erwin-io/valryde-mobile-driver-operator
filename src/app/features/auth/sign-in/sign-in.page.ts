import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { shieldCheckmarkOutline } from 'ionicons/icons';

import { GOOGLE_SIGN_IN, googleSignInError } from "../../../core/google-sign-in";
import { createAuthPageAttempt } from "../auth-page-attempt";
import { GoogleSignInButton } from "../google-sign-in-button/google-sign-in-button";
import type { MobileRole } from "../../../core/auth.models";
import { environment } from "../../../../environments/environment";
import { apiErrorCode, apiErrorMessage } from "../../../core/api-error";
import { homeFor } from "../../../core/role.guard";
import { NoMobileRoleError, SessionService, SessionSupersededError } from "../../../core/session.service";

const noticeFrom = (state: unknown) => {
  const notice = (state as { notice?: unknown } | null)?.notice;
  return typeof notice === 'string' ? notice : null;
};

@Component({
  selector: 'app-sign-in-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonInputPasswordToggle,
    IonRadioGroup,
    IonRadio,
    GoogleSignInButton,
        IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './sign-in.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInPage {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly submitting = signal(false);
  protected readonly google = inject(GOOGLE_SIGN_IN);
  protected readonly googleBusy = signal(false);
  protected readonly googleRole = signal<MobileRole | null>(null);
  protected readonly apiError = signal<string | null>(null);
  protected readonly errorMessage = computed(() => this.apiError());
  protected readonly needsVerification = signal(false);
  // Set by flows that end the session on purpose (password or email change), passed as navigation state.
  protected readonly notice = noticeFrom(globalThis.history?.state);
  protected readonly previewEnabled = environment.enableFoundationPreview;
  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  private readonly attempts = createAuthPageAttempt(() => {
    this.resetBusy();
    this.form.controls.password.reset();
  });

  constructor() {
    addIcons({ shieldCheckmarkOutline });
  }

  ionViewWillLeave(): void { this.attempts.cancel(); }

  private resetBusy(): void {
    this.googleBusy.set(false);
    this.submitting.set(false);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    const attempt = this.attempts.begin(this.session);
    if (!attempt) return;
    this.submitting.set(true);
    this.apiError.set(null);
    this.needsVerification.set(false);
    try {
      const request = this.form.getRawValue();
      await this.session.login({ email: request.email.trim(), password: request.password }, attempt.isCurrent);
      if (!attempt.isCurrent()) return;
      this.form.reset();
      this.attempts.finish(attempt);
      this.resetBusy();
      await this.enterWorkspace();
    } catch (error: unknown) {
      if (!attempt.isCurrent() || error instanceof SessionSupersededError) return;
      this.needsVerification.set(apiErrorCode(error) === 'EMAIL_NOT_VERIFIED');
      this.apiError.set(this.describeError(error));
    } finally {
      if (this.attempts.finish(attempt)) this.resetBusy();
    }
  }

  protected chooseGoogleRole(value: unknown): void {
    if (value === 'DRIVER' || value === 'OPERATOR') this.googleRole.set(value);
  }

  protected async continueWithGoogle(): Promise<void> {
    const role = this.googleRole();
    if (!role || this.submitting() || !this.google.available) return;
    const attempt = this.attempts.begin(this.session);
    if (!attempt) return;
    this.submitting.set(true);
    this.googleBusy.set(true);
    this.apiError.set(null);
    this.needsVerification.set(false);
    try {
      if (await this.session.signInWithGoogle(role, () => this.google.requestIdToken(), attempt.isCurrent) && attempt.isCurrent()) {
        this.form.reset();
        this.attempts.finish(attempt);
        this.resetBusy();
        await this.enterWorkspace();
      }
    } catch (error: unknown) {
      if (attempt.isCurrent())
        this.apiError.set(error instanceof NoMobileRoleError ? this.describeError(error) : googleSignInError(error));
    } finally {
      if (this.attempts.finish(attempt)) this.resetBusy();
    }
  }

  protected async resume(): Promise<void> {
    if (this.submitting()) return;
    const attempt = this.attempts.begin();
    if (!attempt) return;
    this.submitting.set(true);
    try {
      await this.session.restore();
      if (attempt.isCurrent() && this.session.status() === 'authenticated') {
        this.attempts.finish(attempt);
        this.resetBusy();
        await this.enterWorkspace();
      }
    } finally {
      if (this.attempts.finish(attempt)) this.resetBusy();
    }
  }

  private async enterWorkspace(): Promise<void> {
    const role = this.session.activeRole();
    await this.router.navigate([role ? homeFor(role) : '/role'], { replaceUrl: true });
  }

  private describeError(error: unknown): string {
    if (error instanceof NoMobileRoleError) {
      return 'This account does not have Driver or Operator access. Use the VALRYDE app for your role.';
    }
    return apiErrorMessage(error, 'Sign in failed. Check your details and try again.');
  }
}
