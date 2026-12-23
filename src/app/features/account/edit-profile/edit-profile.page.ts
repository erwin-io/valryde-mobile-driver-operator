import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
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

import { apiErrorMessage } from "../../../core/api-error";
import { workspaceFor } from "../../../core/role.guard";
import { SessionService } from "../../../core/session.service";

@Component({
  selector: 'app-edit-profile-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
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
  templateUrl: './edit-profile.page.html',
  styleUrl: "../../../shared/styles/auth-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditProfilePage {
  private readonly session = inject(SessionService);
  protected readonly accountHref = `${workspaceFor(this.session.activeRole() ?? 'DRIVER')}/account`;
  protected readonly saving = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly noticeIsError = signal(false);
  protected readonly form = new FormGroup({
    displayName: new FormControl(this.session.user()?.displayName ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)],
    }),
  });

  protected async save(): Promise<void> {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.notice.set(null);
    try {
      await this.session.updateProfile(this.form.controls.displayName.value.trim());
      this.noticeIsError.set(false);
      this.notice.set('Profile saved.');
    } catch (error: unknown) {
      this.noticeIsError.set(true);
      this.notice.set(apiErrorMessage(error, 'Your profile could not be saved.'));
    } finally {
      this.saving.set(false);
    }
  }
}
