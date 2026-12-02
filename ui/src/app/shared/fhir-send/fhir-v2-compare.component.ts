import {ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal} from '@angular/core';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {FhirV2Service} from '../../core/services/fhir/fhir-v2.service';
import {Hl7Service} from '../../core/services/fhir/hl7.service';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {qbpKind, vxuKind} from '../messaging/hl7-kinds';
import {MessageComposerComponent} from '../messaging/message-composer.component';
import {FhirCustomSender, FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import type {FhirSendTarget} from './fhir-send-dialog.component';
import {LoadedResource, loadInto, NOT_LOADED} from './loaded-resource';

/**
 * The same record three ways, each editable and sendable to the target IIS:
 * the HL7v2 message (VXU for an immunization, QBP for a patient), that
 * message converted to a FHIR messaging bundle by the v2-to-FHIR project,
 * and a FHIR transaction carrying equivalent content. Recreates the old
 * UI's `app-fhir-v2-compare`.
 */
@Component({
  selector: 'app-fhir-v2-compare',
  imports: [MessageComposerComponent, FhirPostComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="columns">
      <section>
        <h3>HL7v2 {{ hl7Kind().label }}</h3>
        <p class="note">What the HL7v2 tools send, over SOAP.</p>
        <app-message-composer
          [context]="messagingContext()"
          [kind]="hl7Kind()"
          [vaccinationId]="target().vaccinationId"
          [showRegistryControls]="false"
          [registryId]="registryId()"
        />
      </section>
      <section>
        <h3>FHIR messaging bundle</h3>
        <p class="note">
          The same message converted by the v2-to-FHIR project, sent over SOAP to the IIS's FHIR messaging URL.
        </p>
        <app-fhir-post
          [context]="target()"
          [registryId]="registryId()"
          resourceType="Bundle"
          [sender]="messagingSender()"
          [resource]="messaging().text"
          [loading]="messaging().loading"
          [loadError]="messaging().error"
          (sent)="sent.emit($event)"
        />
      </section>
      <section>
        <h3>FHIR transaction</h3>
        <p class="note">A prototype transaction carrying equivalent content, sent to the IIS's FHIR server.</p>
        <app-fhir-post
          [context]="target()"
          [registryId]="registryId()"
          resourceType="Bundle"
          operation="$transaction"
          [resource]="transaction().text"
          [loading]="transaction().loading"
          [loadError]="transaction().error"
          (sent)="sent.emit($event)"
        />
      </section>
    </div>
  `,
  styles: `
    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(24rem, 100%), 1fr));
      gap: 1.5rem;
      padding-top: 0.5rem;
    }
    section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-width: 0;
    }
    h3 {
      margin: 0;
      font-size: 0.95rem;
      font-weight: 650;
    }
    .note {
      margin: 0 0 0.25rem;
      font-size: 0.8rem;
      color: var(--app-text-muted);
    }
  `,
})
export class FhirV2CompareComponent {
  private readonly hl7 = inject(Hl7Service);
  private readonly fhirV2 = inject(FhirV2Service);
  private readonly resources = inject(FhirResourceService);

  readonly target = input.required<FhirSendTarget>();
  readonly registryId = input<number | undefined>(undefined);
  readonly sent = output<FhirSentEvent>();

  readonly messagingContext = computed<MessagingContext>(() => {
    const {tenantId, facilityId, patientId} = this.target();
    return {tenantId, facilityId, patientId};
  });
  private readonly kind = computed(() => (this.target().vaccinationId ? 'vxu' : 'qbp'));
  readonly hl7Kind = computed(() => (this.kind() === 'vxu' ? vxuKind(this.hl7) : qbpKind(this.hl7)));

  readonly messaging = signal<LoadedResource>(NOT_LOADED);
  readonly transaction = signal<LoadedResource>(NOT_LOADED);

  readonly messagingSender = computed<FhirCustomSender>(() => {
    const context = this.messagingContext();
    const kind = this.kind();
    const vaccinationId = this.target().vaccinationId;
    return {
      label: `POST ${this.fhirV2.messagePath(context, kind, vaccinationId)}`,
      send: (body, registryId) => this.fhirV2.sendMessage(context, kind, vaccinationId, body, registryId),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const context = this.messagingContext();
      const {tenantId, facilityId, patientId} = context;
      const vaccinationId = this.target().vaccinationId;
      const subscriptions = vaccinationId
        ? [
            loadInto(this.messaging, this.fhirV2.getVXU(context, vaccinationId)),
            loadInto(
              this.transaction,
              this.resources.getVaccinationExportBundle(tenantId, facilityId, patientId, vaccinationId),
            ),
          ]
        : [
            loadInto(this.messaging, this.fhirV2.getQBP(context)),
            loadInto(this.transaction, this.resources.getPatientExportBundle(tenantId, facilityId, patientId)),
          ];
      onCleanup(() => subscriptions.forEach((s) => s.unsubscribe()));
    });
  }
}
