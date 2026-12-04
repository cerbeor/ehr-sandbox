import {DatePipe, formatDate} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {CodeEditorComponent, DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrPatient, Feedback, Hl7Location, ImmunizationRegistry} from '../../../core/models';
import {hl7LocationLabel} from '../../forms/form-config';
import {patientDisplayName} from '../../pipes/patient-name.pipe';
import {parseApiDate} from '../../util/date';
import {dateSearchText, recordSearchText} from '../../util/search-text';
import {severityLabel, severityTone} from './feedback-severity';

/** Where the registry's documentation of its issue codes lives (the old UI's link). */
export const FEEDBACK_CODE_DOCUMENTATION =
  'https://docs.google.com/spreadsheets/d/1wlEM05xEzcBJgs3ZVf6T7gKl2dqUJlEeX3pJbLYr5P8/edit?gid=53175854#gid=53175854';

interface FeedbackRow extends DataRow {
  /** The whole record's values and what the row shows, for the search box (recordSearchText). */
  searchText: string;
  feedback: Feedback;
  /** The tag colour. */
  severity: ReturnType<typeof severityTone>;
  severityText: string;
  code: string;
  content: string;
  location: string;
  reported: Date | undefined;
  patientId: number;
  patient: string;
  vaccination: string;
  iis: string;
}

/**
 * A location as the registry wrote it (`abbreviated`, e.g. "RXA[1]-5"), else
 * built from its parts; the stored padding (an empty segment, zero positions)
 * says nothing.
 */
export function hl7LocationDisplay(location: Hl7Location | undefined): string {
  if (!location) return '';
  if (location.abbreviated) return location.abbreviated;
  if (!location.segmentId) return '';
  return hl7LocationLabel({
    ...location,
    fieldPosition: location.fieldPosition || undefined,
    componentNumber: location.componentNumber || undefined,
    subComponentNumber: location.subComponentNumber || undefined,
  } as Hl7Location);
}

/**
 * Data quality issues reported by the registry, for any scope. With
 * `references`, also the patient (linked to their page), immunization and IIS
 * each issue is about, as on the facility's Data Quality Issues page; with
 * `details`, a row opens the whole issue with its raw form.
 */
@Component({
  selector: 'app-feedback-table',
  standalone: true,
  imports: [DatePipe, RouterLink, DialogModule, TagModule, TooltipModule, CodeEditorComponent, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-data-table
      [rows]="rows()"
      [columns]="columns()"
      [loading]="loading()"
      [paginated]="paginated()"
      [scrollable]="scrollable()"
      [clickable]="details()"
      [searchFields]="['searchText']"
      searchPlaceholder="Search issues"
      emptyMessage="No issues reported."
      loadingMessage="Loading issues…"
      (rowSelect)="details() && selected.set($event.feedback)"
    >
      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('severity') {
            <p-tag [value]="row.severityText || '—'" [severity]="row.severity" [rounded]="true" />
          }
          @case ('code') {
            @if (row.code) {
              <span class="code">
                {{ row.code }}
                <a
                  class="code-doc"
                  [href]="codeDocumentation"
                  target="_blank"
                  rel="noopener"
                  pTooltip="What this code means"
                  [attr.aria-label]="'Documentation of the code ' + row.code"
                  (click)="$event.stopPropagation()"
                ><i class="pi pi-external-link" aria-hidden="true"></i></a>
              </span>
            } @else {
              —
            }
          }
          @case ('patient') {
            @if (row.patientId > 0) {
              <a
                class="patient-link"
                [routerLink]="['/t', tenantId(), 'f', facilityId(), 'patients', row.patientId]"
                (click)="$event.stopPropagation()"
              >{{ row.patient || 'Patient #' + row.patientId }}</a>
            } @else {
              —
            }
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

    @if (details()) {
      <p-dialog
        header="Issue"
        [visible]="!!selected()"
        (visibleChange)="$event || selected.set(undefined)"
        [modal]="true"
        [draggable]="false"
        [dismissableMask]="true"
        styleClass="messaging-dialog"
      >
        @if (selectedRow(); as row) {
          <dl class="issue">
            <dt>Severity</dt>
            <dd><p-tag [value]="row.severityText || '—'" [severity]="row.severity" [rounded]="true" /></dd>
            <dt>Code</dt>
            <dd>{{ row.code || '—' }}</dd>
            <dt>HL7 location</dt>
            <dd class="mono">{{ row.location || '—' }}</dd>
            <dt>Issue</dt>
            <dd>{{ row.content || '—' }}</dd>
            <dt>Reported</dt>
            <dd>{{ row.reported ? (row.reported | date: 'medium') : '—' }}</dd>
            @if (references()) {
              <dt>Patient</dt>
              <dd>{{ row.patient || (row.patientId > 0 ? 'Patient #' + row.patientId : '—') }}</dd>
              <dt>Immunization</dt>
              <dd>{{ row.vaccination || '—' }}</dd>
              <dt>IIS</dt>
              <dd>{{ row.iis || '—' }}</dd>
            }
          </dl>
          @if (row.feedback.raw) {
            <h3 class="raw-title">Raw</h3>
            <sui-code-editor [content]="row.feedback.raw" [readonly]="true" language="none" height="120px" />
          }
        }
      </p-dialog>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    sui-data-table { flex: 1; min-height: 0; }
    .code { display: inline-flex; align-items: center; gap: 0.35rem; white-space: nowrap; }
    .code-doc { color: var(--p-primary-color); font-size: 0.75rem; }
    .patient-link { color: var(--p-primary-color); text-decoration: none; font-weight: 550; }
    .patient-link:hover { text-decoration: underline; }
    .issue { display: grid; grid-template-columns: max-content 1fr; gap: 0.5rem 1.25rem; margin: 0; }
    .issue dt { color: var(--app-text-muted); font-size: 0.85rem; }
    .issue dd { margin: 0; }
    .mono { font-family: var(--app-font-mono, monospace); }
    .raw-title { margin: 1.25rem 0 0.5rem; font-size: 0.9rem; font-weight: 650; }
  `,
})
export class FeedbackTableComponent {
  private readonly locale = inject(LOCALE_ID);
  readonly codeDocumentation = FEEDBACK_CODE_DOCUMENTATION;

  readonly feedbacks = input.required<Feedback[]>();
  readonly loading = input(false);
  readonly paginated = input(true);
  readonly scrollable = input(false);
  /** Adds the patient, immunization and IIS columns (a facility's issues; a patient's page doesn't need them). */
  readonly references = input(false);
  /** A row opens the whole issue and its raw form. */
  readonly details = input(false);
  /** For the patient links. */
  readonly tenantId = input(0);
  readonly facilityId = input(0);
  /** The API sends an issue's patient as an id: named from these. */
  readonly patients = input<EhrPatient[]>([]);
  /** Names the IIS an issue came from, when it is sent as an id. */
  readonly registries = input<ImmunizationRegistry[]>([]);

  readonly selected = signal<Feedback | undefined>(undefined);
  readonly selectedRow = computed(() => this.rows().find((row) => row.feedback === this.selected()));

  readonly columns = computed<DataColumn[]>(() => [
    {field: 'severity', header: 'Severity', width: '7rem'},
    {field: 'code', header: 'Code', mono: true, width: '7rem'},
    {field: 'content', header: 'Issue'},
    {field: 'location', header: 'HL7 location', mono: true, width: '9rem'},
    ...(this.references()
      ? [
          {field: 'patient', header: 'Patient'},
          {field: 'vaccination', header: 'Immunization'},
          {field: 'iis', header: 'IIS'},
        ]
      : []),
    {field: 'reported', header: 'Reported', width: '11rem'},
  ]);

  readonly rows = computed<FeedbackRow[]>(() =>
    this.feedbacks().map((feedback, index) => {
      const location = (feedback.hl7Locations ?? []).map(hl7LocationDisplay).filter(Boolean).join(', ');
      const reported = parseApiDate(feedback.timestamp ? new Date(feedback.timestamp) : undefined);
      const patientId = typeof feedback.patient === 'number' ? feedback.patient : (feedback.patient?.id ?? -1);
      const patientRecord =
        typeof feedback.patient === 'object' ? feedback.patient : this.patients().find((p) => p.id === patientId);
      const patient = patientDisplayName(patientRecord as EhrPatient | undefined);
      const vaccination = this.vaccinationLabel(feedback);
      const iis = this.registryName(feedback.iis);
      const severityText = severityLabel(feedback.severity);
      return {
        feedback,
        id: feedback.id ?? index,
        searchText: recordSearchText(
          feedback,
          severityText,
          location,
          patient,
          vaccination,
          iis,
          dateSearchText(reported, 'short', this.locale),
        ),
        severity: severityTone(feedback.severity),
        severityText,
        code: feedback.code ?? '',
        content: feedback.content ?? '',
        location,
        reported,
        patientId,
        patient,
        vaccination,
        iis,
      };
    }),
  );

  private vaccinationLabel(feedback: Feedback): string {
    const vaccination = feedback.vaccinationEvent;
    if (vaccination === undefined || vaccination === null) return '';
    if (typeof vaccination === 'number') return `Immunization #${vaccination}`;
    const date = parseApiDate(vaccination.vaccine?.administeredDate);
    return [vaccination.vaccine?.vaccineCvxCode, date && formatDate(date, 'mediumDate', this.locale)]
      .filter(Boolean)
      .join(' · ');
  }

  private registryName(iis: string | undefined): string {
    if (!iis) return '';
    return this.registries().find((r) => String(r.id) === iis || r.name === iis)?.name ?? iis;
  }
}
