import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {SelectModule} from 'primeng/select';
import {TabsModule} from 'primeng/tabs';
import {FhirSendContext, readEhrFhirOutcome} from '../../core/services/fhir/fhir-client.service';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {FhirGetComponent} from './fhir-get.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import {FhirQrCodeComponent} from './fhir-qr-code.component';
import {FhirV2CompareComponent} from './fhir-v2-compare.component';
import {LoadedResource, loadInto, NOT_LOADED} from './loaded-resource';

/** `resource`: the patient (and the immunization when given); `ips`: the patient's IPS bundle. */
export type FhirSendMode = 'resource' | 'ips';

export interface FhirSendTarget extends FhirSendContext {
  patientId: number;
  mode: FhirSendMode;
}

/** Dialog header for a target. */
export function fhirSendTitle(target: FhirSendTarget | null): string {
  if (target?.mode === 'ips') {
    return 'Send FHIR IPS bundle';
  }
  return target?.vaccinationId ? 'Send FHIR resources: patient and immunization' : 'Send FHIR resources: patient';
}

/**
 * FHIR send dialog behind the patient and immunization row tools: pick the
 * target IIS, then send the record's FHIR resources (each editable, sent as
 * typed) or read them back. Recreates the old UI's `app-fhir-messaging`.
 */
@Component({
  selector: 'app-fhir-send-dialog',
  imports: [FormsModule, SelectModule, TabsModule, FhirPostComponent, FhirGetComponent, FhirV2CompareComponent, FhirQrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fhir-send">
      <div class="registry">
        <label for="fhir-send-registry">Target IIS</label>
        <p-select
          inputId="fhir-send-registry"
          [options]="registryOptions()"
          optionLabel="name"
          optionValue="id"
          [ngModel]="selectedRegistryId()"
          (ngModelChange)="selectedRegistryId.set($event ?? undefined)"
          placeholder="Pick an IIS"
          emptyMessage="No IIS connection: add one in Settings"
        />
      </div>

      <p-tabs value="send" (valueChange)="onTab($event)">
        <p-tablist>
          <p-tab value="send">Send to IIS</p-tab>
          @if (target().mode === 'resource') {
            <p-tab value="compare">Compare to HL7v2</p-tab>
          }
          <p-tab value="get">Get from IIS</p-tab>
          <p-tab value="qr">QR code</p-tab>
        </p-tablist>
        <p-tabpanels>
          <p-tabpanel value="send">
            <div class="panes">
              @if (target().mode === 'ips') {
                <app-fhir-post
                  [context]="sendContext()"
                  [registryId]="selectedRegistryId()"
                  resourceType="Bundle"
                  operation="Create"
                  [resource]="ips().text"
                  [loading]="ips().loading"
                  [loadError]="ips().error"
                  (sent)="onSent($event)"
                />
              } @else {
                <app-fhir-post
                  [context]="sendContext()"
                  [registryId]="selectedRegistryId()"
                  resourceType="Patient"
                  [resource]="patient().text"
                  [loading]="patient().loading"
                  [loadError]="patient().error"
                  (sent)="onSent($event)"
                />
                @if (target().vaccinationId) {
                  <app-fhir-post
                    [context]="sendContext()"
                    [registryId]="selectedRegistryId()"
                    resourceType="Immunization"
                    [resource]="immunization().text"
                    [loading]="immunization().loading"
                    [loadError]="immunization().error"
                    (sent)="onSent($event)"
                  />
                }
              }
            </div>
          </p-tabpanel>
          @if (target().mode === 'resource') {
            <p-tabpanel value="compare">
              <!-- Built on first open (it loads three messages), then kept so edits survive tab switches. -->
              @if (compareOpened()) {
                <app-fhir-v2-compare [target]="target()" [registryId]="selectedRegistryId()" (sent)="onSent($event)" />
              }
            </p-tabpanel>
          }
          <p-tabpanel value="get">
            <div class="panes">
              <app-fhir-get
                [tenantId]="target().tenantId"
                [registryId]="selectedRegistryId()"
                resourceType="Patient"
                [resourceId]="registryIds()['Patient'] ?? ''"
              />
              <app-fhir-get
                [tenantId]="target().tenantId"
                [registryId]="selectedRegistryId()"
                resourceType="Immunization"
                [resourceId]="registryIds()['Immunization'] ?? ''"
              />
            </div>
          </p-tabpanel>
          <p-tabpanel value="qr">
            <!-- Built on first open, then kept so edits and codes survive tab switches. -->
            @if (qrOpened()) {
              <app-fhir-qr-code
                [target]="target()"
                [resourceType]="qrSource().type"
                [resource]="qrSource().loaded.text"
                [loading]="qrSource().loaded.loading"
                [loadError]="qrSource().loaded.error"
              />
            }
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    </div>
  `,
  styles: `
    .fhir-send {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .registry {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      max-width: 24rem;
    }
    .registry label {
      font-size: 0.8rem;
      font-weight: 500;
    }
    .panes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(28rem, 100%), 1fr));
      gap: 1.5rem;
      padding-top: 0.5rem;
    }
  `,
})
export class FhirSendDialogComponent {
  private readonly store = inject(Store);
  private readonly resources = inject(FhirResourceService);

  readonly target = input.required<FhirSendTarget>();
  /** After each send: the host refreshes what the registry's answer changed (feedback). */
  readonly sent = output<FhirSentEvent>();

  private readonly registries = this.store.selectSignal(selectAllRegistries);
  private readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  readonly registryOptions = computed(() =>
    this.registries().map((r) => ({id: r.id, name: r.name || `Registry ${r.id}`})),
  );
  /** An IIS to start on instead of the app's current one (e.g. a group's own IIS). */
  readonly registryId = input<number | null | undefined>(undefined);
  /** Starts on `registryId`, else the current IIS; changing it here does not change the app's current one. */
  readonly selectedRegistryId = linkedSignal<number | undefined>(
    () => this.registryId() ?? this.currentRegistryId() ?? undefined,
  );

  readonly sendContext = computed<FhirSendContext>(() => {
    const {tenantId, facilityId, patientId, vaccinationId} = this.target();
    return {tenantId, facilityId, patientId, vaccinationId};
  });

  readonly patient = signal<LoadedResource>(NOT_LOADED);
  readonly immunization = signal<LoadedResource>(NOT_LOADED);
  readonly ips = signal<LoadedResource>(NOT_LOADED);
  readonly compareOpened = signal(false);
  readonly qrOpened = signal(false);
  /** What the QR code tab signs, as in the old UI: the IPS bundle, otherwise the patient. */
  readonly qrSource = computed(() =>
    this.target().mode === 'ips'
      ? {type: 'Bundle', loaded: this.ips()}
      : {type: 'Patient', loaded: this.patient()},
  );
  /** Ids the registry gave the resources sent here, to read them back. */
  readonly registryIds = signal<Partial<Record<string, string>>>({});

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());

    effect((onCleanup) => {
      const {tenantId, facilityId, patientId, vaccinationId, mode} = this.target();
      const subscriptions =
        mode === 'ips'
          ? [loadInto(this.ips, this.resources.getPatientIps(tenantId, facilityId, patientId))]
          : [
              loadInto(this.patient, this.resources.getPatientResource(tenantId, facilityId, patientId)),
              ...(vaccinationId
                ? [
                    loadInto(
                      this.immunization,
                      this.resources.getImmunizationResource(tenantId, facilityId, patientId, vaccinationId),
                    ),
                  ]
                : []),
            ];
      onCleanup(() => subscriptions.forEach((s) => s.unsubscribe()));
    });
  }

  onTab(tab: string | number | undefined): void {
    if (tab === 'compare') {
      this.compareOpened.set(true);
    }
    if (tab === 'qr') {
      this.qrOpened.set(true);
    }
  }

  onSent(event: FhirSentEvent): void {
    const id = readEhrFhirOutcome(event.response.body)?.id;
    if (event.response.ok && id) {
      this.registryIds.update((ids) => ({...ids, [event.resourceType]: id}));
    }
    this.sent.emit(event);
  }
}
