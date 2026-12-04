import {DatePipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  linkedSignal,
  output,
  input,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, DataTableComponent, DataTableToolbarHost} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {SelectModule} from 'primeng/select';
import {TabsModule} from 'primeng/tabs';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {map, Observable} from 'rxjs';
import {VaccinationEvent} from '../../../core/models';
import {RemoteHistoryService} from '../../../core/services/fhir/remote-history.service';
import {SmartHealthLinkService} from '../../../core/services/fhir/smart-health-link.service';
import {VaccinationService} from '../../../core/services/vaccination.service';
import {selectCodeSet} from '../../../core/store/code-maps/code-maps.selectors';
import {RegistryActions} from '../../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistryId} from '../../../core/store/registry/registry.selectors';
import {FormWarnings} from '../../../shared/forms/form-warnings';
import {parseApiDate} from '../../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../../shared/util/search-text';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {cleanShlLink, shlErrorText} from '../../sh-links/shl-contents';
import {ShlLinkFormComponent} from '../../sh-links/shl-link-form.component';
import {VaccinationFormComponent} from '../../vaccination/vaccination-form/vaccination-form.component';
import {differenceNotes, FieldDifference, vaccinationDifferences} from './vaccination-compare';

/** The patient whose history the dialog fetches. */
export interface RemoteHistoryTarget {
  tenantId: number;
  facilityId: number;
  patientId: number;
  label: string;
  /**
   * Immunizations already received elsewhere (the SH Links page): the dialog
   * starts on them, says where they came from, and offers no source to fetch.
   */
  received?: {from: string; vaccinations: VaccinationEvent[]};
}

type Source = 'iis' | 'shl';
type MatchStatus = 'selected' | 'local' | 'new';

interface HistoryRow extends DataRow {
  vaccination: VaccinationEvent;
  searchText: string;
  administeredDate: Date | undefined;
  cvx: string;
  vaccine: string;
  lot: string;
  status: string;
}

interface ReceivedRow extends HistoryRow {
  match: MatchStatus;
  /** With the selected local immunization; null when none is selected. */
  differences: FieldDifference[] | null;
}

const MATCH_TAGS: Record<MatchStatus, {text: string; severity: 'success' | 'info' | 'secondary'; tooltip: string}> = {
  selected: {text: 'Same as selected', severity: 'success', tooltip: 'Says what the selected local immunization says'},
  local: {text: 'In local history', severity: 'secondary', tooltip: 'A local immunization says the same'},
  new: {text: 'New', severity: 'info', tooltip: 'No local immunization says the same'},
};

/**
 * The old UI's Remote history tool (fetch-and-load): a patient's
 * immunizations as an IIS ($match then $everything) or a SMART Health Link
 * holds them, beside the local history. A received one says whether a local
 * one matches it; picking a local one shows how each received one differs.
 * Import opens the immunization form on a new record, Merge on the picked
 * local one, both filled with the received values; nothing is saved until
 * the form is.
 */
@Component({
  selector: 'app-remote-history-dialog',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    ButtonModule,
    DialogModule,
    MessageModule,
    SelectModule,
    TabsModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    DashboardPanelComponent,
    ShlLinkFormComponent,
    VaccinationFormComponent,
  ],
  // Whatever card hosts the dialog, its tables don't belong in that card's header.
  providers: [{provide: DataTableToolbarHost, useValue: null}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [header]="'Remote history — ' + (target()?.label ?? '')"
      [visible]="!!target()"
      (visibleChange)="$event || closed.emit()"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="messaging-dialog"
    >
      @if (target()) {
        <div class="remote-history">
          @if (target()?.received; as given) {
            <p class="hint">
              Received from {{ given.from }}. Compare them with the local history, then import or merge them.
              Nothing is saved until you save the form.
            </p>
          } @else {
            <p class="hint">
              Fetch this patient's immunizations from an IIS or a SMART Health Link, compare them with the
              local history, then import or merge them. Nothing is saved until you save the form.
            </p>
            <p-tabs [value]="source()" (valueChange)="source.set($any($event))">
              <p-tablist>
                <p-tab value="iis">From an IIS</p-tab>
                <p-tab value="shl">From a SMART Health Link</p-tab>
              </p-tablist>
              <p-tabpanels>
                <p-tabpanel value="iis">
                  <div class="source">
                    <div class="field">
                      <label for="remote-history-registry">IIS</label>
                      <p-select
                        inputId="remote-history-registry"
                        [options]="registryOptions()"
                        optionLabel="name"
                        optionValue="id"
                        [ngModel]="registryId()"
                        (ngModelChange)="registryId.set($event ?? undefined)"
                        placeholder="Pick an IIS"
                        emptyMessage="No IIS connection: add one in Settings"
                        appendTo="body"
                      />
                    </div>
                    <p-button
                      label="Fetch the history"
                      icon="pi pi-cloud-download"
                      [loading]="fetching()"
                      [disabled]="!registryId() || busy()"
                      (onClick)="fetchFromIis()"
                    />
                  </div>
                  <small class="hint">
                    Finds the patient on the IIS with Patient/$match, then reads its immunizations with
                    Patient/$everything. The backend also keeps the IIS's recommendations.
                  </small>
                </p-tabpanel>
                <p-tabpanel value="shl">
                  <app-shl-link-form idPrefix="remote-history-shl" [(url)]="url" [(passcode)]="passcode" [(jwk)]="jwk" (submitted)="readLink()">
                    <p-button type="submit" label="Read the link" icon="pi pi-link" [loading]="reading()" [disabled]="!url().trim() || busy()" />
                  </app-shl-link-form>
                </p-tabpanel>
              </p-tabpanels>
            </p-tabs>
          }

          @if (error(); as message) {
            <p-message severity="error" [text]="message" />
          }

          <div class="tables">
            <app-dashboard-panel title="Local history" icon="pi pi-history" [count]="localRows().length" [loading]="localLoading()">
              <sui-data-table
                [rows]="localRows()"
                [columns]="columns"
                [loading]="localLoading()"
                [paginated]="false"
                [scrollable]="true"
                [clickable]="true"
                [activeId]="selectedLocalId() ?? -1"
                [searchFields]="['searchText']"
                searchPlaceholder="Search local"
                emptyMessage="No immunizations recorded for this patient."
                (rowSelect)="toggleLocal($event.id)"
              >
                <ng-template #cell let-row let-column="column">
                  @if (column.field === 'administeredDate') {
                    {{ row.administeredDate ? (row.administeredDate | date: 'mediumDate') : '—' }}
                  } @else {
                    {{ row[column.field] || '—' }}
                  }
                </ng-template>
              </sui-data-table>
              <p class="panel-note hint">
                @if (selectedLocal()) {
                  Comparing with the selected immunization; click it again to stop.
                } @else {
                  Click a local immunization to compare the received ones with it.
                }
              </p>
            </app-dashboard-panel>

            <app-dashboard-panel title="Received" icon="pi pi-cloud-download" [count]="receivedRows().length" [loading]="busy()">
              <sui-data-table
                [rows]="receivedRows()"
                [columns]="receivedColumns"
                [loading]="busy()"
                [paginated]="false"
                [scrollable]="true"
                [searchFields]="['searchText']"
                searchPlaceholder="Search received"
                [emptyMessage]="received() ? 'Nothing received: the IIS or the link holds no immunization.' : 'Fetch from an IIS or read a link to see what they hold.'"
                loadingMessage="Fetching…"
              >
                <ng-template #cell let-row let-column="column">
                  @switch (column.field) {
                    @case ('administeredDate') {
                      {{ row.administeredDate ? (row.administeredDate | date: 'mediumDate') : '—' }}
                    }
                    @case ('match') {
                      @let tag = matchTag(row);
                      <p-tag [value]="tag.text" [severity]="tag.severity" [pTooltip]="tag.tooltip" [rounded]="true" />
                    }
                    @default {
                      {{ row[column.field] || '—' }}
                    }
                  }
                </ng-template>
                <ng-template #expansion let-row>
                  <div class="received-detail">
                    <div class="actions">
                      <p-button label="Import as new" icon="pi pi-plus" size="small" (onClick)="openImport(row)" />
                      <p-button
                        label="Merge into the selected"
                        icon="pi pi-arrow-right-arrow-left"
                        size="small"
                        severity="secondary"
                        [outlined]="true"
                        [disabled]="!selectedLocal() || row.match === 'selected'"
                        [pTooltip]="mergeTooltip(row)"
                        (onClick)="openMerge(row)"
                      />
                    </div>
                    @if (row.differences; as differences) {
                      @if (differences.length) {
                        <table class="differences">
                          <thead><tr><th>Field</th><th>Local</th><th>Received</th></tr></thead>
                          <tbody>
                            @for (difference of differences; track difference.field) {
                              <tr><td>{{ difference.label }}</td><td>{{ difference.local || '—' }}</td><td>{{ difference.received || '—' }}</td></tr>
                            }
                          </tbody>
                        </table>
                      } @else {
                        <p class="hint">Same as the selected local immunization.</p>
                      }
                    } @else {
                      <p class="hint">Select a local immunization to see how this one differs.</p>
                    }
                  </div>
                </ng-template>
              </sui-data-table>
            </app-dashboard-panel>
          </div>
        </div>
      }
    </p-dialog>

    <p-dialog
      [header]="draft()?.id ? 'Merge into the local immunization' : 'Import the immunization'"
      [visible]="!!draft()"
      (visibleChange)="$event || draft.set(null)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (draft(); as vaccination) {
        <app-vaccination-form
          [vaccination]="vaccination"
          [notes]="draftNotes()"
          [tenantId]="target()?.tenantId"
          [facilityId]="target()?.facilityId"
          [patientId]="target()?.patientId"
          (saved)="onSaved()"
          (cancelled)="draft.set(null)"
        />
      }
    </p-dialog>
  `,
  styleUrl: './remote-history-dialog.component.scss',
})
export class RemoteHistoryDialogComponent {
  private readonly store = inject(Store);
  private readonly remoteHistory = inject(RemoteHistoryService);
  private readonly links = inject(SmartHealthLinkService);
  private readonly vaccinations = inject(VaccinationService);
  private readonly locale = inject(LOCALE_ID);

  readonly target = input<RemoteHistoryTarget | null>(null);
  readonly closed = output<void>();
  /** An immunization was imported or merged: the host's own lists are stale. */
  readonly saved = output<void>();

  readonly source = signal<Source>('iis');

  private readonly registries = this.store.selectSignal(selectAllRegistries);
  private readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);
  private readonly cvxCodes = this.store.selectSignal(selectCodeSet('VACCINATION_CVX_CODE'));
  readonly registryOptions = computed(() => this.registries().map((r) => ({id: r.id, name: r.name || `Registry ${r.id}`})));
  /** Starts on the app's current IIS; changing it here changes only this dialog. */
  readonly registryId = linkedSignal<number | undefined>(() => this.currentRegistryId() ?? undefined);

  readonly url = signal('');
  readonly passcode = signal('');
  readonly jwk = signal('');

  readonly local = signal<VaccinationEvent[]>([]);
  readonly localLoading = signal(false);
  readonly received = signal<VaccinationEvent[] | null>(null);
  readonly fetching = signal(false);
  readonly reading = signal(false);
  readonly busy = computed(() => this.fetching() || this.reading());
  readonly error = signal<string | undefined>(undefined);

  readonly selectedLocalId = signal<number | null>(null);
  readonly selectedLocal = computed(() => this.local().find((v) => v.id === this.selectedLocalId()) ?? null);

  /** The record the form opens on: received values, with the local id when merging. */
  readonly draft = signal<VaccinationEvent | null>(null);
  readonly draftNotes = signal<FormWarnings>({});

  readonly columns: DataColumn[] = [
    {field: 'administeredDate', header: 'Administered'},
    {field: 'cvx', header: 'CVX', mono: true, width: '5rem'},
    {field: 'vaccine', header: 'Vaccine'},
    {field: 'lot', header: 'Lot', mono: true},
  ];
  readonly receivedColumns: DataColumn[] = [...this.columns, {field: 'match', header: 'Match', width: '10rem'}];

  readonly localRows = computed<HistoryRow[]>(() => this.local().map((v, i) => this.row(v, v.id ?? -(i + 1))));

  readonly receivedRows = computed<ReceivedRow[]>(() => {
    const local = this.local();
    const selected = this.selectedLocal();
    return (this.received() ?? []).map((vaccination, index) => {
      const differences = selected ? vaccinationDifferences(selected, vaccination) : null;
      const match: MatchStatus =
        differences && !differences.length
          ? 'selected'
          : local.some((l) => !vaccinationDifferences(l, vaccination).length)
            ? 'local'
            : 'new';
      return {...this.row(vaccination, index + 1), match, differences};
    });
  });

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());

    // A new patient starts over: its local history, nothing received (unless given), nothing picked.
    effect(() => {
      const target = this.target();
      untracked(() => {
        this.received.set(target?.received?.vaccinations ?? null);
        this.selectedLocalId.set(null);
        this.error.set(undefined);
        this.draft.set(null);
        if (target) this.loadLocal(target);
      });
    });
  }

  toggleLocal(id: number): void {
    this.selectedLocalId.set(this.selectedLocalId() === id ? null : id);
  }

  fetchFromIis(): void {
    const target = this.target();
    const registryId = this.registryId();
    if (!target || !registryId || this.busy()) return;
    this.receive(this.fetching, this.remoteHistory.fetchFromIis(target.tenantId, target.facilityId, target.patientId, registryId), 'The history could not be fetched');
  }

  readLink(): void {
    const target = this.target();
    const url = cleanShlLink(this.url());
    if (!target || !url || this.busy()) return;
    this.receive(
      this.reading,
      this.links
        .importShlinkForPatient(target.tenantId, target.facilityId, target.patientId, url, this.passcode(), this.jwk())
        .pipe(map((history) => history?.vaccinationEvents ?? [])),
      'The link could not be read',
    );
  }

  openImport(row: ReceivedRow): void {
    this.draftNotes.set({});
    this.draft.set(this.asReceived(row.vaccination));
  }

  openMerge(row: ReceivedRow): void {
    const selected = this.selectedLocal();
    if (!selected) return;
    this.draftNotes.set(differenceNotes(row.differences ?? vaccinationDifferences(selected, row.vaccination)));
    this.draft.set({...this.asReceived(row.vaccination), id: selected.id});
  }

  matchTag(row: ReceivedRow): (typeof MATCH_TAGS)[MatchStatus] {
    return MATCH_TAGS[row.match];
  }

  mergeTooltip(row: ReceivedRow): string {
    if (!this.selectedLocal()) return 'Select a local immunization first';
    if (row.match === 'selected') return 'Nothing to merge: it says the same';
    return 'Open the selected local immunization with these values';
  }

  onSaved(): void {
    this.draft.set(null);
    this.saved.emit();
    const target = this.target();
    if (target) this.loadLocal(target);
  }

  /** A received record as the form should open it: historical, without the remote ids. */
  private asReceived(vaccination: VaccinationEvent): VaccinationEvent {
    const copy: VaccinationEvent = structuredClone(vaccination);
    return {...copy, id: undefined, primarySource: false, vaccine: {...(copy.vaccine ?? {}), id: undefined}};
  }

  private receive(flag: WritableSignal<boolean>, request: Observable<VaccinationEvent[]>, failure: string): void {
    flag.set(true);
    this.error.set(undefined);
    request.subscribe({
      next: (vaccinations) => {
        this.received.set(vaccinations ?? []);
        flag.set(false);
      },
      error: (err) => {
        this.error.set(`${failure}: ${shlErrorText(err)}`);
        flag.set(false);
      },
    });
  }

  private loadLocal(target: RemoteHistoryTarget): void {
    this.localLoading.set(true);
    this.vaccinations.readVaccinations(target.tenantId, target.facilityId, target.patientId).subscribe({
      next: (vaccinations) => {
        this.local.set(vaccinations ?? []);
        this.localLoading.set(false);
      },
      error: (err) => {
        this.error.set(`The local history could not be loaded: ${shlErrorText(err)}`);
        this.localLoading.set(false);
      },
    });
  }

  private row(vaccination: VaccinationEvent, id: number): HistoryRow {
    const vaccine = vaccination.vaccine ?? {};
    const administeredDate = parseApiDate(vaccine.administeredDate);
    const label = this.cvxCodes()?.[vaccine.vaccineCvxCode ?? '']?.label ?? '';
    return {
      id,
      vaccination,
      searchText: recordSearchText(vaccination, label, dateSearchText(administeredDate, 'mediumDate', this.locale)),
      administeredDate,
      cvx: vaccine.vaccineCvxCode ?? '',
      vaccine: label,
      lot: vaccine.lotNumber ?? '',
      status: vaccine.completionStatus ?? '',
    };
  }
}
