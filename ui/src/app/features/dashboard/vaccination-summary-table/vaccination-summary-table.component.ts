import {DatePipe} from '@angular/common';
import {IssuesBadgeComponent} from '../../../shared/components/issues-dialog/issues-badge.component';
import {IssuesDialogComponent, IssuesTarget} from '../../../shared/components/issues-dialog/issues-dialog.component';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, output, signal} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {VaccinationEvent} from '../../../core/models';
import {RecordToolAction, VACCINATION_TOOLS} from '../../../shared/components/record-tools/record-tools.config';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {parseApiDate} from '../../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../../shared/util/search-text';
import {Store} from '@ngrx/store';
import {selectCodeSet} from '../../../core/store/code-maps/code-maps.selectors';

export interface VaccinationToolRequest {
  action: RecordToolAction;
  vaccination: VaccinationEvent;
}

/**
 * Flattened row, so each column sorts on the value it displays rather than
 * on a path into the nested `vaccine` object.
 */
interface VaccinationRow extends DataRow {
  vaccination: VaccinationEvent;
  id: number;
  administeredDate: Date | undefined;
  /** What the search matches: the whole record, the CVX label and the date as shown and as ISO. */
  searchText: string;
  cvx: string;
  lot: string;
  status: string;
  issues: number;
}

@Component({
  selector: 'app-vaccination-summary-table',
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
      [paginated]="false"
      [scrollable]="true"
      [clickable]="false"
      [searchFields]="['searchText']"
      searchPlaceholder="Search immunizations"
      emptyMessage="No immunizations recorded for this patient."
      loadingMessage="Loading immunizations…"
    >
      <ng-container toolbar>
        <p-button
          icon="pi pi-plus"
          label="New immunization"
          size="small"
          [disabled]="!canEdit()"
          [pTooltip]="canEdit() ? 'Record an immunization' : 'Select a patient first'"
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
          @case ('administeredDate') {
            {{ row.administeredDate ? (row.administeredDate | date: 'mediumDate') : '—' }}
          }
          @case ('issues') {
            <app-issues-badge
              [count]="row.issues"
              (open)="issuesTarget.set({label: 'Immunization ' + (row.cvx ? 'CVX ' + row.cvx : '#' + row.id), vaccinationId: row.id})"
            />
          }
          @default {
            {{ row[column.field] || '—' }}
          }
        }
      </ng-template>

      <ng-template #expansion let-row>
        <sui-record-tools
          [tools]="vaccinationTools"
          (toolSelect)="toolSelect.emit({action: $event, vaccination: row.vaccination})"
        />
      </ng-template>
    </sui-data-table>

    <app-issues-dialog [target]="issuesTarget()" (closed)="issuesTarget.set(null)" />
  `,
  styleUrl: './vaccination-summary-table.component.scss',
})
export class VaccinationSummaryTableComponent {
  /** The record whose issues the dialog shows. */
  readonly issuesTarget = signal<IssuesTarget | null>(null);

  readonly vaccinations = input.required<VaccinationEvent[]>();
  readonly loading = input(false);
  /** False until a patient is selected. */
  readonly canEdit = input(false);

  readonly toolSelect = output<VaccinationToolRequest>();
  readonly create = output<void>();
  readonly populate = output<void>();

  readonly vaccinationTools = VACCINATION_TOOLS;

  /** Every column is sortable; `field` names a flat key on VaccinationRow. */
  readonly columns: DataColumn[] = [
    {field: 'administeredDate', header: 'Administered'},
    {field: 'cvx', header: 'CVX', mono: true},
    {field: 'lot', header: 'Lot', mono: true},
    {field: 'status', header: 'Status'},
    {field: 'issues', header: 'Issues'},
  ];

  private readonly locale = inject(LOCALE_ID);

  /** CVX names, so a search for "influenza" finds code 140, as in the old UI. */
  private readonly cvxCodes = inject(Store).selectSignal(selectCodeSet('VACCINATION_CVX_CODE'));

  readonly rows = computed<VaccinationRow[]>(() => {
    const cvxLabels = this.cvxCodes();
    return this.vaccinations().map((vaccination) => {
      const administeredDate = parseApiDate(vaccination.vaccine?.administeredDate);
      return {
        vaccination,
        id: vaccination.id ?? -1,
        administeredDate,
        searchText: recordSearchText(
          vaccination,
          cvxLabels?.[vaccination.vaccine?.vaccineCvxCode ?? '']?.label,
          dateSearchText(administeredDate, 'mediumDate', this.locale),
        ),
        cvx: vaccination.vaccine?.vaccineCvxCode ?? '',
        lot: vaccination.vaccine?.lotNumber ?? '',
        status: vaccination.vaccine?.completionStatus ?? '',
        issues: vaccination.feedbacksCount ?? 0,
      };
    });
  });

  canPopulate(): boolean {
    return this.canEdit() && this.vaccinations().length === 0;
  }

  populateTooltip(): string {
    if (!this.canEdit()) {
      return 'Select a patient first';
    }
    return this.vaccinations().length
      ? 'Only available while the patient has no immunizations'
      : 'Populate with random immunizations';
  }
}
