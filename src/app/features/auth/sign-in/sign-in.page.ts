import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { busOutline, shieldCheckmarkOutline } from 'ionicons/icons';

import { GOOGLE_SIGN_IN, googleSignInError } from "../../../core/google-sign-in";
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
    IonSegment,
    IonSegmentButton,
    GoogleSignInButton,
        IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './sign-in.page.html',
  styleUrl: "./sign-in.page.scss",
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

  constructor() {
    addIcons({ busOutline, shieldCheckmarkOutline });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.apiError.set(null);
    this.needsVerification.set(false);
    try {
      const request = this.form.getRawValue();
      await this.session.login({email:request.email.trim(),password:request.password});
      this.form.reset();
      await this.enterWorkspace();
    } catch (error: unknown) {
      // The attempt was overtaken by a sign-out; nothing to report.
      if (error instanceof SessionSupersededError) return;
      this.needsVerification.set(apiErrorCode(error) === 'EMAIL_NOT_VERIFIED');
      this.apiError.set(this.describeError(error));
    } finally {
      this.submitting.set(false);
    }
  }

  protected chooseGoogleRole(value: unknown): void {
    if (value === 'DRIVER' || value === 'OPERATOR') this.googleRole.set(value);
  }

  protected async continueWithGoogle(): Promise<void> {
    const role = this.googleRole();
    if (!role || this.submitting() || !this.google.available) return;
    this.submitting.set(true); this.googleBusy.set(true); this.apiError.set(null); this.needsVerification.set(false);
    try {
      if (await this.session.signInWithGoogle(role, () => this.google.requestIdToken())) {
        this.form.reset(); await this.enterWorkspace();
      }
    } catch (error: unknown) {
      this.apiError.set(error instanceof NoMobileRoleError ? this.describeError(error) : googleSignInError(error));
    } finally { this.googleBusy.set(false); this.submitting.set(false); }
  }

  protected async resume(): Promise<void> {
    this.submitting.set(true);
    try {
      await this.session.restore();
      if (this.session.status() === 'authenticated') await this.enterWorkspace();
    } finally {
      this.submitting.set(false);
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
