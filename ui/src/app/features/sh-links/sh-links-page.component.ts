import {DatePipe, formatDate} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, LOCALE_ID, signal} from '@angular/core';
import {Store} from '@ngrx/store';
import {CodeEditorComponent, DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {TabsModule} from 'primeng/tabs';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrPatient, ReceivedHistoryDTO} from '../../core/models';
import {SmartHealthLinkService} from '../../core/services/fhir/smart-health-link.service';
import {selectCodeSet} from '../../core/store/code-maps/code-maps.selectors';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../core/store/patient/patient.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../shared/util/search-text';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';
import {PatientFormComponent} from '../patient/patient-form/patient-form.component';
import {RemoteHistoryDialogComponent, RemoteHistoryTarget} from '../patient/remote-history/remote-history-dialog.component';
import {PATIENT_MATCH_TAGS, PatientMatch, patientMatch} from './patient-match';
import {cardIssuer, readCardUnverified} from './qr-reading';
import {cleanShlLink, readShlDocument, shlErrorText, ShlSummaryItem} from './shl-contents';
import {ShlQrDialogComponent} from './shl-qr-dialog.component';
import {ShlLinkFormComponent} from './shl-link-form.component';

interface ImmunizationRow extends DataRow {
  searchText: string;
  administeredDate: Date | undefined;
  cvx: string;
  vaccine: string;
  lot: string;
  manufacturer: string;
  dose: string;
  status: string;
}

interface LocalPatientRow extends DataRow {
  searchText: string;
  patient: EhrPatient;
  name: string;
  birthDate: Date | undefined;
  mrn: string;
  match: PatientMatch | null;
}

type ResultTab = 'contents' | 'history';

/** A card read from QR codes: whether the backend checked its signature, and who it says issued it. */
interface CardCheck {
  verified: boolean;
  issuer?: string;
}

const MATCH_ORDER: Record<string, number> = {identifier: 0, demographics: 1, none: 2};

/** The identifier a person would call the MRN: the MR one, else the first. */
function mrnOf(patient: EhrPatient): string {
  const identifiers = patient.identifiers ?? [];
  return (identifiers.find((identifier) => identifier.type === 'MR') ?? identifiers[0])?.value ?? '';
}

/**
 * The old UI's SMART Health Links page: paste a link (with its passcode and,
 * to check the cards' signatures, the issuer's public key), then see what it
 * holds, file by file with any IPS narrative, or as the patient and
 * immunizations the EHR reads from it. The backend fetches the link from
 * wherever it points and saves nothing: the received patient is imported as
 * a new one or merged into a local one through the patient form, and its
 * immunizations through the Remote history dialog, as the old UI's IPS
 * display did.
 */
@Component({
  selector: 'app-sh-links-page',
  standalone: true,
  imports: [
    DatePipe,
    ButtonModule,
    DialogModule,
    MessageModule,
    TabsModule,
    TagModule,
    TooltipModule,
    CodeEditorComponent,
    DataTableComponent,
    DashboardPanelComponent,
    ShlLinkFormComponent,
    ShlQrDialogComponent,
    PatientFormComponent,
    RemoteHistoryDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>SMART Health Links</h1>
          @if (facility(); as current) {
            <span class="subtitle">in {{ current.nameDisplay }}</span>
          }
        </div>
      </header>
      <p class="intro">
        A SMART Health Link shares health records, such as an International Patient Summary or SMART
        Health Cards, behind a single link. Paste one, or scan its QR code, to see what it holds. The
        backend fetches the link from the server it points to and decrypts it. Nothing is saved until you
        import or merge the patient or its immunizations, through their forms.
      </p>

      <app-dashboard-panel title="Link" icon="pi pi-link">
        <div class="link-panel">
          <app-shl-link-form [(url)]="url" [(passcode)]="passcode" [(jwk)]="jwk" (submitted)="read()">
            <p-button type="submit" label="Read the link" icon="pi pi-eye" [loading]="reading()" [disabled]="!url().trim() || busy()" />
            <p-button
              label="Show the patient history"
              icon="pi pi-user"
              severity="secondary"
              [outlined]="true"
              [loading]="importing()"
              [disabled]="!url().trim() || busy()"
              (onClick)="importHistory()"
            />
            <p-button
              label="Scan a QR code"
              icon="pi pi-qrcode"
              severity="secondary"
              [outlined]="true"
              [disabled]="busy()"
              pTooltip="A SMART Health Link's or Card's code, from an image or the camera"
              tooltipPosition="bottom"
              (onClick)="qrOpen.set(true)"
            />
          </app-shl-link-form>
          @if (error(); as message) {
            <p-message severity="error" [text]="message" />
          }
          @if (cardFailed()) {
            <div class="card-retry">
              <p-button
                label="Read it without checking the signature"
                icon="pi pi-exclamation-triangle"
                severity="warn"
                [outlined]="true"
                size="small"
                (onClick)="readCardUnchecked()"
              />
              <small class="hint">Decoded in the browser: shown as the card says, valid or not.</small>
            </div>
          }
        </div>
      </app-dashboard-panel>

      @if (documents() || history()) {
        <p-tabs [value]="tab()" (valueChange)="tab.set($any($event))">
          <p-tablist>
            <p-tab value="contents" [disabled]="!documents()">Contents</p-tab>
            <p-tab value="history" [disabled]="!history()">Patient history</p-tab>
          </p-tablist>
          <p-tabpanels>
            <p-tabpanel value="contents">
              <div class="documents">
                @if (cardCheck(); as check) {
                  <p-message [severity]="check.verified ? 'success' : 'warn'" [text]="cardCheckText(check)" />
                }
                @for (document of documents() ?? []; track $index) {
                  <app-dashboard-panel [title]="'Document ' + ($index + 1) + ' · ' + document.kind" icon="pi pi-file">
                    <div class="document">
                      @if (document.resources.length) {
                        <div class="resources">
                          @for (resource of document.resources; track resource.type) {
                            <p-tag [value]="resource.type + ' × ' + resource.count" severity="secondary" [rounded]="true" />
                          }
                        </div>
                      }
                      <div class="document-body" [class.split]="document.narratives.length || document.summary.length">
                        @if (document.narratives.length) {
                          <div class="narratives">
                            @for (narrative of document.narratives; track $index) {
                              <section>
                                <h3>{{ narrative.title }}</h3>
                                <!-- Angular sanitizes this: a link's narrative can't run scripts here. -->
                                <div class="narrative" [innerHTML]="narrative.html"></div>
                              </section>
                            }
                          </div>
                        } @else if (document.summary.length) {
                          <div class="narratives summary">
                            <p class="hint">The document carries no narrative. Its entries say:</p>
                            @for (section of document.summary; track section.title) {
                              <section>
                                <h3>{{ section.title }}</h3>
                                <ul>
                                  @for (item of section.items; track $index) {
                                    <li>
                                      {{ vaccineName(item) }}
                                      @if (item.date) {
                                        <span class="muted"> · {{ summaryDate(item.date) }}</span>
                                      }
                                    </li>
                                  }
                                </ul>
                              </section>
                            }
                          </div>
                        }
                        <sui-code-editor [content]="document.text" [readonly]="true" [language]="document.isJson ? 'json' : 'none'" height="360px" />
                      </div>
                    </div>
                  </app-dashboard-panel>
                } @empty {
                  <p class="hint">The link holds no document.</p>
                }
              </div>
            </p-tabpanel>
            <p-tabpanel value="history">
              @if (history(); as received) {
                <div class="history">
                  <div class="patients">
                    <app-dashboard-panel title="Received patient" icon="pi pi-user">
                      @if (received.patient; as patient) {
                        <dl class="facts">
                          <dt>Name</dt>
                          <dd>{{ patientName() || '—' }}</dd>
                          <dt>Birth date</dt>
                          <dd>{{ birthDate() ? (birthDate() | date: 'mediumDate') : '—' }}</dd>
                          <dt>Sex</dt>
                          <dd>{{ patient.sex || '—' }}</dd>
                          @for (identifier of patient.identifiers ?? []; track $index) {
                            <dt>{{ identifier.type || 'Identifier' }}</dt>
                            <dd class="mono">{{ identifier.value }}@if (identifier.system) {<span class="muted"> · {{ identifier.system }}</span>}</dd>
                          }
                        </dl>
                      } @else {
                        <p class="panel-note hint">The link names no patient.</p>
                      }
                      @if (received.patient) {
                        <div class="patient-actions">
                          <p-button
                            label="Import as a new patient"
                            icon="pi pi-user-plus"
                            size="small"
                            [outlined]="true"
                            (onClick)="openPatientImport()"
                          />
                          <p-button
                            label="Merge into the selected patient"
                            icon="pi pi-arrow-right-arrow-left"
                            size="small"
                            [outlined]="true"
                            [disabled]="!selectedLocal()"
                            [pTooltip]="patientMergeTooltip()"
                            tooltipPosition="bottom"
                            (onClick)="openPatientMerge()"
                          />
                        </div>
                      }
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
                        emptyMessage="No patient in this facility yet: import the received one."
                        (rowSelect)="toggleLocal($event.id)"
                      >
                        <ng-template #cell let-row let-column="column">
                          @switch (column.field) {
                            @case ('birthDate') {
                              {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
                            }
                            @case ('match') {
                              @if (matchTag(row); as tag) {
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
                  <app-dashboard-panel title="Immunizations" icon="pi pi-shield" [count]="immunizations().length">
                    <sui-data-table
                      [rows]="immunizations()"
                      [columns]="columns"
                      [paginated]="false"
                      [clickable]="false"
                      [searchFields]="['searchText']"
                      searchPlaceholder="Search immunizations"
                      emptyMessage="The link holds no immunization."
                    >
                      <p-button
                        toolbar
                        label="Merge the immunizations"
                        icon="pi pi-arrow-right-arrow-left"
                        size="small"
                        [disabled]="!selectedLocal() || !immunizations().length"
                        [pTooltip]="immunizationMergeTooltip()"
                        tooltipPosition="bottom"
                        (onClick)="openImmunizationMerge()"
                      />
                      <ng-template #cell let-row let-column="column">
                        @switch (column.field) {
                          @case ('administeredDate') {
                            {{ row.administeredDate ? (row.administeredDate | date: 'mediumDate') : '—' }}
                          }
                          @default {
                            {{ row[column.field] || '—' }}
                          }
                        }
                      </ng-template>
                    </sui-data-table>
                  </app-dashboard-panel>
                </div>
              }
            </p-tabpanel>
          </p-tabpanels>
        </p-tabs>
      }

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
            [comparedPatient]="draft.id ? (selectedLocal() ?? undefined) : undefined"
            (saved)="onPatientSaved($event)"
            (cancelled)="patientDraft.set(null)"
          />
        }
      </p-dialog>

      <app-shl-qr-dialog [(visible)]="qrOpen" (linkRead)="onQrLink($event)" (cardRead)="onQrCard($event)" />

      <app-remote-history-dialog [target]="remoteHistoryTarget()" (closed)="remoteHistoryTarget.set(null)" />
    </div>
  `,
  styleUrl: './sh-links-page.component.scss',
})
export class ShLinksPageComponent {
  private readonly store = inject(Store);
  private readonly links = inject(SmartHealthLinkService);
  private readonly locale = inject(LOCALE_ID);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  private readonly patients = this.store.selectSignal(selectAllPatients);
  readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  readonly facility = this.store.selectSignal(selectCurrentFacility);
  private readonly cvxCodes = this.store.selectSignal(selectCodeSet('VACCINATION_CVX_CODE'));

  readonly url = signal('');
  readonly passcode = signal('');
  readonly jwk = signal('');

  readonly reading = signal(false);
  readonly importing = signal(false);
  readonly busy = computed(() => this.reading() || this.importing());
  readonly error = signal<string | undefined>(undefined);
  readonly tab = signal<ResultTab>('contents');

  readonly qrOpen = signal(false);
  /** The last card read from QR codes, kept to read it again without the signature check. */
  private readonly card = signal<string | null>(null);
  readonly cardCheck = signal<CardCheck | null>(null);
  /** The backend could not read the card: offer to read it in the browser, unchecked. */
  readonly cardFailed = signal(false);

  private readonly rawDocuments = signal<string[] | null>(null);
  readonly documents = computed(() => this.rawDocuments()?.map(readShlDocument) ?? null);
  readonly history = signal<ReceivedHistoryDTO | null>(null);

  readonly patientName = computed(() => patientDisplayName(this.history()?.patient));
  readonly birthDate = computed(() => parseApiDate(this.history()?.patient?.birthDate));

  readonly columns: DataColumn[] = [
    {field: 'administeredDate', header: 'Administered'},
    {field: 'cvx', header: 'CVX', mono: true, width: '6rem'},
    {field: 'vaccine', header: 'Vaccine'},
    {field: 'lot', header: 'Lot', mono: true},
    {field: 'manufacturer', header: 'MVX', mono: true, width: '6rem'},
    {field: 'dose', header: 'Dose'},
    {field: 'status', header: 'Status'},
  ];

  readonly immunizations = computed<ImmunizationRow[]>(() => {
    const cvxLabels = this.cvxCodes();
    return (this.history()?.vaccinationEvents ?? []).map((event, index) => {
      const vaccine = event.vaccine ?? {};
      const administeredDate = parseApiDate(vaccine.administeredDate);
      const label = cvxLabels?.[vaccine.vaccineCvxCode ?? '']?.label ?? '';
      return {
        id: index + 1,
        searchText: recordSearchText(event, label, dateSearchText(administeredDate, 'mediumDate', this.locale)),
        administeredDate,
        cvx: vaccine.vaccineCvxCode ?? '',
        vaccine: label,
        lot: vaccine.lotNumber ?? '',
        manufacturer: vaccine.vaccineMvxCode ?? '',
        dose: vaccine.administeredAmount ?? '',
        status: vaccine.completionStatus ?? '',
      };
    });
  });

  readonly localColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date'},
    {field: 'mrn', header: 'MRN', mono: true},
    {field: 'match', header: 'Match', width: '13rem'},
  ];

  /** The facility's patients, the ones that look like the received patient first. */
  readonly localRows = computed<LocalPatientRow[]>(() => {
    const received = this.history()?.patient;
    return this.patients()
      .map((patient) => {
        const birthDate = parseApiDate(patient.birthDate);
        const name = patientDisplayName(patient) || `Patient ${patient.id}`;
        return {
          id: patient.id ?? -1,
          searchText: recordSearchText(patient, name, dateSearchText(birthDate, 'mediumDate', this.locale)),
          patient,
          name,
          birthDate,
          mrn: mrnOf(patient),
          match: received ? patientMatch(received, patient) : null,
        };
      })
      .sort((a, b) => MATCH_ORDER[a.match ?? 'none'] - MATCH_ORDER[b.match ?? 'none']);
  });

  /** The local patient the received one is imported into: the single identifier match, until the user picks. */
  readonly selectedLocalId = linkedSignal<number | null>(() => {
    const matches = this.localRows().filter((row) => row.match === 'identifier');
    return matches.length === 1 ? matches[0].id : null;
  });
  readonly selectedLocal = computed(() => this.localRows().find((row) => row.id === this.selectedLocalId())?.patient ?? null);

  /** What the patient form opens on: the received patient, with the local id when merging. */
  readonly patientDraft = signal<EhrPatient | null>(null);
  readonly patientDraftTitle = computed(() =>
    this.patientDraft()?.id ? `Merge into ${patientDisplayName(this.selectedLocal()) || 'the local patient'}` : 'Import the patient',
  );
  readonly remoteHistoryTarget = signal<RemoteHistoryTarget | null>(null);
  readonly patientMergeTooltip = computed(() =>
    this.selectedLocal() ? 'Open the selected local patient with the received values' : 'Select a local patient first',
  );
  readonly immunizationMergeTooltip = computed(() =>
    this.selectedLocal()
      ? "Compare them with the selected local patient's history, then import or merge them"
      : 'Select or import the local patient first',
  );

  constructor() {
    // The local patients the received one may be.
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
    });
  }

  matchTag(row: LocalPatientRow): (typeof PATIENT_MATCH_TAGS)[PatientMatch] | null {
    return row.match ? PATIENT_MATCH_TAGS[row.match] : null;
  }

  toggleLocal(id: number): void {
    this.selectedLocalId.set(this.selectedLocalId() === id ? null : id);
  }

  openPatientImport(): void {
    const received = this.history()?.patient;
    if (received) this.patientDraft.set({...structuredClone(received), id: undefined});
  }

  openPatientMerge(): void {
    const received = this.history()?.patient;
    const local = this.selectedLocal();
    if (received && local) this.patientDraft.set({...structuredClone(received), id: local.id});
  }

  /** A created patient (the API answers its id) becomes the selected one. */
  onPatientSaved(result: EhrPatient | number): void {
    this.patientDraft.set(null);
    const id = typeof result === 'number' ? result : result?.id;
    if (id) this.selectedLocalId.set(id);
    this.store.dispatch(PatientActions.loadPatients({tenantId: this.tenantId(), facilityId: this.facilityId()}));
  }

  openImmunizationMerge(): void {
    const local = this.selectedLocal();
    if (!local?.id) return;
    this.remoteHistoryTarget.set({
      tenantId: this.tenantId(),
      facilityId: this.facilityId(),
      patientId: local.id,
      label: patientDisplayName(local) || `Patient ${local.id}`,
      received: {from: 'the SMART Health Link', vaccinations: this.history()?.vaccinationEvents ?? []},
    });
  }

  /** A summary line, with the vaccine's name when the code set knows its CVX code. */
  vaccineName(item: ShlSummaryItem): string {
    const label = item.cvx ? this.cvxCodes()?.[item.cvx]?.label : undefined;
    return label ? `${label} (CVX ${item.cvx})` : item.text;
  }

  summaryDate(value: string): string {
    const date = parseApiDate(value);
    return date ? formatDate(date, 'mediumDate', this.locale) : value;
  }

  /** A link's code: it fills in the link, which is read at once. */
  onQrLink(url: string): void {
    this.url.set(url);
    this.read();
  }

  onQrCard(card: string): void {
    this.card.set(card);
    this.readCard();
  }

  /** Reads the card through the backend, which checks its signature against the user's key. */
  readCard(): void {
    const card = this.card();
    if (!card || this.busy()) return;
    this.reading.set(true);
    this.error.set(undefined);
    this.cardFailed.set(false);
    this.links.qrCodeRead(this.tenantId(), this.facilityId(), card).subscribe({
      next: (credential) => this.showCard(credential, {verified: true}),
      error: (err) => {
        this.error.set(`The card could not be read: ${shlErrorText(err)}`);
        this.cardFailed.set(true);
        this.reading.set(false);
      },
    });
  }

  /** Reads the card in the browser, without the signature check: the user asked for it. */
  async readCardUnchecked(): Promise<void> {
    const card = this.card();
    if (!card || this.busy()) return;
    this.reading.set(true);
    try {
      const claims = await readCardUnverified(card);
      this.showCard(claims, {verified: false, issuer: cardIssuer(claims)});
    } catch (err) {
      this.error.set(`The card could not be read: ${(err as Error).message}.`);
      this.reading.set(false);
    }
  }

  cardCheckText(check: CardCheck): string {
    if (check.verified) return 'Read from a SMART Health Card QR code. The backend checked its signature against your key.';
    const issuer = check.issuer ? ` It names ${check.issuer} as its issuer.` : '';
    return `Read from a SMART Health Card QR code WITHOUT checking its signature.${issuer}`;
  }

  private showCard(text: string, check: CardCheck): void {
    this.rawDocuments.set([text]);
    this.cardCheck.set(check);
    this.cardFailed.set(false);
    this.error.set(undefined);
    this.tab.set('contents');
    this.reading.set(false);
  }

  read(): void {
    const url = cleanShlLink(this.url());
    if (!url || this.busy()) return;
    this.reading.set(true);
    this.error.set(undefined);
    this.cardFailed.set(false);
    this.links.shlinkRead(this.tenantId(), url, this.passcode(), this.jwk()).subscribe({
      next: (documents) => {
        this.rawDocuments.set(documents ?? []);
        this.cardCheck.set(null);
        this.tab.set('contents');
        this.reading.set(false);
      },
      error: (err) => {
        this.error.set(`The link could not be read: ${shlErrorText(err)}`);
        this.reading.set(false);
      },
    });
  }

  importHistory(): void {
    const url = cleanShlLink(this.url());
    if (!url || this.busy()) return;
    this.importing.set(true);
    this.error.set(undefined);
    this.cardFailed.set(false);
    this.links.importShlink(this.tenantId(), url, this.passcode(), this.jwk()).subscribe({
      next: (history) => {
        this.history.set(history ?? {vaccinationEvents: []});
        this.tab.set('history');
        this.importing.set(false);
      },
      error: (err) => {
        this.error.set(`The link could not be read: ${shlErrorText(err)}`);
        this.importing.set(false);
      },
    });
  }
}
