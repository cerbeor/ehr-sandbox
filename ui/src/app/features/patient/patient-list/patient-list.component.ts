import {DatePipe} from '@angular/common';
import {IssuesBadgeComponent} from '../../../shared/components/issues-dialog/issues-badge.component';
import {IssuesDialogComponent, IssuesTarget} from '../../../shared/components/issues-dialog/issues-dialog.component';
import {ChangeDetectionStrategy, Component, computed, effect, inject, LOCALE_ID, signal} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrPatient} from '../../../core/models';
import {selectCurrentFacility} from '../../../core/store/facility/facility.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../../shared/util/search-text';
import {PatientFormComponent} from '../patient-form/patient-form.component';

interface PatientRow extends DataRow {
  /** The whole record's values, its name and birth date as shown, for the search box (recordSearchText). */
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  birthDate: Date | undefined;
  sex: string;
  mrn: string;
  groups: string[];
  issues: number;
}

/**
 * The facility's patients, as the Tenants and Facilities pages list theirs.
 * Picking a patient opens their page, /t/:tenantId/f/:facilityId/patients/:patientId.
 */
@Component({
  selector: 'app-patient-list',
  standalone: true,
  imports: [
    IssuesBadgeComponent,
    IssuesDialogComponent,
    DatePipe,
    RouterLink,
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    PatientFormComponent,
    ScopeIntroComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-patient">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-users"></i></span>
          <h1>Patients</h1>
          @if (facility(); as current) {
            <a
              class="scope-chip scope-facility"
              [routerLink]="['/t', tenantId(), 'f', facilityId(), 'facility']"
              pTooltip="Facility these patients are recorded in: open its page"
              tooltipPosition="bottom"
            >
              <i class="pi pi-building-columns"></i>{{ current.nameDisplay }}
            </a>
          }
        </div>
        <div class="header-actions">
          <p-button
            label="Populate"
            icon="pi pi-sparkles"
            severity="secondary"
            [outlined]="true"
            [disabled]="!canPopulate()"
            [pTooltip]="populateHint()"
            tooltipPosition="left"
            (onClick)="populate()"
          />
          <p-button label="New patient" icon="pi pi-plus" (onClick)="formOpen.set(true)" />
        </div>
      </header>

      <app-scope-intro
        level="patient"
        storageKey="patients"
        title="What a patient is"
        icon="pi pi-users"
        question="What is a patient?"
        [facts]="facts()"
      >
        Patients are the people this facility records, each with their immunizations. They are what
        the EHR sends to an IIS, in HL7v2 or FHIR, and the issues the IIS answers with come back on
        them. Pick one to open their page.
      </app-scope-intro>

      <sui-data-table
        [rows]="rows()"
        [columns]="columns"
        [loading]="loading()"
        [searchFields]="['searchText']"
        searchPlaceholder="Search patients"
        emptyMessage="No patients in this facility yet. Create one, or populate it with random patients."
        loadingMessage="Loading patients…"
        (rowSelect)="open($event.patient)"
      >
        <ng-template #cell let-row let-column="column">
          @switch (column.field) {
            @case ('birthDate') {
              {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
            }
            @case ('groups') {
              @if (row.groups.length) {
                <div class="groups">
                  @for (group of row.groups; track group) {
                    <p-tag [value]="group" severity="secondary" [rounded]="true" />
                  }
                </div>
              } @else {
                <span class="muted">—</span>
              }
            }
            @case ('issues') {
              <app-issues-badge
                [count]="row.issues"
                (open)="issuesTarget.set({label: row.name || 'Patient #' + row.id, patientId: row.id})"
              />
            }
            @default {
              {{ row[column.field] || '—' }}
            }
          }
        </ng-template>
      </sui-data-table>

      <app-issues-dialog [target]="issuesTarget()" (closed)="issuesTarget.set(null)" />

      <p-dialog
        header="New patient"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-patient-form (saved)="onSaved()" (cancelled)="formOpen.set(false)" />
        }
      </p-dialog>
    </div>
  `,
  styleUrl: './patient-list.component.scss',
})
export class PatientListComponent {
  /** The record whose issues the dialog shows. */
  readonly issuesTarget = signal<IssuesTarget | null>(null);

  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly facility = this.store.selectSignal(selectCurrentFacility);
  readonly patients = this.store.selectSignal(selectAllPatients);
  readonly loading = this.store.selectSignal(selectPatientsLoading);

  readonly formOpen = signal(false);

  readonly columns: DataColumn[] = [
    {field: 'id', header: 'ID', mono: true, width: '5rem'},
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'sex', header: 'Sex', width: '5rem'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'groups', header: 'Groups'},
    {field: 'issues', header: 'Issues', width: '6rem'},
  ];

  readonly rows = computed<PatientRow[]>(() =>
    this.patients().map((patient) => {
      const birthDate = parseApiDate(patient.birthDate);
      const name = patientDisplayName(patient);
      return {
        patient,
        id: patient.id ?? -1,
        searchText: recordSearchText(patient, name, dateSearchText(birthDate, 'mediumDate', this.locale)),
        name,
        birthDate,
        sex: patient.sex ?? '',
        mrn: patient.identifiers?.find((i) => i.type === 'MR')?.value ?? patient.identifiers?.[0]?.value ?? '',
        groups: (patient.groupNames ?? []).map(String),
        issues: patient.feedbacksCount ?? 0,
      };
    }),
  );

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Patients', value: this.rows().length},
    {label: 'With issues', value: this.rows().filter((row) => row.issues > 0).length},
    {label: 'Issues', value: this.rows().reduce((sum, row) => sum + row.issues, 0)},
  ]);

  /** Populate seeds an empty facility, as on the dashboard and the facility page. */
  readonly canPopulate = computed(() => !this.loading() && this.patients().length === 0);
  readonly populateHint = computed(() =>
    this.loading()
      ? 'Checking for patients…'
      : this.patients().length
        ? 'Only for a facility without patients'
        : 'Fill this facility with random patients',
  );

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) {
        this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
      }
    });
  }

  open(patient: EhrPatient): void {
    this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', patient.id]);
  }

  populate(): void {
    if (!this.canPopulate()) return;
    this.store.dispatch(PatientActions.populateFacility({tenantId: this.tenantId(), facilityId: this.facilityId()}));
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.store.dispatch(PatientActions.refresh());
  }
}
