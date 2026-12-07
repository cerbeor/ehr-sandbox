import {DatePipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
  untracked,
} from '@angular/core';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, DataTableComponent, DataTableToolbarHost} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {TabsModule} from 'primeng/tabs';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {map, Observable, of, Subscription, switchMap} from 'rxjs';
import {EhrPatient, VaccinationEvent} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectGroupEntities} from '../../../core/store/group/group.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../../shared/util/search-text';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {PatientFormComponent} from '../../patient/patient-form/patient-form.component';
import {RemoteHistoryDialogComponent, RemoteHistoryTarget} from '../../patient/remote-history/remote-history-dialog.component';
import {MATCH_ORDER, mrnOf, PATIENT_MATCH_TAGS, PatientMatch, patientMatch} from '../../sh-links/patient-match';

/** A group whose bulk import has a result to compare. */
export interface BulkCompareTarget {
  tenantId: number;
  facilityId: number;
  groupId: number;
  label: string;
  /** The import's result: the bulk export's manifest, whose output lists its files. */
  result: string;
}

export interface ManifestFile {
  type: string;
  url: string;
}

/** The files a bulk export's manifest lists; none when it is not one. */
export function manifestFiles(result: string | null | undefined): ManifestFile[] {
  try {
    const output = JSON.parse(result ?? '')?.output;
    return Array.isArray(output) ? output.filter((file: ManifestFile) => file?.type && file?.url) : [];
  } catch {
    return [];
  }
}

function isVaccination(record: EhrPatient | VaccinationEvent): record is VaccinationEvent {
  return 'vaccine' in record && !!record.vaccine;
}

type Tab = 'patients' | 'immunizations';

interface PatientRow extends DataRow {
  searchText: string;
  patient: EhrPatient;
  name: string;
  birthDate: Date | undefined;
  mrn: string;
}

interface ReceivedPatientRow extends PatientRow {
  /** The strongest way a local patient matches it. */
  best: PatientMatch | null;
}

interface LocalPatientRow extends PatientRow {
  member: boolean;
  /** How it matches the selected received patient. */
  match: PatientMatch | null;
}

interface HistoryRow extends PatientRow {
  member: boolean;
  received: number;
}

/**
 * The old UI's Bulk import merging menu: what a group's bulk import brought
 * back from the IIS, compared with this facility's records. The Patient file
 * is read before the Immunization file: reading the patients is how the
 * backend learns which remote patient is which local one, and it sends back
 * only the immunizations of matched patients, each with the local patient's
 * id. Patients are matched here as on the SH Links page (same identifier,
 * else same name and birth date); importing or merging one opens the patient
 * form, and a patient's received immunizations go to the Remote history
 * dialog. Nothing is saved until a form is.
 */
@Component({
  selector: 'app-bulk-compare-dialog',
  standalone: true,
  imports: [
    DatePipe,
    ButtonModule,
    DialogModule,
    MessageModule,
    TabsModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    DashboardPanelComponent,
    PatientFormComponent,
    RemoteHistoryDialogComponent,
  ],
  // Whatever card hosts the dialog, its tables don't belong in that card's header.
  providers: [{provide: DataTableToolbarHost, useValue: null}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [header]="'Compare and merge — ' + (target()?.label ?? '')"
      [visible]="!!target()"
      (visibleChange)="$event || closed.emit()"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="messaging-dialog"
    >
      @if (target()) {
        <div class="bulk-compare">
          <p class="hint">
            What the group's bulk import brought back from the IIS, beside this facility's records. Import or merge
            them; nothing is saved until you save a form.
          </p>
          @if (error(); as text) {
            <p-message severity="error" [text]="text" />
          }
          <p-tabs [value]="tab()" (valueChange)="tab.set($any($event))">
            <p-tablist>
              <p-tab value="patients">Patients</p-tab>
              <p-tab value="immunizations">Immunizations</p-tab>
            </p-tablist>
            <p-tabpanels>
              <p-tabpanel value="patients">
                <div class="tables">
                  <app-dashboard-panel title="Received patients" icon="pi pi-cloud-download" [count]="receivedRows().length" [loading]="reading()">
                    <sui-data-table
                      [rows]="receivedRows()"
                      [columns]="receivedColumns"
                      [paginated]="false"
                      [scrollable]="true"
                      [clickable]="true"
                      [activeId]="selectedReceivedId() ?? -1"
                      [searchFields]="['searchText']"
                      searchPlaceholder="Search received patients"
                      [emptyMessage]="reading() ? 'Reading the export…' : 'The export holds no patient.'"
                      (rowSelect)="toggleReceived($event.id)"
                    >
                      <ng-template #cell let-row let-column="column">
                        @switch (column.field) {
                          @case ('birthDate') {
                            {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
                          }
                          @case ('best') {
                            @if (matchTag(row.best); as tag) {
                              <p-tag [value]="tag.text" [severity]="tag.severity" [rounded]="true" />
                            } @else {
                              <p-tag value="New" severity="secondary" [rounded]="true" pTooltip="No local patient looks like it" />
                            }
                          }
                          @default {
                            {{ row[column.field] || '—' }}
                          }
                        }
                      </ng-template>
                    </sui-data-table>
                    <div class="actions panel-note">
                      <p-button
                        label="Import as a new patient"
                        icon="pi pi-user-plus"
                        size="small"
                        [outlined]="true"
                        [disabled]="!selectedReceived()"
                        [pTooltip]="selectedReceived() ? undefined : 'Select a received patient first'"
                        tooltipPosition="bottom"
                        (onClick)="openPatientImport()"
                      />
                      <p-button
                        label="Merge into the selected patient"
                        icon="pi pi-arrow-right-arrow-left"
                        size="small"
                        [outlined]="true"
                        [disabled]="!selectedReceived() || !selectedLocal()"
                        [pTooltip]="mergeTooltip()"
                        tooltipPosition="bottom"
                        (onClick)="openPatientMerge()"
                      />
                    </div>
                  </app-dashboard-panel>
                  <app-dashboard-panel title="Local patients" icon="pi pi-users" [count]="localRows().length" [loading]="patientsLoading()">
                    <sui-data-table
                      [rows]="localRows()"
                      [columns]="localColumns"
                      [paginated]="false"
                      [scrollable]="true"
                      [clickable]="true"
                      [activeId]="selectedLocalId() ?? -1"
                      [searchFields]="['searchText']"
                      searchPlaceholder="Search local patients"
                      emptyMessage="No patient in this facility yet: import the received ones."
                      (rowSelect)="toggleLocal($event.id)"
                    >
                      <ng-template #cell let-row let-column="column">
                        @switch (column.field) {
                          @case ('birthDate') {
                            {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
                          }
                          @case ('member') {
                            @if (row.member) {
                              <p-tag value="Member" severity="secondary" [rounded]="true" pTooltip="A member of this group" />
                            }
                          }
                          @case ('match') {
                            @if (matchTag(row.match); as tag) {
                              <p-tag [value]="tag.text" [severity]="tag.severity" [rounded]="true" />
                            }
                          }
                          @default {
                            {{ row[column.field] || '—' }}
                          }
                        }
                      </ng-template>
                    </sui-data-table>
                  </app-dashboard-panel>
                </div>
              </p-tabpanel>
              <p-tabpanel value="immunizations">
                <div class="immunizations">
                  <p class="hint">
                    The received immunizations, by the local patient the backend matched them to. Those of a patient this
                    facility does not have are left out: import the patient, then read the export again.
                  </p>
                  <app-dashboard-panel title="Patients with received immunizations" icon="pi pi-shield" [count]="historyRows().length" [loading]="reading()">
                    <sui-data-table
                      [rows]="historyRows()"
                      [columns]="historyColumns"
                      [paginated]="false"
                      [scrollable]="true"
                      [clickable]="true"
                      [searchFields]="['searchText']"
                      searchPlaceholder="Search patients"
                      [emptyMessage]="reading() ? 'Reading the export…' : 'No received immunization belongs to a local patient.'"
                      (rowSelect)="openHistory($event)"
                    >
                      <p-button
                        toolbar
                        label="Read the export again"
                        icon="pi pi-refresh"
                        size="small"
                        severity="secondary"
                        [outlined]="true"
                        [loading]="reading()"
                        (onClick)="read()"
                      />
                      <ng-template #cell let-row let-column="column">
                        @switch (column.field) {
                          @case ('birthDate') {
                            {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
                          }
                          @case ('member') {
                            @if (row.member) {
                              <p-tag value="Member" severity="secondary" [rounded]="true" pTooltip="A member of this group" />
                            }
                          }
                          @case ('received') {
                            <span pTooltip="Compare them with the patient's history, then import or merge them">{{ row.received }}</span>
                          }
                          @default {
                            {{ row[column.field] || '—' }}
                          }
                        }
                      </ng-template>
                    </sui-data-table>
                  </app-dashboard-panel>
                </div>
              </p-tabpanel>
            </p-tabpanels>
          </p-tabs>
        </div>
      }
    </p-dialog>

    <p-dialog
      [header]="patientDraftTitle()"
      [visible]="!!patientDraft()"
      (visibleChange)="$event || patientDraft.set(null)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (patientDraft(); as draft) {
        <app-patient-form
          [patient]="draft"
          [tenantId]="target()?.tenantId"
          [facilityId]="target()?.facilityId"
          [comparedPatient]="draft.id ? (selectedLocal() ?? undefined) : undefined"
          (saved)="onPatientSaved($event)"
          (cancelled)="patientDraft.set(null)"
        />
      }
    </p-dialog>

    <app-remote-history-dialog [target]="historyTarget()" (closed)="historyTarget.set(null)" />
  `,
  styleUrl: './bulk-compare-dialog.component.scss',
})
export class BulkCompareDialogComponent {
  private readonly store = inject(Store);
  private readonly groups = inject(GroupService);
  private readonly locale = inject(LOCALE_ID);

  readonly target = input<BulkCompareTarget | null>(null);
  readonly closed = output<void>();

  readonly tab = signal<Tab>('patients');

  readonly receivedPatients = signal<EhrPatient[]>([]);
  readonly receivedVaccinations = signal<VaccinationEvent[]>([]);
  readonly reading = signal(false);
  readonly error = signal<string | undefined>(undefined);
  private readingSubscription?: Subscription;

  private readonly patients = this.store.selectSignal(selectAllPatients);
  readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  private readonly groupEntities = this.store.selectSignal(selectGroupEntities);
  private readonly memberIds = computed(() => {
    const id = this.target()?.groupId;
    const group = id ? this.groupEntities()[id] : undefined;
    return new Set((group?.patientList ?? []).map((patient) => patient.id));
  });

  readonly receivedColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'best', header: 'Local match', width: '13rem'},
  ];
  readonly localColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'member', header: 'Group', width: '7rem'},
    {field: 'match', header: 'Match', width: '13rem'},
  ];
  readonly historyColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'member', header: 'Group', width: '7rem'},
    {field: 'received', header: 'Received immunizations', width: '13rem'},
  ];

  /** Received patients have no id: rows are numbered from 1 in the order the export lists them. */
  readonly receivedRows = computed<ReceivedPatientRow[]>(() => {
    const locals = this.patients();
    return this.receivedPatients().map((patient, index) => {
      const best = locals
        .map((local) => patientMatch(patient, local))
        .reduce<PatientMatch | null>((found, match) => (MATCH_ORDER[match ?? 'none'] < MATCH_ORDER[found ?? 'none'] ? match : found), null);
      return {...this.patientRow(patient, index + 1), best};
    });
  });

  readonly selectedReceivedId = signal<number | null>(null);
  readonly selectedReceived = computed(
    () => this.receivedRows().find((row) => row.id === this.selectedReceivedId())?.patient ?? null,
  );

  /** The facility's patients, the ones that look like the selected received patient first. */
  readonly localRows = computed<LocalPatientRow[]>(() => {
    const received = this.selectedReceived();
    const members = this.memberIds();
    return this.patients()
      .map((patient) => ({
        ...this.patientRow(patient, patient.id ?? -1),
        member: members.has(patient.id),
        match: received ? patientMatch(received, patient) : null,
      }))
      .sort((a, b) => MATCH_ORDER[a.match ?? 'none'] - MATCH_ORDER[b.match ?? 'none']);
  });

  /** The local patient the selected received one is merged into: the single identifier match, until the user picks. */
  readonly selectedLocalId = linkedSignal<number | null>(() => {
    const matches = this.localRows().filter((row) => row.match === 'identifier');
    return matches.length === 1 ? matches[0].id : null;
  });
  readonly selectedLocal = computed(() => this.localRows().find((row) => row.id === this.selectedLocalId())?.patient ?? null);
  readonly mergeTooltip = computed(() => {
    if (!this.selectedReceived()) return 'Select a received patient first';
    return this.selectedLocal() ? 'Open the selected local patient with the received values' : 'Select a local patient first';
  });

  /** Local patients with received immunizations, and how many. */
  readonly historyRows = computed<HistoryRow[]>(() => {
    const counts = new Map<number, number>();
    for (const vaccination of this.receivedVaccinations()) {
      if (vaccination.patient !== undefined) counts.set(vaccination.patient, (counts.get(vaccination.patient) ?? 0) + 1);
    }
    const members = this.memberIds();
    const locals = new Map(this.patients().map((patient) => [patient.id, patient]));
    return [...counts].map(([id, received]) => {
      const patient = locals.get(id) ?? ({id, names: []} as unknown as EhrPatient);
      return {...this.patientRow(patient, id), member: members.has(id), received};
    });
  });

  /** What the patient form opens on: the received patient, with the local id when merging. */
  readonly patientDraft = signal<EhrPatient | null>(null);
  readonly patientDraftTitle = computed(() =>
    this.patientDraft()?.id ? `Merge into ${patientDisplayName(this.selectedLocal()) || 'the local patient'}` : 'Import the patient',
  );
  readonly historyTarget = signal<RemoteHistoryTarget | null>(null);

  constructor() {
    // A new target: start over and read its export.
    effect(() => {
      const target = this.target();
      untracked(() => {
        this.readingSubscription?.unsubscribe();
        this.tab.set('patients');
        this.selectedReceivedId.set(null);
        this.patientDraft.set(null);
        this.historyTarget.set(null);
        this.receivedPatients.set([]);
        this.receivedVaccinations.set([]);
        this.error.set(undefined);
        if (!target) return;
        this.store.dispatch(PatientActions.loadPatients({tenantId: target.tenantId, facilityId: target.facilityId}));
        this.read();
      });
    });
  }

  /** Reads the export's Patient file, then its Immunization file. */
  read(): void {
    const target = this.target();
    if (!target) return;
    const files = manifestFiles(target.result);
    const patientFile = files.find((file) => file.type === 'Patient');
    const immunizationFile = files.find((file) => file.type === 'Immunization');
    if (!patientFile && !immunizationFile) {
      this.error.set('The import result lists no Patient or Immunization file.');
      return;
    }
    const view = (file: ManifestFile | undefined): Observable<(EhrPatient | VaccinationEvent)[]> =>
      file ? this.groups.getGroupBulkViewResult(target.tenantId, target.facilityId, target.groupId, file.url) : of([]);

    this.readingSubscription?.unsubscribe();
    this.reading.set(true);
    this.error.set(undefined);
    this.readingSubscription = view(patientFile)
      .pipe(switchMap((patients) => view(immunizationFile).pipe(map((immunizations) => [...(patients ?? []), ...(immunizations ?? [])]))))
      .subscribe({
        next: (records) => {
          this.receivedPatients.set(records.filter((record): record is EhrPatient => !isVaccination(record)));
          this.receivedVaccinations.set(records.filter(isVaccination));
          this.reading.set(false);
        },
        error: (err) => {
          const reason = typeof err?.error === 'string' && err.error ? err.error : err?.message;
          this.error.set(`The export could not be read${reason ? `: ${reason}` : '.'}`);
          this.reading.set(false);
        },
      });
  }

  matchTag(match: PatientMatch | null): (typeof PATIENT_MATCH_TAGS)[PatientMatch] | null {
    return match ? PATIENT_MATCH_TAGS[match] : null;
  }

  toggleReceived(id: number): void {
    this.selectedReceivedId.set(this.selectedReceivedId() === id ? null : id);
  }

  toggleLocal(id: number): void {
    this.selectedLocalId.set(this.selectedLocalId() === id ? null : id);
  }

  openPatientImport(): void {
    const received = this.selectedReceived();
    if (received) this.patientDraft.set({...structuredClone(received), id: undefined});
  }

  openPatientMerge(): void {
    const received = this.selectedReceived();
    const local = this.selectedLocal();
    if (received && local) this.patientDraft.set({...structuredClone(received), id: local.id});
  }

  /** A created patient (the API answers its id) becomes the selected local one. */
  onPatientSaved(result: EhrPatient | number): void {
    this.patientDraft.set(null);
    const target = this.target();
    if (!target) return;
    this.store.dispatch(PatientActions.loadPatients({tenantId: target.tenantId, facilityId: target.facilityId}));
    const id = typeof result === 'number' ? result : result?.id;
    if (id) this.selectedLocalId.set(id);
  }

  openHistory(row: HistoryRow): void {
    const target = this.target();
    if (!target) return;
    this.historyTarget.set({
      tenantId: target.tenantId,
      facilityId: target.facilityId,
      patientId: row.id,
      label: row.name,
      received: {
        from: `the bulk import of ${target.label}`,
        vaccinations: this.receivedVaccinations().filter((vaccination) => vaccination.patient === row.id),
      },
    });
  }

  private patientRow(patient: EhrPatient, id: number): PatientRow {
    const birthDate = parseApiDate(patient.birthDate);
    const name = patientDisplayName(patient) || (patient.id ? `Patient ${patient.id}` : 'Unnamed patient');
    return {
      id,
      searchText: recordSearchText(patient, name, dateSearchText(birthDate, 'mediumDate', this.locale)),
      patient,
      name,
      birthDate,
      mrn: mrnOf(patient),
    };
  }
}
