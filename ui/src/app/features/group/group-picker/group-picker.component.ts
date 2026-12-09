import {ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal} from '@angular/core';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {DialogModule} from 'primeng/dialog';
import {TooltipModule} from 'primeng/tooltip';
import {EhrGroup, EhrPatient} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {PatientService} from '../../../core/services/patient.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {selectAllGroups} from '../../../core/store/group/group.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../../shared/util/date';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {isUnknownPatientError, UnknownPatient, UnknownPatientComponent} from '../unknown-patient/unknown-patient.component';
import {recordSearchText} from '../../../shared/util/search-text';

interface PickerRow extends DataRow {
  /** The whole record's values, for the search box (recordSearchText). */
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  mrn: string;
  birthDate: string;
  member: boolean;
}

/**
 * Adds the facility's patients to a group, several in one go: the dialog stays
 * open until Done. A patient already in the group cannot be added again, but
 * Force add sends the request anyway, to test how the backend and the IIS
 * answer a duplicate.
 */
@Component({
  selector: 'app-group-picker',
  standalone: true,
  imports: [ButtonModule, DialogModule, TagModule, TooltipModule, DataTableComponent, UnknownPatientComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="picker">
      <sui-data-table
        [rows]="rows()"
        [columns]="columns"
        [loading]="loading()"
        [searchFields]="['searchText']"
        searchPlaceholder="Search patients"
        emptyMessage="No patients in this facility."
        [clickable]="false"
      >
        <ng-template #cell let-row let-column="column">
          @switch (column.field) {
            @case ('action') {
              <div class="row-actions">
                @if (row.member) {
                  <p-tag value="In group" severity="secondary" [rounded]="true" />
                }
                <p-button
                  label="Add"
                  icon="pi pi-plus"
                  size="small"
                  [disabled]="row.member"
                  [loading]="isSending(row.id)"
                  [ariaLabel]="'Add ' + row.name"
                  (onClick)="add(row)"
                />
                @if (row.member) {
                  <p-button
                    label="Force add"
                    icon="pi pi-bolt"
                    size="small"
                    severity="warn"
                    [outlined]="true"
                    [loading]="isSending(row.id)"
                    pTooltip="Send the add request although the patient is already in the group (for testing)"
                    tooltipPosition="left"
                    [ariaLabel]="'Force add ' + row.name"
                    (onClick)="add(row, true)"
                  />
                }
              </div>
            }
            @default { {{ row[column.field] || '—' }} }
          }
        </ng-template>
      </sui-data-table>
      <footer class="picker-footer">
        <span class="picker-count">
          {{ memberCount() }} {{ memberCount() === 1 ? 'member' : 'members' }}@if (addedCount()) {, {{ addedCount() }} added here}
        </span>
        <p-button label="Done" icon="pi pi-check" (onClick)="closed.emit()" />
      </footer>
    </div>

    <p-dialog
      header="Patient unknown to the IIS"
      [visible]="!!unknown()"
      (visibleChange)="$event || unknown.set(null)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      [style]="{width: 'min(44rem, 96vw)'}"
    >
      @if (unknown(); as patient) {
        <app-unknown-patient
          [patient]="patient"
          [registryId]="registryId()"
          (retry)="retryUnknown()"
          (closed)="unknown.set(null)"
        />
      }
    </p-dialog>
  `,
  styles: [`
    .picker { display: flex; flex-direction: column; gap: 1rem; }
    /* One line: the tag and buttons inherit nowrap. */
    .row-actions { display: flex; align-items: center; justify-content: flex-end; gap: 0.5rem; white-space: nowrap; }
    .picker-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--app-border);
    }
    .picker-count { font-size: 0.85rem; color: var(--app-text-muted); }
  `],
})
export class GroupPickerComponent {
  private readonly store = inject(Store);
  private readonly groupService = inject(GroupService);
  private readonly patientService = inject(PatientService);
  private readonly messageService = inject(MessageService);

  /** The tenant and facility, when not the url's (the group steps tutorial has none in its url). */
  readonly tenantId = input<number | undefined>(undefined);
  readonly facilityId = input<number | undefined>(undefined);
  private readonly routeTenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly routeFacilityId = this.store.selectSignal(selectRouteFacilityId);
  protected readonly effectiveTenantId = computed(() => this.tenantId() ?? this.routeTenantId());
  protected readonly effectiveFacilityId = computed(() => this.facilityId() ?? this.routeFacilityId());
  readonly groupId = input.required<number>();
  /** After each add, with the group as the backend answered it. */
  readonly added = output<EhrGroup>();
  readonly closed = output<void>();

  readonly loading = signal(true);
  private readonly patients = signal<EhrPatient[]>([]);
  private readonly groups = this.store.selectSignal(selectAllGroups);
  /** Patients whose add request is on its way. */
  private readonly sending = signal<ReadonlySet<number>>(new Set());
  readonly addedCount = signal(0);

  /** Read from the store, which each add updates with the backend's answer. */
  private readonly group = computed(() => this.groups().find((g) => g.id === this.groupId()));
  private readonly memberIds = computed(() => new Set((this.group()?.patientList ?? []).map((p) => p.id)));
  /** The group's IIS, where an unknown patient is to be sent. */
  readonly registryId = computed(() => (this.group()?.immunizationRegistry as {id?: number} | undefined)?.id);
  /** A patient the IIS refused because it does not know them: offered to be sent first. */
  readonly unknown = signal<UnknownPatient | null>(null);
  private unknownRow: PickerRow | null = null;
  readonly memberCount = computed(() => this.memberIds().size);

  readonly columns: DataColumn[] = [
    {field: 'mrn', header: 'MRN', mono: true, width: '10rem'},
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date', width: '9rem'},
    {field: 'action', header: '', noSort: true, width: '20rem'},
  ];

  readonly rows = computed<PickerRow[]>(() => {
    const members = this.memberIds();
    return this.patients().map((p) => {
      // Date-only: parsed as a local date, or it shows the day before west of UTC.
      const birthDate = parseApiDate(p.birthDate)?.toLocaleDateString() ?? '';
      return {
        patient: p,
        id: p.id ?? -1,
        searchText: recordSearchText(p, patientDisplayName(p), birthDate),
        name: patientDisplayName(p) || '—',
        mrn: p.identifiers?.find((i) => i.type === 'MR')?.value ?? p.identifiers?.[0]?.value ?? '',
        birthDate,
        member: members.has(p.id),
      };
    });
  });

  constructor() {
    effect(() => {
      const tid = this.effectiveTenantId();
      const fid = this.effectiveFacilityId();
      if (tid > 0 && fid > 0) {
        this.loading.set(true);
        this.patientService.readPatients(tid, fid).subscribe({
          next: (patients) => { this.patients.set(patients); this.loading.set(false); },
          error: () => this.loading.set(false),
        });
      }
    });
  }

  isSending(patientId: number): boolean {
    return this.sending().has(patientId);
  }

  /** Adds one patient and stays open. `force` sends it even for a member. */
  add(row: PickerRow, force = false): void {
    const tid = this.effectiveTenantId();
    const fid = this.effectiveFacilityId();
    const gid = this.groupId();
    const pid = row.patient.id;
    if (tid <= 0 || fid <= 0 || gid <= 0 || !pid || this.isSending(pid)) return;
    if (row.member && !force) return;
    this.setSending(pid, true);
    this.groupService.addMember(tid, fid, gid, pid).subscribe({
      next: (updated) => {
        this.setSending(pid, false);
        this.store.dispatch(GroupActions.loadGroupSuccess({group: updated}));
        // A forced request for a member adds nobody.
        if (!row.member) this.addedCount.update((n) => n + 1);
        this.messageService.add({
          severity: 'success',
          summary: force ? 'Add request sent' : 'Patient added to group',
          detail: row.name,
          life: 2500,
        });
        this.added.emit(updated);
      },
      error: (err) => {
        this.setSending(pid, false);
        const reason: string = (typeof err?.error === 'string' && err.error.trim()) || err?.message || String(err);
        if (isUnknownPatientError(reason)) {
          this.unknownRow = row;
          this.unknown.set({tenantId: tid, facilityId: fid, patientId: pid, name: row.name, reason});
          return;
        }
        this.messageService.add({severity: 'error', summary: 'Add failed', detail: reason, life: 3500});
      },
    });
  }

  /** After sending the unknown patient: the same add again. */
  retryUnknown(): void {
    const row = this.unknownRow;
    this.unknown.set(null);
    this.unknownRow = null;
    // As it is now: a member by then needs no add.
    const current = row && (this.rows().find((r) => r.id === row.id) ?? row);
    if (current) this.add(current);
  }

  private setSending(patientId: number, on: boolean): void {
    this.sending.update((ids) => {
      const next = new Set(ids);
      if (on) next.add(patientId);
      else next.delete(patientId);
      return next;
    });
  }
}
