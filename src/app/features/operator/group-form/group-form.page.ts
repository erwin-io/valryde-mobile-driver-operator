import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from "../../../core/api-error";
import { FleetApiService } from "../../../core/fleet-api.service";
import { StatePanelComponent } from "../../../shared/state-panel/state-panel.component";

@Component({
  selector: 'app-group-form-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonItem,
    IonList,
    IonNote,
    IonSpinner,
      IonTitle,
    IonSegment,
  IonSegmentButton,
    IonToolbar,
    StatePanelComponent,
  ],
  templateUrl: './group-form.page.html',
  styleUrl: "./group-form.page.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupFormPage {
  private readonly api = inject(FleetApiService);
  private readonly router = inject(Router);
  protected readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly backHref = this.groupId ? `/operator/fleet/groups/${this.groupId}` : '/operator/fleet/groups';
  protected readonly loading = signal(this.groupId !== null);
  protected readonly missing = signal(false);
  protected readonly loadFailure = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
    status: new FormControl<'ACTIVE' | 'INACTIVE'>('ACTIVE', { nonNullable: true }),
  });

  constructor() {
    if (this.groupId) void this.loadExisting(this.groupId);
  }

  private async loadExisting(id: string): Promise<void> {
    try {
      const group = (await firstValueFrom(this.api.listGroups())).find((g) => g.id === id) ?? null;
      this.missing.set(group === null);
      if (group) this.form.setValue({ name: group.name, description: group.description ?? '', status: group.status });
    } catch (error: unknown) {
      this.loadFailure.set(apiErrorMessage(error, 'This group could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected retryLoad(): void {
    if (this.groupId) { this.loading.set(true); this.loadFailure.set(null); void this.loadExisting(this.groupId); }
  }

  protected async save(): Promise<void> {
    if (this.loading() || this.loadFailure() || this.missing() || this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.failure.set(null);
    const { name, description, status } = this.form.getRawValue();
    try {
      const saved = this.groupId
        ? await firstValueFrom(
            this.api.updateGroup(this.groupId, { name: name.trim(), description: description.trim() || null, status }),
          )
        : await firstValueFrom(this.api.createGroup({ name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) }));
      await this.router.navigate(['/operator/fleet/groups', saved.id], { replaceUrl: true });
    } catch (error: unknown) {
      this.failure.set(apiErrorMessage(error, 'The group could not be saved.'));
    } finally {
      this.saving.set(false);
    }
  }
}
