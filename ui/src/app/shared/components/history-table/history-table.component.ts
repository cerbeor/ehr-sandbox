import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID} from '@angular/core';
import {TagModule} from 'primeng/tag';
import {Revision} from '../../../core/models';
import {parseApiDate} from '../../util/date';
import {dateSearchText, recordSearchText} from '../../util/search-text';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';

interface RevisionRow extends DataRow {
  /** The whole revision's values and its date as shown, for the search box (recordSearchText). */
  searchText: string;
  revisionType: string;
  revisedAt: Date | undefined;
  author: string;
  registry: string;
}

/** Audit revisions of a record, newest first. */
@Component({
  selector: 'app-history-table',
  standalone: true,
  imports: [DatePipe, TagModule, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="rows()"
      [columns]="columns"
      [loading]="loading()"
      [clickable]="false"
      [searchFields]="['searchText']"
      searchPlaceholder="Search history"
      emptyMessage="No recorded changes."
      loadingMessage="Loading history…"
    >
      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('revisionType') {
            <p-tag [value]="row.revisionType" severity="secondary" [rounded]="true" />
          }
          @case ('revisedAt') {
            {{ row.revisedAt ? (row.revisedAt | date: 'short') : '—' }}
          }
          @default {
            {{ row[column.field] || '—' }}
          }
        }
      </ng-template>
    </sui-data-table>
  `,
})
export class HistoryTableComponent {
  private readonly locale = inject(LOCALE_ID);
  readonly revisions = input.required<Revision<unknown>[]>();
  readonly loading = input(false);

  readonly columns: DataColumn[] = [
    {field: 'revisedAt', header: 'When', width: '12rem'},
    {field: 'revisionType', header: 'Change', width: '8rem'},
    {field: 'author', header: 'By'},
    {field: 'registry', header: 'Registry'},
  ];

  readonly rows = computed<RevisionRow[]>(() =>
    this.revisions().map((revision, index) => {
      const revisedAt = parseApiDate(revision.revisionInstant ?? revision.requiredRevisionInstant);
      return {
        id: revision.revisionNumber ?? revision.requiredRevisionNumber ?? index,
        searchText: recordSearchText(revision, dateSearchText(revisedAt, 'short', this.locale)),
        revisionType: revision.metadata?.revisionType ?? '',
        revisedAt,
        author: revision.metadata?.delegate?.user ?? '',
        registry: revision.metadata?.delegate?.immunizationRegistryId ?? '',
      };
    }),
  );
}
