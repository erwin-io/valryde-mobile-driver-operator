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
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { GOOGLE_SIGN_IN, googleSignInError } from '../core/google-sign-in';
import { GoogleSignInButton } from './google-sign-in-button';
import { SessionService, NoMobileRoleError } from '../core/session.service';
import { homeFor } from '../core/role.guard';
import { apiErrorMessage } from '../core/api-error';
import type { MobileRole } from '../core/auth.models';
import { AuthApiService } from '../core/auth-api.service';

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
    IonSegment,
    IonSegmentButton,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/auth/sign-in" /></ion-buttons>
        <ion-title>Create account</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <main class="register-shell">
        <header>
          <h1>Create your account</h1>
          <p>Choose Driver to operate a jeepney, or Operator to manage your fleet. Vehicle approval and GPS activation happen separately.</p>
        </header>
        <form [formGroup]="form" [attr.aria-busy]="submitting()" (ngSubmit)="submit()" novalidate>
          <ion-segment formControlName="role" aria-label="Account role">
            <ion-segment-button value="DRIVER">Driver</ion-segment-button>
            <ion-segment-button value="OPERATOR">Operator</ion-segment-button>
          </ion-segment>
            <ion-input fill="outline" mode="md" [readonly]="submitting()" label="Display name" labelPlacement="stacked" autocomplete="name" formControlName="displayName" errorText="Enter a name of 1–120 characters." />
            <ion-input fill="outline" mode="md" [readonly]="submitting()" label="Email address" labelPlacement="stacked" type="email" autocomplete="email" autocapitalize="off" [spellcheck]="false" inputmode="email" formControlName="email" errorText="Enter a valid email address." />
            <ion-input fill="outline" mode="md" [readonly]="submitting()" label="Password" labelPlacement="stacked" type="password" autocomplete="new-password" [clearOnEdit]="false" formControlName="password" helperText="Use 12–128 characters." errorText="Use 12–128 characters."><ion-input-password-toggle slot="end" /></ion-input>
          <ion-input fill="outline" mode="md" [readonly]="submitting()" label="Confirm password" labelPlacement="stacked" type="password" autocomplete="new-password" [clearOnEdit]="false" formControlName="confirm"><ion-input-password-toggle slot="end" /></ion-input>
          @if (form.hasError('mismatch') && form.controls.confirm.touched) { <ion-note color="danger" role="alert">Passwords do not match.</ion-note> }
          @if (message()) { <ion-note [color]="success() ? 'success' : 'danger'" role="status">{{ message() }}</ion-note> }
          @if (success()) {
            <ion-button type="button" fill="outline" expand="block" routerLink="/auth/verify-email" [state]="{ email: form.controls.email.value }">
              Didn't get the email?
            </ion-button>
          }
          <ion-button type="submit" expand="block" size="large" [disabled]="submitting() || success()">@if (submitting() && !googleBusy()) { <ion-spinner name="crescent" aria-hidden="true"/> Creating account... } @else { Create account }</ion-button>
          @if (google.available && !success()) { <app-google-sign-in-button [disabled]="submitting()" [loading]="googleBusy()" (selected)="continueWithGoogle()" /> }
          <ion-button type="button" fill="clear" expand="block" routerLink="/auth/sign-in">Back to sign in</ion-button>
        </form>
      </main>
    </ion-content>
  `,
  styles: `
    .register-shell { display: grid; gap: var(--vr-space-6); margin: 0 auto; max-width: 32rem; padding: var(--vr-space-6) var(--vr-space-4); }
    h1 { font-size: 1.5rem; margin: 0 0 var(--vr-space-2); }
    header p, .password-rule { color: var(--vr-color-text-muted); font-size: 0.875rem; line-height: 1.45; }
    form { background: var(--vr-color-surface); border: 1px solid var(--vr-color-border); border-radius: var(--vr-radius-md); display: grid; gap: var(--vr-space-3); padding: var(--vr-space-4); }
    ion-list, ion-item { --background: transparent; }
    ion-item { --padding-start: 0; --inner-padding-end: 0; }
    .password-rule { margin: 0; }
  `,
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
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(12), Validators.maxLength(128)] }),
    confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  }, { validators: (group: AbstractControl) => group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true } });

  protected async continueWithGoogle(): Promise<void> {
    if (!this.google.available || this.submitting() || this.success()) return;
    this.submitting.set(true); this.googleBusy.set(true); this.message.set(null);
    try {
      const session = this.injector.get(SessionService);
      if (await session.signInWithGoogle(this.form.controls.role.value, () => this.google.requestIdToken())) {
        this.form.reset();
        await this.router.navigate([session.activeRole() ? homeFor(session.activeRole()!) : '/role'], {replaceUrl:true});
      }
    } catch (error: unknown) {
      this.message.set(error instanceof NoMobileRoleError ? 'This account does not have Driver or Operator access.' : googleSignInError(error));
    } finally { this.googleBusy.set(false); this.submitting.set(false); }
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.submitting() || this.success()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.message.set(null);
    try {
      const {role,displayName,email,password} = this.form.getRawValue();
      const response = await firstValueFrom(this.api.register({role,displayName:displayName.trim(),email:email.trim(),password}));
      this.form.controls.password.reset(); this.form.controls.confirm.reset();
      this.success.set(true);
      this.message.set(response.message);
      this.form.disable();
    } catch (error: unknown) {
      this.success.set(false);
      this.message.set(apiErrorMessage(error, 'Registration failed. Check your details and try again.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
