import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {EhrGroup, EhrPatient, GroupMember} from '../../core/models';
import {parseApiDate} from '../../shared/util/date';
import {exitReasonLabel} from '../school-class/school-class.model';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {recordSearchText} from '../../shared/util/search-text';
import {STUDENT_TOOLS, StudentToolAction} from '../../shared/components/record-tools/record-tools.config';

export interface MemberRow extends DataRow {
  /** The whole record's values, for the search box (recordSearchText). */
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  mrn: string;
  /** The patient's membership, when the group lists it. */
  member?: GroupMember;
  /** The membership's period start, for sorting; shown with its end. */
  enrolled?: Date;
  enrolledTo?: Date;
  /** The exit reason, "Inactive", or empty. */
  status: string;
}

export function registryName(group: EhrGroup): string {
  return (group.immunizationRegistry as {name?: string} | undefined)?.name ?? '';
}

export function facilityName(group: EhrGroup): string {
  const facility = group.facility as {nameDisplay?: string} | number | undefined;
  return facility && typeof facility === 'object' ? (facility.nameDisplay ?? '') : '';
}

export function memberRows(group: EhrGroup | undefined): MemberRow[] {
  return (group?.patientList ?? []).map((patient) => {
    const member = group?.members?.find((m) => m.patientId === patient.id);
    const status = member?.exitReason ? exitReasonLabel(member.exitReason) : member?.inactive ? 'Inactive' : '';
    return {
      patient,
      id: patient.id ?? -1,
      searchText: recordSearchText(patient, patientDisplayName(patient), status),
      name: patientDisplayName(patient) || '—',
      mrn: patient.identifiers?.find((identifier) => identifier.type === 'MR')?.value ?? patient.identifiers?.[0]?.value ?? '',
      member,
      enrolled: parseApiDate(member?.periodStart),
      enrolledTo: parseApiDate(member?.periodEnd),
      status,
    };
  });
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

/**
 * A group's members, with Add patient in the toolbar and a remove button per
 * row. A school class's students instead open, as the summary tables' rows do,
 * on their tools: Open patient, Message, Edit enrollment, Remove.
 */
@Component({
  selector: 'app-group-members',
  standalone: true,
  imports: [DatePipe, ButtonModule, TagModule, TooltipModule, DataTableComponent, RecordToolsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="members()"
      [columns]="columns()"
      [loading]="false"
      [paginated]="false"
      [searchFields]="['searchText']"
      [searchPlaceholder]="text().search"
      [emptyMessage]="text().empty"
      [clickable]="kind() === 'schoolClass'"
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
          @case ('enrolled') {
            @if (row.enrolled || row.enrolledTo) {
              <span class="period">{{ row.enrolled ? (row.enrolled | date: 'mediumDate') : '…' }} – {{ row.enrolledTo ? (row.enrolledTo | date: 'mediumDate') : '…' }}</span>
            } @else {
              <span class="muted">—</span>
            }
          }
          @case ('status') {
            @if (row.status) {
              <p-tag [value]="row.status" severity="warn" [rounded]="true" />
            } @else {
              <span class="muted">Enrolled</span>
            }
          }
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
      @if (kind() === 'schoolClass') {
        <ng-template #expansion let-row>
          <sui-record-tools [tools]="studentTools" (toolSelect)="onStudentTool($event, row)" />
        </ng-template>
      }
    </sui-data-table>
  `,
  styles: `
    .period { white-space: nowrap; font-size: 0.85rem; }
    .muted { color: var(--app-text-muted); }
  `,
})
export class GroupMembersComponent {
  readonly members = input.required<MemberRow[]>();
  /** A group's members, or a school class's students: only the wording changes. */
  readonly kind = input<'group' | 'schoolClass'>('group');
  readonly text = computed(() => MEMBER_TEXTS[this.kind()]);
  readonly add = output<void>();
  readonly remove = output<MemberRow>();
  /** A school class's student: edit their enrollment. */
  readonly edit = output<MemberRow>();
  /** A school class's student: print and send their school class message. */
  readonly message = output<MemberRow>();
  /** A school class's student: open their patient dashboard. */
  readonly open = output<MemberRow>();

  readonly studentTools = STUDENT_TOOLS;

  onStudentTool(action: StudentToolAction, row: MemberRow): void {
    if (action === 'open') this.open.emit(row);
    else if (action === 'message') this.message.emit(row);
    else if (action === 'enrollment') this.edit.emit(row);
    else this.remove.emit(row);
  }

  /** A school class's students show their enrollment and its status too. */
  readonly columns = computed(() => (this.kind() === 'schoolClass' ? SCHOOL_CLASS_MEMBER_COLUMNS : GROUP_MEMBER_COLUMNS));
}

const GROUP_MEMBER_COLUMNS: DataColumn[] = [
  {field: 'mrn', header: 'MRN', mono: true, width: '10rem'},
  {field: 'name', header: 'Name'},
  {field: 'remove', header: '', noSort: true, width: '4rem'},
];

const SCHOOL_CLASS_MEMBER_COLUMNS: DataColumn[] = [
  {field: 'mrn', header: 'MRN', mono: true, width: '8rem'},
  {field: 'name', header: 'Name'},
  {field: 'enrolled', header: 'Enrolled'},
  {field: 'status', header: 'Status', width: '9rem'},
];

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
