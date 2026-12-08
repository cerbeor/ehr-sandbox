import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {EhrGroup, EhrPatient} from '../../core/models';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {recordSearchText} from '../../shared/util/search-text';

export interface MemberRow extends DataRow {
  /** The whole record's values, for the search box (recordSearchText). */
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  mrn: string;
}

export function registryName(group: EhrGroup): string {
  return (group.immunizationRegistry as {name?: string} | undefined)?.name ?? '';
}

export function facilityName(group: EhrGroup): string {
  const facility = group.facility as {nameDisplay?: string} | number | undefined;
  return facility && typeof facility === 'object' ? (facility.nameDisplay ?? '') : '';
}

export function memberRows(group: EhrGroup | undefined): MemberRow[] {
  return (group?.patientList ?? []).map((patient) => ({
    patient,
    id: patient.id ?? -1,
    searchText: recordSearchText(patient, patientDisplayName(patient)),
    name: patientDisplayName(patient) || '—',
    mrn: patient.identifiers?.find((identifier) => identifier.type === 'MR')?.value ?? patient.identifiers?.[0]?.value ?? '',
  }));
}

export function characteristicLabel(c: NonNullable<EhrGroup['ehrGroupCharacteristics']>[number]): string {
  const parts = [c.codeSystem, c.codeValue, c.value].filter(Boolean);
  return parts.join(' · ') + (c.exclude ? ' (exclude)' : '');
}

const MEMBER_TEXTS = {
  group: {
    noun: 'group',
    search: 'Search members',
    empty: 'No members in this group.',
    add: 'Add patient',
    addTooltip: 'Add patients of this facility to the group',
  },
  schoolClass: {
    noun: 'class',
    search: 'Search students',
    empty: 'No students in this class',
    add: 'Add student',
    addTooltip: 'Add patients of this facility to the class',
  },
};

/** A group's members, with Add patient in the toolbar and a remove button per row. */
@Component({
  selector: 'app-group-members',
  standalone: true,
  imports: [ButtonModule, TooltipModule, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="members()"
      [columns]="columns"
      [loading]="false"
      [paginated]="false"
      [searchFields]="['searchText']"
      [searchPlaceholder]="text().search"
      [emptyMessage]="text().empty"
      [clickable]="false"
    >
      <ng-container toolbar>
        <p-button
          icon="pi pi-user-plus"
          [label]="text().add"
          size="small"
          [pTooltip]="text().addTooltip"
          tooltipPosition="bottom"
          (onClick)="add.emit()"
        />
      </ng-container>
      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('remove') {
            <p-button
              icon="pi pi-times"
              size="small"
              severity="danger"
              [text]="true"
              [pTooltip]="'Remove from the ' + text().noun"
              tooltipPosition="left"
              [ariaLabel]="'Remove ' + row.name + ' from the ' + text().noun"
              (onClick)="remove.emit(row)"
            />
          }
          @default {
            {{ row[column.field] || '—' }}
          }
        }
      </ng-template>
    </sui-data-table>
  `,
})
export class GroupMembersComponent {
  readonly members = input.required<MemberRow[]>();
  /** A group's members, or a school class's students: only the wording changes. */
  readonly kind = input<'group' | 'schoolClass'>('group');
  readonly text = computed(() => MEMBER_TEXTS[this.kind()]);
  readonly add = output<void>();
  readonly remove = output<MemberRow>();

  readonly columns: DataColumn[] = [
    {field: 'mrn', header: 'MRN', mono: true, width: '10rem'},
    {field: 'name', header: 'Name'},
    {field: 'remove', header: '', noSort: true, width: '4rem'},
  ];
}

/** A group's identity: name, description, type, code, IIS, characteristics, identifiers. */
@Component({
  selector: 'app-group-info',
  standalone: true,
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let g = group();
    <dl class="details">
      <div class="detail"><dt>Name</dt><dd>{{ g.name || '—' }}</dd></div>
      <div class="detail"><dt>Description</dt><dd>{{ g.description || '—' }}</dd></div>
      <div class="detail"><dt>Type</dt><dd>{{ g.type || '—' }}</dd></div>
      <div class="detail"><dt>Code</dt><dd>{{ g.code || '—' }}</dd></div>
      <div class="detail"><dt>IIS</dt><dd>{{ iisName() || '—' }}</dd></div>
      <div class="detail"><dt>Managing facility</dt><dd>{{ managingFacility() || '—' }}</dd></div>
      @if (g.ehrGroupCharacteristics?.length) {
        <div class="detail detail--full">
          <dt>Characteristics</dt>
          <dd>
            <div class="characteristics">
              @for (c of g.ehrGroupCharacteristics; track $index) {
                <p-tag [value]="label(c)" severity="info" [rounded]="true" />
              }
            </div>
          </dd>
        </div>
      }
      @if (g.identifiers?.length) {
        <div class="detail detail--full">
          <dt>Identifiers</dt>
          <dd>
            @for (id of g.identifiers; track $index) {
              <span class="identifier">{{ id.type ?? '' }} {{ id.value ?? '' }} <span class="muted">{{ id.system ?? '' }}</span></span>
            }
          </dd>
        </div>
      }
    </dl>
  `,
  styles: `
    .details { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem 1rem; margin: 0; padding: 1rem; }
    .detail { display: flex; flex-direction: column; gap: 2px; }
    .detail--full { grid-column: 1 / -1; }
    .detail dt { font-size: 0.72rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--app-text-muted); }
    .detail dd { margin: 0; font-size: 0.88rem; }
    .characteristics { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .identifier { display: inline-flex; gap: 0.35rem; font-size: 0.85rem; }
    .muted { color: var(--app-text-muted); }
    @media (max-width: 992px) { .details { grid-template-columns: 1fr; } }
  `,
})
export class GroupInfoComponent {
  readonly group = input.required<EhrGroup>();
  readonly iisName = (): string => registryName(this.group());
  readonly managingFacility = (): string => facilityName(this.group());
  readonly label = characteristicLabel;
}
