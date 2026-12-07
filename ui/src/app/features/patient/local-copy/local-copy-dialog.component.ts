import {HttpParams} from '@angular/common/http';
import {ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, DataTableComponent, DataTableToolbarHost} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {CheckboxModule} from 'primeng/checkbox';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {TagModule} from 'primeng/tag';
import {catchError, map, of, switchMap} from 'rxjs';
import {Clinician, EhrPatient, Facility, Tenant, VaccinationEvent} from '../../../core/models';
import {FacilityService} from '../../../core/services/facility.service';
import {PatientService} from '../../../core/services/patient.service';
import {VaccinationService} from '../../../core/services/vaccination.service';
import {recordSearchText} from '../../../shared/util/search-text';
import {tenantLabel} from '../../../core/store/tenant/tenant-label';
import {selectAllTenants} from '../../../core/store/tenant/tenant.selectors';

/** What to copy: a patient, or one of its immunizations (copied with the patient). */
export interface LocalCopyTarget {
  tenantId: number;
  facilityId: number;
  patientId: number;
  vaccination?: VaccinationEvent;
  label: string;
}

/** The backend's audit parameters: it records where a copy came from, and finds earlier copies by them. */
export const COPIED_ENTITY_ID = 'copied_entity_id';
export const COPIED_FACILITY_ID = 'copied_facility_id';

interface CopyResult {
  state: 'copying' | 'done' | 'error';
  patientId?: number;
  /** The facility already held a copy, or the original: the backend answered 202 with its id. */
  existed?: boolean;
  /** Clinicians belong to a tenant: a copy to another tenant creates them there. */
  cliniciansCreated?: boolean;
  message?: string;
}

interface FacilityRow extends DataRow {
  searchText: string;
  facility: Facility;
  tenantId: number;
  name: string;
  tenant: string;
  parent: string;
}

function tenantOf(facility: Facility, fallback: number): number {
  const tenant = facility.tenant;
  return typeof tenant === 'object' && tenant ? (tenant.id ?? fallback) : typeof tenant === 'number' ? tenant : fallback;
}

/**
 * The old UI's Local facility copy: the same patient, or one of its
 * immunizations with its patient, created in another of the user's
 * facilities, any tenant, to experiment with how an IIS merges records and
 * with subscriptions. The backend keeps one copy per facility (found through
 * the audit's copied ids): copying again, or back to where the patient came
 * from, answers with the patient already there.
 */
@Component({
  selector: 'app-local-copy-dialog',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonModule, CheckboxModule, DialogModule, MessageModule, TagModule, DataTableComponent],
  providers: [{provide: DataTableToolbarHost, useValue: null}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [header]="(target()?.vaccination ? 'Copy the immunization — ' : 'Copy the patient — ') + (target()?.label ?? '')"
      [visible]="!!target()"
      (visibleChange)="$event || closed.emit()"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="true"
      appendTo="body"
      styleClass="messaging-dialog"
    >
      @if (target(); as t) {
        <div class="local-copy">
          <p class="hint">
            Creates a record with the same information in another of your facilities, to experiment with how
            an IIS merges information and with subscriptions. A facility keeps one copy of a patient: copying
            again, or back to where the patient was copied from, reuses the patient already there.
          </p>
          @if (t.vaccination) {
            <p class="hint">
              The immunization is copied with its patient, and copied again each time. Clinicians belong to a
              tenant: in the same tenant the copy names the same clinicians, in another one they are created there.
            </p>
            <div class="option">
              <p-checkbox inputId="local-copy-historical" [binary]="true" [ngModel]="historical()" (ngModelChange)="historical.set($event)" />
              <label for="local-copy-historical">Copy it as historical (primary source false)</label>
            </div>
          }
          @if (error(); as message) {
            <p-message severity="error" [text]="message" />
          }
          <sui-data-table
            [rows]="rows()"
            [columns]="columns"
            [loading]="loading()"
            [paginated]="false"
            [clickable]="false"
            [searchFields]="['searchText']"
            searchPlaceholder="Search facilities"
            emptyMessage="You have no other facility. Create one to copy to it."
          >
            <ng-template #cell let-row let-column="column">
              @switch (column.field) {
                @case ('copy') {
                  @let result = results()[row.id];
                  <div class="copy-cell">
                    <p-button
                      [label]="result?.state === 'done' ? 'Copy again' : 'Copy'"
                      icon="pi pi-copy"
                      size="small"
                      [outlined]="result?.state === 'done'"
                      [loading]="result?.state === 'copying'"
                      [disabled]="!patient()"
                      (onClick)="copy(row)"
                    />
                    @if (result?.state === 'done') {
                      <p-tag
                        [value]="result!.existed ? (t.vaccination ? 'Copied to the patient already there' : 'Already there') : 'Copied'"
                        [severity]="result!.existed && !t.vaccination ? 'secondary' : 'success'"
                        [rounded]="true"
                      />
                      <a
                        class="copy-link"
                        [routerLink]="['/t', row.tenantId, 'f', row.facility.id, 'patients', result!.patientId]"
                        (click)="closed.emit()"
                      >Patient #{{ result!.patientId }}</a>
                      @if (result!.cliniciansCreated) {
                        <small class="hint">its clinicians created in that tenant</small>
                      }
                    } @else if (result?.state === 'error') {
                      <small class="error">{{ result!.message }}</small>
                    }
                  </div>
                }
                @default {
                  {{ row[column.field] || '—' }}
                }
              }
            </ng-template>
          </sui-data-table>
        </div>
      }
    </p-dialog>
  `,
  styles: `
    .local-copy { display: flex; flex-direction: column; gap: 0.75rem; }
    .hint { margin: 0; font-size: 0.85rem; color: var(--app-text-muted); }
    .option { display: flex; align-items: center; gap: 0.5rem; }
    .copy-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .copy-link { color: var(--p-primary-color); font-weight: 550; text-decoration: none; }
    .copy-link:hover { text-decoration: underline; }
    .error { color: var(--app-danger); }
  `,
})
export class LocalCopyDialogComponent {
  private readonly facilities = inject(FacilityService);
  private readonly patients = inject(PatientService);
  private readonly vaccinations = inject(VaccinationService);
  private readonly tenants = inject(Store).selectSignal(selectAllTenants);

  readonly target = input<LocalCopyTarget | null>(null);
  readonly closed = output<void>();

  /** As in the old dialog: a copied immunization is historical unless unticked. */
  readonly historical = signal(true);
  readonly patient = signal<EhrPatient | null>(null);
  readonly allFacilities = signal<Facility[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | undefined>(undefined);
  readonly results = signal<Record<number, CopyResult>>({});

  readonly columns: DataColumn[] = [
    {field: 'name', header: 'Facility'},
    {field: 'tenant', header: 'Tenant'},
    {field: 'parent', header: 'Parent facility'},
    {field: 'copy', header: ''},
  ];

  /** Every facility of the user but the current one. */
  readonly rows = computed<FacilityRow[]>(() => {
    const target = this.target();
    if (!target) return [];
    const all = this.allFacilities();
    // The API writes a tenant in full once, then by its id: name them from those and from the store.
    const tenants = new Map<number, Tenant>();
    for (const facility of all) {
      if (typeof facility.tenant === 'object' && facility.tenant?.id !== undefined) tenants.set(facility.tenant.id, facility.tenant);
    }
    for (const tenant of this.tenants()) if (tenant.id !== undefined) tenants.set(tenant.id, tenant);
    return all
      .filter((facility) => facility.id !== target.facilityId)
      .map((facility) => {
        const tenantId = tenantOf(facility, target.tenantId);
        const tenant = tenants.has(tenantId) ? tenantLabel(tenants.get(tenantId)) : `Tenant ${tenantId}`;
        const parentId = typeof facility.parentFacility === 'object' ? facility.parentFacility?.id : facility.parentFacility;
        const parent = all.find((f) => f.id === parentId)?.nameDisplay ?? (parentId ? `Facility ${parentId}` : '');
        const name = facility.nameDisplay || `Facility ${facility.id}`;
        return {
          id: facility.id ?? -1,
          searchText: recordSearchText({name, tenant, parent}),
          facility,
          tenantId,
          name,
          tenant,
          parent,
        };
      });
  });

  constructor() {
    effect(() => {
      const target = this.target();
      untracked(() => {
        this.results.set({});
        this.error.set(undefined);
        this.historical.set(true);
        if (target) this.load(target);
      });
    });
  }

  copy(row: FacilityRow): void {
    const target = this.target();
    const patient = this.patient();
    if (!target || !patient || row.facility.id === undefined) return;
    const facilityId = row.facility.id;
    this.setResult(facilityId, {state: 'copying'});

    const patientParams = new HttpParams()
      .set(COPIED_FACILITY_ID, target.facilityId)
      .set(COPIED_ENTITY_ID, patient.id ?? '');
    const patientCopy = {...structuredClone(patient), id: undefined, facility: undefined} as EhrPatient;

    this.patients
      .postPatient(row.tenantId, facilityId, patientCopy, patientParams)
      .pipe(
        switchMap((response) => {
          const copiedPatientId = Number(response.body);
          const result: CopyResult = {state: 'done', patientId: copiedPatientId, existed: response.status === 202};
          const vaccination = target.vaccination;
          if (!vaccination) return of(result);
          const otherTenant = row.tenantId !== target.tenantId;
          const copy = structuredClone(vaccination);
          // Another tenant: without their ids, the backend creates the clinicians in that tenant.
          const clinician = (c?: Clinician) => (otherTenant && c ? {...c, id: undefined} : c);
          const vaccinationCopy: VaccinationEvent = {
            ...copy,
            id: undefined,
            patient: undefined,
            vaccine: {...copy.vaccine, id: undefined, vaccinationEvents: undefined},
            administeringClinician: clinician(copy.administeringClinician),
            enteringClinician: clinician(copy.enteringClinician),
            orderingClinician: clinician(copy.orderingClinician),
            ...(this.historical() ? {primarySource: false} : {}),
          };
          const cliniciansCreated =
            otherTenant && !!(copy.administeringClinician || copy.enteringClinician || copy.orderingClinician);
          const params = new HttpParams().set(COPIED_FACILITY_ID, target.facilityId).set(COPIED_ENTITY_ID, vaccination.id ?? '');
          return this.vaccinations
            .postVaccination(row.tenantId, facilityId, copiedPatientId, vaccinationCopy, params)
            .pipe(map(() => ({...result, cliniciansCreated})));
        }),
        catchError((err) => of<CopyResult>({state: 'error', message: `Not copied: ${this.errorText(err)}`})),
      )
      .subscribe((result) => this.setResult(facilityId, result));
  }

  private setResult(facilityId: number, result: CopyResult): void {
    this.results.update((results) => ({...results, [facilityId]: result}));
  }

  private load(target: LocalCopyTarget): void {
    this.loading.set(true);
    this.patient.set(null);
    this.patients.readPatient(target.tenantId, target.facilityId, target.patientId).subscribe({
      next: (patient) => this.patient.set(patient),
      error: (err) => this.error.set(`The patient could not be read: ${this.errorText(err)}`),
    });
    this.facilities.readAllFacilities().subscribe({
      next: (facilities) => {
        // An older backend sends a null for each tenant without facilities.
        this.allFacilities.set((facilities ?? []).filter((facility): facility is Facility => !!facility));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(`Your facilities could not be read: ${this.errorText(err)}`);
        this.loading.set(false);
      },
    });
  }

  private errorText(err: unknown): string {
    const error = (err as {error?: unknown})?.error;
    if (typeof error === 'string' && error.trim()) return error;
    if (error && typeof error === 'object' && typeof (error as {message?: unknown}).message === 'string') {
      return (error as {message: string}).message;
    }
    return (err as {message?: string})?.message ?? String(err);
  }
}
