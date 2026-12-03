import {ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {SelectModule} from 'primeng/select';
import {FhirSendContext, readEhrFhirOutcome} from '../../core/services/fhir/fhir-client.service';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {FhirGetComponent} from './fhir-get.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import {LoadedResource, loadInto, NOT_LOADED} from './loaded-resource';

/**
 * `organization`: the facility as an Organization; `bundle`: all its patients
 * and immunizations as a transaction Bundle.
 */
export type FacilityFhirSendMode = 'organization' | 'bundle';

export interface FacilityFhirSendTarget {
  tenantId: number;
  facilityId: number;
  mode: FacilityFhirSendMode;
}

/** Dialog header for a target. */
export function facilityFhirSendTitle(target: FacilityFhirSendTarget | null): string {
  return target?.mode === 'bundle'
    ? 'Send FHIR bundle: all patients and immunizations'
    : 'Send FHIR resource: facility as Organization';
}

/**
 * FHIR send dialog behind the facility dashboard's tools: pick the target
 * IIS, then send the facility's Organization (and read it back), or its
 * export Bundle as a transaction. Each resource is editable and sent as
 * typed. Recreates the old UI's facility "FHIR" and "FHIR Bundle" buttons.
 */
@Component({
  selector: 'app-facility-fhir-send-dialog',
  imports: [FormsModule, SelectModule, FhirPostComponent, FhirGetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fhir-send">
      <div class="registry">
        <label for="facility-fhir-send-registry">Target IIS</label>
        <p-select
          inputId="facility-fhir-send-registry"
          [options]="registryOptions()"
          optionLabel="name"
          optionValue="id"
          [ngModel]="selectedRegistryId()"
          (ngModelChange)="selectedRegistryId.set($event ?? undefined)"
          placeholder="Pick an IIS"
          emptyMessage="No IIS connection: add one in Settings"
        />
      </div>

      <div class="panes">
        @if (target().mode === 'bundle') {
          <app-fhir-post
            [context]="sendContext()"
            [registryId]="selectedRegistryId()"
            resourceType="Bundle"
            operation="$transaction"
            [resource]="loaded().text"
            [loading]="loaded().loading"
            [loadError]="loaded().error"
            (sent)="onSent($event)"
          />
        } @else {
          <app-fhir-post
            [context]="sendContext()"
            [registryId]="selectedRegistryId()"
            resourceType="Organization"
            [resource]="loaded().text"
            [loading]="loaded().loading"
            [loadError]="loaded().error"
            (sent)="onSent($event)"
          />
          <app-fhir-get
            [tenantId]="target().tenantId"
            [registryId]="selectedRegistryId()"
            resourceType="Organization"
            [resourceId]="registryIds()['Organization'] ?? ''"
          />
        }
      </div>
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
    }
  `,
})
export class FacilityFhirSendDialogComponent {
  private readonly store = inject(Store);
  private readonly resources = inject(FhirResourceService);

  readonly target = input.required<FacilityFhirSendTarget>();
  /** After each send: the host refreshes what the registry's answer changed (feedback). */
  readonly sent = output<FhirSentEvent>();

  private readonly registries = this.store.selectSignal(selectAllRegistries);
  private readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  readonly registryOptions = computed(() =>
    this.registries().map((r) => ({id: r.id, name: r.name || `Registry ${r.id}`})),
  );
  /** Starts on the current IIS; changing it here does not change the app's current one. */
  readonly selectedRegistryId = linkedSignal<number | undefined>(() => this.currentRegistryId() ?? undefined);

  readonly sendContext = computed<FhirSendContext>(() => ({
    tenantId: this.target().tenantId,
    facilityId: this.target().facilityId,
  }));

  /** The Organization or the export Bundle, by mode. */
  readonly loaded = signal<LoadedResource>(NOT_LOADED);
  /** Ids the registry gave the resources sent here, to read them back. */
  readonly registryIds = signal<Partial<Record<string, string>>>({});

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());

    effect((onCleanup) => {
      const {tenantId, facilityId, mode} = this.target();
      const source =
        mode === 'bundle'
          ? this.resources.getFacilityExportBundle(tenantId, facilityId)
          : this.resources.getOrganizationResource(tenantId, facilityId);
      const subscription = loadInto(this.loaded, source);
      onCleanup(() => subscription.unsubscribe());
    });
  }

  onSent(event: FhirSentEvent): void {
    const id = readEhrFhirOutcome(event.response.body)?.id;
    if (event.response.ok && id) {
      this.registryIds.update((ids) => ({...ids, [event.resourceType]: id}));
    }
    this.sent.emit(event);
  }
}
