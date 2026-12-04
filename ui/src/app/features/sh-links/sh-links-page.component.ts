import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {CodeEditorComponent, DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {InputTextModule} from 'primeng/inputtext';
import {MessageModule} from 'primeng/message';
import {TabsModule} from 'primeng/tabs';
import {TagModule} from 'primeng/tag';
import {TextareaModule} from 'primeng/textarea';
import {ReceivedHistoryDTO} from '../../core/models';
import {SmartHealthLinkService} from '../../core/services/fhir/smart-health-link.service';
import {selectCodeSet} from '../../core/store/code-maps/code-maps.selectors';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {selectRouteTenantId} from '../../core/store/router.selectors';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../shared/util/date';
import {dateSearchText, recordSearchText} from '../../shared/util/search-text';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';
import {cleanShlLink, readShlDocument, shlErrorText} from './shl-contents';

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

type ResultTab = 'contents' | 'history';

/**
 * The old UI's SMART Health Links page: paste a link (with its passcode and,
 * to check the cards' signatures, the issuer's public key), then see what it
 * holds, file by file with any IPS narrative, or as the patient and
 * immunizations the EHR reads from it. The backend fetches the link from
 * wherever it points; nothing is saved.
 */
@Component({
  selector: 'app-sh-links-page',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    ButtonModule,
    InputTextModule,
    MessageModule,
    TabsModule,
    TagModule,
    TextareaModule,
    CodeEditorComponent,
    DataTableComponent,
    DashboardPanelComponent,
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
        Health Cards, behind a single link. Paste one to see what it holds. The backend fetches the link
        from the server it points to and decrypts it. Nothing is saved.
      </p>

      <app-dashboard-panel title="Link" icon="pi pi-link">
        <form class="link-form" (submit)="$event.preventDefault(); read()">
          <div class="field wide">
            <label for="shl-url">SMART Health Link</label>
            <textarea
              pTextarea
              id="shl-url"
              name="url"
              rows="3"
              class="mono"
              [ngModel]="url()"
              (ngModelChange)="url.set($event)"
              placeholder="https://viewer.example/#shlink:/eyJ1cmwiOi…"
            ></textarea>
            <small class="hint">The link as shared, or just its shlink:/… part. Line breaks and spaces are left out.</small>
          </div>
          <div class="row">
            <div class="field">
              <label for="shl-passcode">Passcode</label>
              <input pInputText id="shl-passcode" name="passcode" [ngModel]="passcode()" (ngModelChange)="passcode.set($event)" />
              <small class="hint">When the link asks for one (its P flag).</small>
            </div>
            <div class="field wide">
              <label for="shl-jwk">Issuer public key (JWK)</label>
              <textarea
                pTextarea
                id="shl-jwk"
                name="jwk"
                rows="2"
                class="mono"
                [ngModel]="jwk()"
                (ngModelChange)="jwk.set($event)"
                placeholder='{"kty": "EC", "kid": "…", "crv": "P-256", "x": "…", "y": "…"}'
              ></textarea>
              <small class="hint">Checks the signatures of the health cards; the backend keeps it for your next reads.</small>
            </div>
          </div>
          <div class="actions">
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
          </div>
          @if (error(); as message) {
            <p-message severity="error" [text]="message" />
          }
        </form>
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
                      <div class="document-body" [class.split]="document.narratives.length">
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
                  <app-dashboard-panel title="Patient" icon="pi pi-user">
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
                  </app-dashboard-panel>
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
    </div>
  `,
  styleUrl: './sh-links-page.component.scss',
})
export class ShLinksPageComponent {
  private readonly store = inject(Store);
  private readonly links = inject(SmartHealthLinkService);
  private readonly locale = inject(LOCALE_ID);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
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

  read(): void {
    const url = cleanShlLink(this.url());
    if (!url || this.busy()) return;
    this.reading.set(true);
    this.error.set(undefined);
    this.links.shlinkRead(this.tenantId(), url, this.passcode(), this.jwk()).subscribe({
      next: (documents) => {
        this.rawDocuments.set(documents ?? []);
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
