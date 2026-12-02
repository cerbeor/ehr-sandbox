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
  WritableSignal,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {SelectModule} from 'primeng/select';
import {TabsModule} from 'primeng/tabs';
import {Observable} from 'rxjs';
import {FhirSendContext, readEhrFhirOutcome} from '../../core/services/fhir/fhir-client.service';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {FhirGetComponent} from './fhir-get.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';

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

interface LoadedResource {
  text: string;
  loading: boolean;
  error: string | null;
}

const EMPTY: LoadedResource = {text: '', loading: false, error: null};

/**
 * FHIR send dialog behind the patient and immunization row tools: pick the
 * target IIS, then send the record's FHIR resources (each editable, sent as
 * typed) or read them back. Recreates the old UI's `app-fhir-messaging`;
 * its HL7v2 comparison and QR code tabs are not part of it.
 */
@Component({
  selector: 'app-fhir-send-dialog',
  imports: [FormsModule, SelectModule, TabsModule, FhirPostComponent, FhirGetComponent],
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

      <p-tabs value="send">
        <p-tablist>
          <p-tab value="send">Send to IIS</p-tab>
          <p-tab value="get">Get from IIS</p-tab>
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
  /** Starts on the current IIS; changing it here does not change the app's current one. */
  readonly selectedRegistryId = linkedSignal<number | undefined>(() => this.currentRegistryId() ?? undefined);

  readonly sendContext = computed<FhirSendContext>(() => {
    const {tenantId, facilityId, patientId, vaccinationId} = this.target();
    return {tenantId, facilityId, patientId, vaccinationId};
  });

  readonly patient = signal<LoadedResource>(EMPTY);
  readonly immunization = signal<LoadedResource>(EMPTY);
  readonly ips = signal<LoadedResource>(EMPTY);
  /** Ids the registry gave the resources sent here, to read them back. */
  readonly registryIds = signal<Partial<Record<string, string>>>({});

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());

    effect((onCleanup) => {
      const {tenantId, facilityId, patientId, vaccinationId, mode} = this.target();
      const subscriptions =
        mode === 'ips'
          ? [this.load(this.ips, this.resources.getPatientIps(tenantId, facilityId, patientId))]
          : [
              this.load(this.patient, this.resources.getPatientResource(tenantId, facilityId, patientId)),
              ...(vaccinationId
                ? [
                    this.load(
                      this.immunization,
                      this.resources.getImmunizationResource(tenantId, facilityId, patientId, vaccinationId),
                    ),
                  ]
                : []),
            ];
      onCleanup(() => subscriptions.forEach((s) => s.unsubscribe()));
    });
  }

  onSent(event: FhirSentEvent): void {
    const id = readEhrFhirOutcome(event.response.body)?.id;
    if (event.response.ok && id) {
      this.registryIds.update((ids) => ({...ids, [event.resourceType]: id}));
    }
    this.sent.emit(event);
  }

  private load(target: WritableSignal<LoadedResource>, source: Observable<string>) {
    target.set({...EMPTY, loading: true});
    return source.subscribe({
      next: (text) => target.set({text, loading: false, error: null}),
      error: (error: unknown) =>
        target.set({text: '', loading: false, error: `Could not build the resource: ${describe(error)}`}),
    });
  }
}

function describe(error: unknown): string {
  const e = error as {status?: number; error?: unknown; message?: string};
  if (typeof e?.error === 'string' && e.error) {
    return e.error;
  }
  return e?.message ?? String(error);
}
