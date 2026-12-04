import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID} from '@angular/core';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {Feedback} from '../../../core/models';
import {hl7LocationLabel} from '../../forms/form-config';
import {parseApiDate} from '../../util/date';
import {dateSearchText, recordSearchText} from '../../util/search-text';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';

interface FeedbackRow extends DataRow {
  /** The whole record's values, its HL7 locations and its date as shown, for the search box (recordSearchText). */
  searchText: string;
  feedback: Feedback;
  severity: string;
  code: string;
  content: string;
  location: string;
  reported: Date | undefined;
}

/** Severities the registry reports, mapped to a tag colour. */
function severityTone(severity: string): 'danger' | 'warn' | 'info' | 'secondary' {
  switch (severity.toUpperCase()) {
    case 'ERROR':
      return 'danger';
    case 'WARN':
    case 'WARNING':
      return 'warn';
    case 'NOTICE':
    case 'INFO':
      return 'info';
    default:
      return 'secondary';
  }
}

/** Data quality issues reported by the registry, for any scope. */
@Component({
  selector: 'app-feedback-table',
  standalone: true,
  imports: [DatePipe, TagModule, TooltipModule, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="rows()"
      [columns]="columns"
      [loading]="loading()"
      [paginated]="paginated()"
      [scrollable]="scrollable()"
      [clickable]="false"
      [searchFields]="['searchText']"
      searchPlaceholder="Search issues"
      emptyMessage="No issues reported."
      loadingMessage="Loading issues…"
    >
      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('severity') {
            <p-tag
              [value]="row.severity || '—'"
              [severity]="tone(row.severity)"
              [rounded]="true"
            />
          }
          @case ('reported') {
            {{ row.reported ? (row.reported | date: 'short') : '—' }}
          }
          @default {
            {{ row[column.field] || '—' }}
          }
        }
      </ng-template>
    </sui-data-table>
  `,
})
export class FeedbackTableComponent {
  private readonly locale = inject(LOCALE_ID);
  readonly feedbacks = input.required<Feedback[]>();
  readonly loading = input(false);
  readonly paginated = input(true);
  readonly scrollable = input(false);

  readonly columns: DataColumn[] = [
    {field: 'severity', header: 'Severity', width: '7rem'},
    {field: 'code', header: 'Code', mono: true, width: '7rem'},
    {field: 'content', header: 'Issue'},
    {field: 'location', header: 'HL7 location', mono: true, width: '9rem'},
    {field: 'reported', header: 'Reported', width: '11rem'},
  ];

  readonly rows = computed<FeedbackRow[]>(() =>
    this.feedbacks().map((feedback, index) => {
      const location = (feedback.hl7Locations ?? []).map(hl7LocationLabel).filter(Boolean).join(', ');
      const reported = parseApiDate(feedback.timestamp ? new Date(feedback.timestamp) : undefined);
      return {
        feedback,
        id: feedback.id ?? index,
        searchText: recordSearchText(feedback, location, dateSearchText(reported, 'short', this.locale)),
        severity: feedback.severity ?? '',
        code: feedback.code ?? '',
        content: feedback.content ?? '',
        location,
        reported,
      };
    }),
  );

  tone(severity: string): 'danger' | 'warn' | 'info' | 'secondary' {
    return severityTone(severity);
  }
}
