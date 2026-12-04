import {DatePipe, formatDate} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {AcknowledgementObject, EhrPatient, Feedback, VaccinationEvent} from '../../../core/models';
import {AckDisplayComponent, ackStatusLabel} from '../../messaging/ack-display.component';
import {patientDisplayName} from '../../pipes/patient-name.pipe';
import {parseApiDate} from '../../util/date';
import {dateSearchText, recordSearchText} from '../../util/search-text';
import {SummaryBarsComponent} from '../summary-bars/summary-bars.component';
import {ackSummary} from './ack-summary';

interface AckRow extends DataRow {
  ack: AcknowledgementObject<Feedback>;
  /** The whole record's values and what the row shows, for the search box (recordSearchText). */
  searchText: string;
  status: string;
  statusSeverity: string;
  messageId: string;
  patientId: number;
  patient: string;
  /** Birth date and MRN, under the name. */
  patientDetail: string;
  vaccination: string;
  timestamp: Date | undefined;
}

/** CVX and date per immunization; ids alone (as the API sends them) as a count. */
function vaccinationsLabel(vaccinations: (VaccinationEvent | number)[], locale: string): string {
  if (vaccinations.length && vaccinations.every((v) => typeof v === 'number')) {
    return vaccinations.length === 1 ? `Immunization #${vaccinations[0]}` : `${vaccinations.length} immunizations`;
  }
  return vaccinations
    .filter((v): v is VaccinationEvent => typeof v === 'object')
    .map((v) => {
      const date = parseApiDate(v.vaccine?.administeredDate);
      return [v.vaccine?.vaccineCvxCode, date && formatDate(date, 'mediumDate', locale)].filter(Boolean).join(' · ');
    })
    .join(', ');
}

/**
 * The facility's stored HL7v2 acknowledgements, as in the old UI's Data
 * quality card: status, message id, patient, vaccination and time per row,
 * the summary bars above, and the ACK itself in a dialog on a row click.
 */
@Component({
  selector: 'app-ack-table',
  standalone: true,
  imports: [DatePipe, RouterLink, DialogModule, TagModule, DataTableComponent, AckDisplayComponent, SummaryBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (acks().length) {
      <app-summary-bars [bars]="summary()" />
    }
    <sui-data-table
      [rows]="rows()"
      [columns]="columns"
      [loading]="loading()"
      [paginated]="false"
      [scrollable]="true"
      [searchFields]="['searchText']"
      searchPlaceholder="Search acknowledgements"
      emptyMessage="No acknowledgements yet. They are kept when an IIS answers an HL7v2 message."
      loadingMessage="Loading acknowledgements…"
      (rowSelect)="open($event.ack)"
    >
      <ng-template #cell let-row let-column="column">
        @switch (column.field) {
          @case ('status') {
            <p-tag class="status-tag" [value]="row.status" [severity]="$any(row.statusSeverity)" [rounded]="true" />
          }
          @case ('patient') {
            @if (row.patientId > 0) {
              <a
                class="patient-link"
                [routerLink]="['/t', tenantId(), 'f', facilityId(), 'patients', row.patientId]"
                [attr.aria-label]="'Open the patient ' + row.patient"
                (click)="$event.stopPropagation()"
              >{{ row.patient || 'Patient #' + row.patientId }}</a>
              @if (row.patientDetail) {
                <span class="detail">{{ row.patientDetail }}</span>
              }
            } @else {
              —
            }
          }
          @case ('timestamp') {
            {{ row.timestamp ? (row.timestamp | date: 'short') : '—' }}
          }
          @default {
            {{ row[column.field] || '—' }}
          }
        }
      </ng-template>
    </sui-data-table>

    <p-dialog
      [header]="'Acknowledgement ' + (selected()?.messageId ?? '')"
      [visible]="!!selected()"
      (visibleChange)="$event || selected.set(undefined)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="true"
      styleClass="messaging-dialog"
    >
      @if (selected(); as ack) {
        <app-ack-display [ack]="ack" />
      }
    </p-dialog>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    sui-data-table { flex: 1; min-height: 0; }
    .patient-link { color: var(--p-primary-color); text-decoration: none; font-weight: 550; }
    .patient-link:hover { text-decoration: underline; }
    .detail { display: block; font-size: 0.75rem; color: var(--app-text-muted); }
    .status-tag { white-space: nowrap; }
  `,
})
export class AckTableComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly acks = input.required<AcknowledgementObject<Feedback>[]>();
  readonly loading = input(false);
  /** For the patient links. */
  readonly tenantId = input.required<number>();
  readonly facilityId = input.required<number>();
  /** The facility's patients: the API sends an acknowledgement's patient as an id, named from these. */
  readonly patients = input<EhrPatient[]>([]);

  readonly summary = computed(() => ackSummary(this.acks()));

  readonly selected = signal<AcknowledgementObject<Feedback> | undefined>(undefined);

  readonly columns: DataColumn[] = [
    {field: 'status', header: 'Status'},
    {field: 'messageId', header: 'Message', mono: true},
    {field: 'patient', header: 'Patient'},
    {field: 'vaccination', header: 'Vaccination'},
    {field: 'timestamp', header: 'Time', width: '8rem'},
  ];

  readonly rows = computed<AckRow[]>(() =>
    this.acks().map((ack, index) => {
      const status = ackStatusLabel(ack.msa_2);
      const patientId = typeof ack.patient === 'number' ? ack.patient : (ack.patient?.id ?? -1);
      const patient = typeof ack.patient === 'object' ? ack.patient : this.patients().find((p) => p.id === patientId);
      const name = patientDisplayName(patient as EhrPatient | undefined);
      const birthDate = parseApiDate(patient?.birthDate);
      const patientDetail = [
        birthDate && formatDate(birthDate, 'mediumDate', this.locale),
        patient?.identifiers?.find((i) => i.type === 'MR')?.value ?? patient?.identifiers?.[0]?.value,
      ]
        .filter(Boolean)
        .join(' · ');
      const vaccination = vaccinationsLabel(ack.vaccinations ?? [], this.locale);
      const timestamp = ack.timestamp ? new Date(ack.timestamp) : undefined;
      return {
        ack,
        id: ack.id ?? index,
        searchText: recordSearchText(
          ack,
          status.text,
          name,
          patientDetail,
          vaccination,
          dateSearchText(timestamp, 'short', this.locale),
        ),
        status: status.text,
        statusSeverity: status.severity,
        messageId: ack.messageId ?? '',
        patientId,
        patient: name,
        patientDetail,
        vaccination,
        timestamp,
      };
    }),
  );

  open(ack: AcknowledgementObject<Feedback>): void {
    this.selected.set(ack);
  }
}
