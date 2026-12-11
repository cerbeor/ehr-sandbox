import {ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {ButtonModule} from 'primeng/button';
import {InputTextModule} from 'primeng/inputtext';
import {Subscription} from 'rxjs';
import {FhirClientService, fhirReadRoute} from '../../core/services/fhir/fhir-client.service';
import {FhirResponseComponent} from './fhir-response.component';

let nextId = 0;

/**
 * Reads one resource from the registry by its id, or searches by
 * `system|value`; the resource type `metadata` reads the registry's
 * CapabilityStatement. Recreates the old UI's `app-fhir-get`.
 */
@Component({
  selector: 'app-fhir-get',
  imports: [FormsModule, ButtonModule, InputTextModule, FhirResponseComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fhir-get">
      <div class="fields">
        <div class="field">
          <label [for]="uid + '-type'">Resource type</label>
          <input pInputText [id]="uid + '-type'" [ngModel]="resourceType()" (ngModelChange)="resourceType.set($event)" />
        </div>
        <div class="field">
          <label [for]="uid + '-id'">Id</label>
          <input
            pInputText
            [id]="uid + '-id'"
            [ngModel]="resourceId()"
            (ngModelChange)="resourceId.set($event)"
            placeholder="Registry id, or system|value"
          />
        </div>
      </div>
      <!-- The request on the left, Get at the right edge. -->
      <div class="actions">
        <code class="url">{{ routeLabel() }}</code>
        <p-button
          label="Get"
          icon="pi pi-download"
          [loading]="loading()"
          [disabled]="!registryId()"
          (onClick)="get()"
        />
      </div>
      @if (response(); as r) {
        <app-fhir-response [response]="r" />
      }
    </div>
  `,
  styles: `
    .fhir-get {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      min-width: 0;
    }
    .fields {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 0.75rem;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      flex: 1;
      min-width: 10rem;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .url {
      flex: 1;
      min-width: 0;
      font-size: 0.8rem;
      word-break: break-all;
    }
  `,
})
export class FhirGetComponent {
  private readonly fhirClient = inject(FhirClientService);
  private readonly destroyRef = inject(DestroyRef);

  readonly tenantId = input.required<number>();
  readonly registryId = input<number | null | undefined>(undefined);
  readonly initialResourceType = input('Patient', {alias: 'resourceType'});
  /** e.g. the id the registry gave a resource just sent. */
  readonly initialId = input('', {alias: 'resourceId'});

  protected readonly uid = `fhir-get-${nextId++}`;

  readonly resourceType = linkedSignal(() => this.initialResourceType());
  readonly resourceId = linkedSignal(() => this.initialId());
  readonly loading = signal(false);
  readonly response = signal<FhirRestResponse | null>(null);

  readonly routeLabel = computed(() => {
    const route = fhirReadRoute({
      tenantId: this.tenantId(),
      registryId: this.registryId() ?? 0,
      resourceType: this.resourceType(),
      id: this.resourceId(),
    });
    return `${route.method} ${route.path}`;
  });

  private pending?: Subscription;

  get(): void {
    const registryId = this.registryId();
    if (!registryId) {
      return;
    }
    this.pending?.unsubscribe();
    this.loading.set(true);
    this.response.set(null);
    this.pending = this.fhirClient
      .read({tenantId: this.tenantId(), registryId, resourceType: this.resourceType(), id: this.resourceId()})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.response.set(response);
        this.loading.set(false);
      });
  }
}
