import {DatePipe} from '@angular/common';
import {IssuesBadgeComponent} from '../../../shared/components/issues-dialog/issues-badge.component';
import {IssuesDialogComponent, IssuesTarget} from '../../../shared/components/issues-dialog/issues-dialog.component';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, output, signal} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrPatient} from '../../../core/models';
import {PATIENT_TOOLS, RecordToolAction} from '../../../shared/components/record-tools/record-tools.config';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../../shared/util/search-text';

export interface PatientToolRequest {
  action: RecordToolAction;
  patient: EhrPatient;
}

/**
 * Flattened row. Sorting and filtering operate on these fields rather than on
 * the nested patient, so every column sorts on exactly the value displayed —
 * `names` is an array whose preferred ('L') entry is not necessarily first.
 */
interface PatientRow extends DataRow {
  /** The whole record's values and the birth date as shown, for the search box (recordSearchText). */
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  birthDate: Date | undefined;
  sex: string;
  mrn: string;
  issues: number;
}

@Component({
  selector: 'app-patient-summary-table',
  standalone: true,
  imports: [
    IssuesBadgeComponent,
    IssuesDialogComponent,
    DatePipe,
    ButtonModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    RecordToolsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="rows()"
      [columns]="columns"
      [loading]="loading()"
      [activeId]="selectedId()"
      [paginated]="false"
      [scrollable]="true"
      [searchFields]="['searchText']"
      searchPlaceholder="Search patients"
      emptyMessage="No patients in this facility yet."
      loadingMessage="Loading patients…"
      (rowSelect)="patientSelect.emit($event.patient)"
    >
      <ng-container toolbar>
        <p-button
          icon="pi pi-plus"
          label="New patient"
          size="small"
          [disabled]="!canEdit()"
          [pTooltip]="canEdit() ? 'Create a patient' : 'Select a facility first'"
          tooltipPosition="bottom"
          (onClick)="create.emit()"
        />
        <p-button
          icon="pi pi-sparkles"
          label="Populate"
          size="small"
          [outlined]="true"
          severity="secondary"
          [disabled]="!canPopulate()"
          [pTooltip]="populateTooltip()"
          tooltipPosition="bottom"
          (onClick)="populate.emit()"
        />
      </ng-container>

      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('birthDate') {
            {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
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

      <ng-template #expansion let-row>
        <sui-record-tools
          [tools]="patientTools"
          (toolSelect)="toolSelect.emit({action: $event, patient: row.patient})"
        />
      </ng-template>
    </sui-data-table>

    <app-issues-dialog [target]="issuesTarget()" (closed)="issuesTarget.set(null)" />
  `,
  styleUrl: './patient-summary-table.component.scss',
})
export class PatientSummaryTableComponent {
  /** The record whose issues the dialog shows. */
  readonly issuesTarget = signal<IssuesTarget | null>(null);

  private readonly locale = inject(LOCALE_ID);
  readonly patients = input.required<EhrPatient[]>();
  readonly loading = input(false);
  readonly selectedId = input(-1);
  /** False until a facility is in the url — create/populate need one. */
  readonly canEdit = input(false);

  readonly patientSelect = output<EhrPatient>();
  readonly toolSelect = output<PatientToolRequest>();
  readonly create = output<void>();
  readonly populate = output<void>();

  readonly patientTools = PATIENT_TOOLS;

  /** Every column is sortable; `field` names a flat key on PatientRow. */
  readonly columns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'sex', header: 'Sex'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'issues', header: 'Issues'},
  ];

  readonly rows = computed<PatientRow[]>(() =>
    this.patients().map((patient) => {
      const birthDate = parseApiDate(patient.birthDate);
      return {
        patient,
        id: patient.id ?? -1,
        searchText: recordSearchText(
          patient,
          patientDisplayName(patient),
          dateSearchText(birthDate, 'mediumDate', this.locale),
        ),
        name: patientDisplayName(patient),
        birthDate,
        sex: patient.sex ?? '',
        mrn: patient.identifiers?.[0]?.value ?? '',
        issues: patient.feedbacksCount ?? 0,
      };
    }),
  );

  /** Populate seeds an empty facility, so it is offered only when empty. */
  canPopulate(): boolean {
    return this.canEdit() && this.patients().length === 0;
  }

  populateTooltip(): string {
    if (!this.canEdit()) {
      return 'Select a facility first';
    }
    return this.patients().length
      ? 'Only available while the facility is empty'
      : 'Populate with random patients';
  }
}
