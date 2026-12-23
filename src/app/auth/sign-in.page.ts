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

import { GOOGLE_SIGN_IN, googleSignInError } from '../core/google-sign-in';
import { GoogleSignInButton } from './google-sign-in-button';
import type { MobileRole } from '../core/auth.models';
import { environment } from '../../environments/environment';
import { apiErrorCode, apiErrorMessage } from '../core/api-error';
import { homeFor } from '../core/role.guard';
import { NoMobileRoleError, SessionService, SessionSupersededError } from '../core/session.service';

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
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>Valryde Operator</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="auth-content">
      <main class="auth-shell">
        <section class="auth-intro" aria-labelledby="sign-in-heading">
          <div class="brand-mark"><ion-icon name="bus-outline" aria-hidden="true" /></div>
          <p class="eyebrow">DRIVER &amp; FLEET OPERATIONS</p>
          <h1 id="sign-in-heading">Welcome back</h1>
          <p>Sign in to manage your routes, vehicles and fleet.</p>
        </section>

        <form class="auth-form" [formGroup]="form" [attr.aria-busy]="submitting()" (ngSubmit)="submit()" novalidate>

              <ion-input
                fill="outline" mode="md" [readonly]="submitting()" label="Email address or username"
                labelPlacement="stacked"
                type="text"
                autocomplete="username"
                inputmode="email" autocapitalize="off" [spellcheck]="false" enterkeyhint="next"
                formControlName="email"
                errorText="Email address or username is required."
              />

              <ion-input
                fill="outline" mode="md" [readonly]="submitting()" label="Password"
                labelPlacement="stacked"
                type="password"
                autocomplete="current-password" [clearOnEdit]="false" enterkeyhint="done"
                formControlName="password"
                errorText="Password is required."
              ><ion-input-password-toggle slot="end" /></ion-input>


          @if (notice && !errorMessage()) {
            <ion-note class="form-error" color="success" role="status">{{ notice }}</ion-note>
          }
          @if (session.resumable() && !errorMessage()) {
            <ion-note class="form-error" color="warning" role="status">
              VALRYDE couldn't be reached to resume your session.
              <ion-button fill="clear" size="small" [disabled]="submitting()" (click)="resume()">Try again</ion-button>
            </ion-note>
          }
          @if (session.expired() && !errorMessage()) {
            <ion-note class="form-error" color="warning" role="status">Your session ended. Sign in again to continue.</ion-note>
          }
          @if (errorMessage()) {
            <ion-note class="form-error" color="danger" role="alert">{{ errorMessage() }}</ion-note>
            @if (needsVerification()) {
              <ion-button fill="outline" size="small" routerLink="/auth/verify-email" [state]="{ email: form.controls.email.value }">
                Verify email
              </ion-button>
            }
          }

          <ion-button type="submit" expand="block" size="large" [disabled]="submitting()">
            @if (submitting() && !googleBusy()) { <ion-spinner name="crescent" aria-hidden="true" /> Signing in... } @else { Sign in }
          </ion-button>
          @if (google.available) {
            <div class="google-role">
              <p class="supporting-text">New Google accounts use the selected role; existing account permissions remain unchanged.</p>
              <ion-segment aria-label="Google account role" [value]="googleRole()" [disabled]="submitting()" (ionChange)="chooseGoogleRole($event.detail.value)">
                <ion-segment-button value="DRIVER">Driver</ion-segment-button>
                <ion-segment-button value="OPERATOR">Operator</ion-segment-button>
              </ion-segment>
              <app-google-sign-in-button [disabled]="submitting() || !googleRole()" [loading]="googleBusy()" (selected)="continueWithGoogle()" />
            </div>
          }
          <ion-button type="button" fill="clear" expand="block" [disabled]="submitting()" routerLink="/auth/forgot-password">Forgot password?</ion-button>
          <ion-button type="button" fill="clear" expand="block" routerLink="/auth/register">
            Create a Driver or Operator account
          </ion-button>
        </form>

        <div class="security-note">
          <ion-icon name="shield-checkmark-outline" aria-hidden="true" />
          <span>Your workspace is protected by your account permissions.</span>
        </div>

        @if (previewEnabled) {
          <section class="preview-tools" aria-label="Foundation preview">
            <strong>Foundation preview</strong>
            <p>No backend data or authorization is simulated.</p>
            <div>
              <ion-button fill="outline" size="small" routerLink="/foundation/driver">Driver home</ion-button>
              <ion-button fill="outline" size="small" routerLink="/foundation/operator">Operator home</ion-button>
            </div>
          </section>
        }
      </main>
    </ion-content>
  `,
  styles: `
    .auth-content { --background: var(--vr-color-surface-subtle); }
    .auth-shell { display: grid; gap: var(--vr-space-6); margin: 0 auto; max-width: 30rem; padding: var(--vr-space-6) var(--vr-space-4); }
    .auth-intro { text-align: center; }
    .brand-mark { align-items: center; background: var(--vr-color-primary); border-radius: 50%; color: white; display: inline-flex; font-size: 2rem; height: 4rem; justify-content: center; width: 4rem; }
    .eyebrow { color: var(--vr-color-primary); font-size: 0.75rem; font-weight: 800; letter-spacing: 0.12em; margin: var(--vr-space-4) 0 var(--vr-space-2); }
    h1 { color: var(--vr-color-text); font-size: 1.75rem; margin: 0; }
    .auth-intro > p:last-child { color: var(--vr-color-text-muted); line-height: 1.5; }
    .auth-form { background: var(--vr-color-surface); border-radius: var(--vr-radius-md); display: grid; gap: var(--vr-space-3); padding: var(--vr-space-4); }
    ion-list { background: transparent; }
    ion-item { --background: transparent; --padding-start: 0; --inner-padding-end: 0; margin-bottom: var(--vr-space-2); }
    .form-error { display: block; padding: 0 var(--vr-space-1); }
    .security-note { align-items: center; color: var(--vr-color-text-muted); display: flex; font-size: 0.8125rem; gap: var(--vr-space-2); justify-content: center; }
    .preview-tools { border-top: 1px solid var(--vr-color-border); color: var(--vr-color-text-muted); font-size: 0.8125rem; padding-top: var(--vr-space-4); text-align: center; }
    .preview-tools p { margin: var(--vr-space-1) 0 var(--vr-space-2); }
  `,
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
