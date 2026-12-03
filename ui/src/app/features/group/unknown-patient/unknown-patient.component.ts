import {ChangeDetectionStrategy, Component, computed, inject, input, output, signal} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {Hl7Service} from '../../../core/services/fhir/hl7.service';
import {MessagingContext} from '../../../core/services/fhir/messaging.service';
import {FhirSendDialogComponent, FhirSendTarget} from '../../../shared/fhir-send/fhir-send-dialog.component';
import {vxuKind} from '../../../shared/messaging/hl7-kinds';
import {MessageComposerComponent} from '../../../shared/messaging/message-composer.component';

/**
 * Whether a failed group add says the IIS does not know the patient, e.g.
 * `HTTP 400 : Patient with identifier bd1a… is unknown` (the backend passes
 * the IIS's `$member-add` answer on as plain text).
 */
export function isUnknownPatientError(reason: string | null | undefined): boolean {
  return !!reason && /patient with identifier\b.*\bis unknown/i.test(reason);
}

/** A patient the IIS refused to add to a group because it does not know them. */
export interface UnknownPatient {
  tenantId: number;
  facilityId: number;
  patientId: number;
  name: string;
  /** The IIS's answer, as the backend passed it on. */
  reason: string;
}

/**
 * Proposes sending a patient the IIS does not know yet, before adding them to
 * the group again: as a FHIR Patient resource or in an HL7v2 VXU (with all
 * their immunizations). Each opens its usual send dialog on the group's IIS.
 */
@Component({
  selector: 'app-unknown-patient',
  standalone: true,
  imports: [ButtonModule, DialogModule, FhirSendDialogComponent, MessageComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="unknown-patient">
      <p>
        The IIS does not know <strong>{{ patient().name }}</strong>, so it cannot add them to the group.
        Send the patient to the IIS first, then add them again.
      </p>
      <pre class="reason">{{ patient().reason }}</pre>

      <p class="note">
        <i class="pi pi-clock" aria-hidden="true"></i>
        Once the IIS has accepted the patient, it may take a little while before they can be added to a group.
        If adding them again still fails, wait a moment and retry.
      </p>

      <div class="send">
        <p-button label="Send FHIR Patient" icon="pi pi-share-alt" [outlined]="true" (onClick)="fhirOpen.set(true)" />
        <p-button label="Send VXU" icon="pi pi-send" [outlined]="true" (onClick)="vxuOpen.set(true)" />
      </div>

      <footer class="actions">
        <p-button label="Close" severity="secondary" [text]="true" (onClick)="closed.emit()" />
        <p-button label="Add to group again" icon="pi pi-user-plus" (onClick)="retry.emit()" />
      </footer>
    </div>

    <p-dialog
      header="Send FHIR resources: patient"
      [visible]="fhirOpen()"
      (visibleChange)="fhirOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (fhirOpen()) {
        <app-fhir-send-dialog [target]="fhirTarget()" [registryId]="registryId()" />
      }
    </p-dialog>

    <p-dialog
      header="Send VXU — vaccination update"
      [visible]="vxuOpen()"
      (visibleChange)="vxuOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      appendTo="body"
      styleClass="messaging-dialog"
    >
      @if (vxuOpen()) {
        <app-message-composer [context]="messagingContext()" [kind]="vxu" [registryId]="registryId()" />
      }
    </p-dialog>
  `,
  styles: `
    .unknown-patient {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    p {
      margin: 0;
    }
    .reason {
      margin: 0;
      padding: 0.5rem 0.75rem;
      border-radius: 6px;
      background: var(--app-surface-alt);
      font-size: 0.8rem;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .note {
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      font-size: 0.85rem;
      color: var(--app-text-muted);
    }
    .send {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--app-border);
    }
  `,
})
export class UnknownPatientComponent {
  readonly patient = input.required<UnknownPatient>();
  /** The group's IIS: both send dialogs start on it. */
  readonly registryId = input<number | null | undefined>(undefined);
  readonly retry = output<void>();
  readonly closed = output<void>();

  /** A VXU with all the patient's immunizations (no immunization picked). */
  readonly vxu = vxuKind(inject(Hl7Service));
  readonly fhirOpen = signal(false);
  readonly vxuOpen = signal(false);

  readonly fhirTarget = computed<FhirSendTarget>(() => {
    const {tenantId, facilityId, patientId} = this.patient();
    return {tenantId, facilityId, patientId, mode: 'resource'};
  });
  readonly messagingContext = computed<MessagingContext>(() => {
    const {tenantId, facilityId, patientId} = this.patient();
    return {tenantId, facilityId, patientId};
  });
}
