import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonAlert } from '@ionic/angular/ion-alert';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';
import { TransitProposalApiService } from '../../../core/transit-proposal-api.service';
import type { TransitProposal, TransitProposalInput } from '../../../core/transit-proposal.models';
import { apiErrorMessage } from '../../../core/api-error';
import { StatePanelComponent } from '../../../shared/state-panel/state-panel.component';
import { StatusPillComponent } from '../../../shared/status-pill/status-pill.component';
import { statusLabel, statusTone } from '../../../shared/fleet-status';

const emptyDraft = (): Required<TransitProposalInput> =>
  ({ proposedRouteCode: '', publicName: '', originName: '', destinationName: '', reason: '' });
const length = (value: string) => Array.from(value.trim()).length;

@Component({
  selector: 'app-transit-proposals-page',
  standalone: true,
  imports: [FormsModule, RouterLink, IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonNote, IonSpinner,
    IonTextarea, IonTitle, IonToolbar, StatePanelComponent, StatusPillComponent],
  templateUrl: './transit-proposals.page.html',
  styleUrl: '../../../shared/styles/fleet-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitProposalsPage implements OnDestroy {
  private readonly api = inject(TransitProposalApiService);
  private visible = true;
  private entered = false;
  private epoch = 0;
  private loadEpoch = 0;
  protected readonly draft = signal(emptyDraft());
  protected readonly proposals = signal<TransitProposal[]>([]);
  protected readonly page = signal(1);
  protected readonly pages = signal(1);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly withdrawing = signal<TransitProposal | null>(null);
  protected readonly label = statusLabel;
  protected readonly tone = statusTone;
  protected readonly valid = computed(() => {
    const d = this.draft();
    return length(d.proposedRouteCode) <= 32 && [d.publicName, d.originName, d.destinationName].every(value => length(value) > 0 && length(value) <= 160)
      && length(d.reason) > 0 && length(d.reason) <= 2000 &&
      d.originName.trim().toLocaleLowerCase() !== d.destinationName.trim().toLocaleLowerCase();
  });
  protected readonly withdrawButtons = [
    { text: 'Cancel', role: 'cancel' },
    { text: 'Withdraw', role: 'destructive', handler: () => void this.withdraw() },
  ];

  constructor() { void this.load(); }
  ionViewWillEnter(): void {
    this.visible = true;
    if (this.entered) void this.load();
    this.entered = true;
  }
  ionViewWillLeave(): void {
    this.visible = false;
    ++this.epoch;
    ++this.loadEpoch;
    this.proposals.set([]);
    this.draft.set(emptyDraft());
    this.withdrawing.set(null);
    this.message.set(null);
    this.actionError.set(null);
  }
  ngOnDestroy(): void { this.ionViewWillLeave(); }

  protected setField(key: keyof TransitProposalInput, value: string | null): void {
    this.draft.update(draft => ({ ...draft, [key]: value ?? '' }));
  }

  protected async load(page = 1): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(this.api.list(page));
      if (!this.visible || epoch !== this.loadEpoch) return;
      const result = new Map((page === 1 ? [] : this.proposals()).map(proposal => [proposal.id, proposal]));
      for (const proposal of response.proposals) result.set(proposal.id, proposal);
      this.proposals.set([...result.values()]);
      this.page.set(response.pagination.page);
      this.pages.set(response.pagination.totalPages);
    } catch (error: unknown) {
      if (epoch === this.loadEpoch) this.error.set(apiErrorMessage(error, 'Route proposals could not be loaded.'));
    } finally {
      if (epoch === this.loadEpoch) this.loading.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (!this.visible || this.saving() || !this.valid()) return;
    const d = this.draft(), epoch = this.epoch;
    const input: TransitProposalInput = {
      ...(d.proposedRouteCode.trim() ? { proposedRouteCode: d.proposedRouteCode.trim() } : {}),
      publicName: d.publicName.trim(), originName: d.originName.trim(), destinationName: d.destinationName.trim(), reason: d.reason.trim(),
    };
    this.saving.set(true);
    this.actionError.set(null);
    this.message.set(null);
    try {
      const proposal = await firstValueFrom(this.api.submit(input));
      if (epoch !== this.epoch) return;
      this.draft.set(emptyDraft());
      this.proposals.update(old => [proposal, ...old.filter(item => item.id !== proposal.id)]);
      this.message.set('Proposal submitted for Admin review. No official route or assignment was changed.');
      await this.load();
    } catch (error: unknown) {
      if (epoch === this.epoch) {
        this.actionError.set(apiErrorMessage(error, 'Proposal could not be submitted. Check your requests before retrying.'));
        await this.load();
      }
    } finally { this.saving.set(false); }
  }

  protected async withdraw(): Promise<void> {
    const proposal = this.withdrawing(), epoch = this.epoch;
    if (!this.visible || this.saving() || !proposal || proposal.status !== 'PENDING') return;
    this.saving.set(true);
    this.actionError.set(null);
    this.message.set(null);
    try {
      const updated = await firstValueFrom(this.api.withdraw(proposal.id));
      if (epoch !== this.epoch) return;
      this.proposals.update(old => old.map(item => item.id === updated.id ? updated : item));
      this.message.set('Proposal withdrawn.');
      await this.load();
    } catch (error: unknown) {
      if (epoch === this.epoch) {
        this.actionError.set(apiErrorMessage(error, 'Proposal could not be withdrawn.'));
        await this.load();
      }
    } finally { this.saving.set(false); }
  }
}
