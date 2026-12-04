import {ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild} from '@angular/core';
import {JsonViewerDialogComponent} from '@cerbeor/sandbox-ui/ui';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {CardModule} from 'primeng/card';
import {DialogModule} from 'primeng/dialog';
import {EhrPatient, VaccinationEvent} from '../../core/models';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {RemoteHistoryDialogComponent, RemoteHistoryTarget} from '../patient/remote-history/remote-history-dialog.component';
import {LocalCopyDialogComponent, LocalCopyTarget} from '../patient/local-copy/local-copy-dialog.component';
import {
  selectAllPatients,
  selectCurrentPatient,
  selectCurrentPatientId,
  selectPatientsLoading,
} from '../../core/store/patient/patient.selectors';
import {selectRouteFacilityId, selectRouteTenantId,} from '../../core/store/router.selectors';
import {VaccinationActions} from '../../core/store/vaccination/vaccination.actions';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {selectAllVaccinations, selectVaccinationsLoading,} from '../../core/store/vaccination/vaccination.selectors';
import {MessageService} from 'primeng/api';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {RECORD_TOOL_NAMES} from '../../shared/components/record-tools/record-tools.config';
import {PatientHl7Component, patientHl7Title} from '../../shared/messaging/patient-hl7.component';
import {
  FhirSendDialogComponent,
  FhirSendMode,
  FhirSendTarget,
  fhirSendTitle,
} from '../../shared/fhir-send/fhir-send-dialog.component';
import {PatientFormComponent} from '../patient/patient-form/patient-form.component';
import {VaccinationFormComponent} from '../vaccination/vaccination-form/vaccination-form.component';
import {DashboardPanelComponent} from './dashboard-panel/dashboard-panel.component';
import {AckTableComponent} from '../../shared/components/ack-table/ack-table.component';
import {AckActions} from '../../core/store/ack/ack.actions';
import {selectAcks, selectAcksLoading} from '../../core/store/ack/ack.selectors';
import {
  PatientSummaryTableComponent,
  PatientToolRequest,
} from './patient-summary-table/patient-summary-table.component';
import {
  VaccinationSummaryTableComponent,
  VaccinationToolRequest,
} from './vaccination-summary-table/vaccination-summary-table.component';

/**
 * Facility dashboard: patients on the left, the selected patient's
 * vaccinations below, with quality and forecast panels alongside.
 *
 * Selecting a patient navigates (…/patients/:patientId) rather than setting
 * a service field, so the dashboard state is shareable as a url.
 */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    JsonViewerDialogComponent,
    FhirSendDialogComponent,
    CardModule,
    DialogModule,
    PatientFormComponent,
    VaccinationFormComponent,
    DashboardPanelComponent,
    AckTableComponent,
    PatientHl7Component,
    PatientSummaryTableComponent,
    VaccinationSummaryTableComponent,
    RemoteHistoryDialogComponent, LocalCopyDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dashboard">
      <app-dashboard-panel
        class="panel panel--patients"
        title="Patients"
        icon="pi pi-users"
        [count]="patients().length"
        [loading]="patientsLoading()"
      >
        <app-patient-summary-table
          [patients]="patients()"
          [loading]="patientsLoading()"
          [selectedId]="selectedPatientId()"
          [canEdit]="hasFacility()"
          (patientSelect)="selectPatient($event)"
          (create)="openCreate()"
          (populate)="populateFacility()"
          (toolSelect)="onPatientTool($event)"
        />
      </app-dashboard-panel>

      <!-- The old UI's Data quality card: the facility's acknowledgements, with their summary. -->
      <app-dashboard-panel
        class="panel panel--quality"
        title="Data quality"
        icon="pi pi-exclamation-triangle"
        [count]="acks().length"
        [loading]="acksLoading()"
      >
        <app-ack-table
          [acks]="acks()"
          [loading]="acksLoading()"
          [tenantId]="tenantId()"
          [facilityId]="facilityId()"
          [patients]="patients()"
        />
      </app-dashboard-panel>

      <app-dashboard-panel
        class="panel panel--vaccinations"
        [title]="vaccinationsTitle()"
        icon="pi pi-syringe"
        [count]="vaccinations().length"
        [loading]="vaccinationsLoading()"
      >
        @if (selectedPatientId() > 0) {
          <app-vaccination-summary-table
            [vaccinations]="vaccinations()"
            [loading]="vaccinationsLoading()"
            [canEdit]="selectedPatientId() > 0"
            (create)="openVaccinationCreate()"
            (populate)="populatePatient()"
            (toolSelect)="onVaccinationTool($event)"
          />
        } @else {
          <p class="placeholder">Select a patient to see their immunizations.</p>
        }
      </app-dashboard-panel>

      <p-dialog
        [header]="editingPatient() ? 'Edit patient' : 'New patient'"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        [dismissableMask]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-patient-form
            [patient]="editingPatient()"
            (saved)="onSaved()"
            (cancelled)="formOpen.set(false)"
          />
        }
      </p-dialog>

      <p-dialog
        [header]="editingVaccination() ? 'Edit immunization' : 'New immunization'"
        [visible]="vaccinationFormOpen()"
        (visibleChange)="vaccinationFormOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (vaccinationFormOpen()) {
          <app-vaccination-form
            [vaccination]="editingVaccination()"
            (saved)="onVaccinationSaved()"
            (cancelled)="vaccinationFormOpen.set(false)"
          />
        }
      </p-dialog>

      <app-dashboard-panel
        class="panel panel--forecast"
        title="Recommendations"
        icon="pi pi-calendar"
      >
        <p class="placeholder">
          @if (selectedPatientId() > 0) {
            Forecast returned by the registry will appear here.
          } @else {
            Select a patient to request a forecast.
          }
        </p>
      </app-dashboard-panel>

      <p-dialog
        [header]="messagingTitle()"
        [visible]="messagingOpen()"
        (visibleChange)="messagingOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        [dismissableMask]="false"
        styleClass="messaging-dialog"
      >
        @if (messagingOpen()) {
          <app-patient-hl7
            [context]="messagingContext()"
            [vaccinationId]="messagingVaccinationId()"
            [vaccinationCount]="undefined"
            (sent)="onFhirSent()"
          />
        }
      </p-dialog>

      <p-dialog
        [header]="fhirTitle()"
        [visible]="!!fhirTarget()"
        (visibleChange)="$event || fhirTarget.set(null)"
        [modal]="true"
        [draggable]="false"
        [dismissableMask]="false"
        styleClass="form-dialog"
      >
        @if (fhirTarget(); as target) {
          <app-fhir-send-dialog [target]="target" (sent)="onFhirSent()" />
        }
      </p-dialog>
      <app-remote-history-dialog [target]="remoteHistoryTarget()" (closed)="remoteHistoryTarget.set(null)" (saved)="onRemoteHistorySaved()" />
      <app-local-copy-dialog [target]="localCopyTarget()" (closed)="localCopyTarget.set(null)" />
      <sui-json-viewer-dialog [header]="jsonTitle()" />
    </div>
  `,
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly patients = this.store.selectSignal(selectAllPatients);
  /** The patient whose remote history is open. */
  readonly remoteHistoryTarget = signal<RemoteHistoryTarget | null>(null);
  readonly localCopyTarget = signal<LocalCopyTarget | null>(null);
  /** The library's JSON viewer, as on the group pages (the old UI's JSON tool). */
  readonly jsonViewer = viewChild.required(JsonViewerDialogComponent);
  readonly jsonTitle = signal('JSON');
  readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  readonly selectedPatientId = this.store.selectSignal(selectCurrentPatientId);
  readonly selectedPatient = this.store.selectSignal(selectCurrentPatient);


  readonly formOpen = signal(false);
  readonly editingPatient = signal<EhrPatient | undefined>(undefined);
  readonly vaccinationFormOpen = signal(false);
  readonly editingVaccination = signal<VaccinationEvent | undefined>(undefined);

  // HL7 messaging dialog — one dialog, driven by the tool that opened it.
  readonly messagingOpen = signal(false);

  readonly fhirTarget = signal<FhirSendTarget | null>(null);
  readonly fhirTitle = computed(() => fhirSendTitle(this.fhirTarget()));
  readonly messagingContext = signal<MessagingContext>({tenantId: -1, facilityId: -1, patientId: -1});
  readonly messagingVaccinationId = signal<number | undefined>(undefined);
  readonly messagingTitle = computed(() => patientHl7Title(this.messagingVaccinationId()));

  readonly vaccinations = this.store.selectSignal(selectAllVaccinations);
  readonly vaccinationsLoading = this.store.selectSignal(selectVaccinationsLoading);

  readonly acks = this.store.selectSignal(selectAcks);
  readonly acksLoading = this.store.selectSignal(selectAcksLoading);

  readonly hasFacility = computed(() => this.tenantId() > 0 && this.facilityId() > 0);

  readonly vaccinationsTitle = computed(() => {
    const patient = this.selectedPatient();
    const name = patient?.names?.[0];
    return name ? `Immunizations — ${name.nameFirst} ${name.nameLast}` : 'Immunizations';
  });

  constructor() {
    // Load the facility's patients whenever the route context resolves.
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) {
        this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
        this.store.dispatch(AckActions.loadFacilityAcks({tenantId, facilityId}));
      }
    });

    // And the selected patient's vaccinations.
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      const patientId = this.selectedPatientId();
      if (tenantId > 0 && facilityId > 0 && patientId > 0) {
        this.store.dispatch(
          VaccinationActions.loadVaccinations({tenantId, facilityId, patientId}),
        );
      }
    });
  }

  selectPatient(patient: EhrPatient): void {
    this.router.navigate([
      '/t',
      this.tenantId(),
      'f',
      this.facilityId(),
      'dashboard',
      'patients',
      patient.id,
    ]);
  }

  populateFacility(): void {
    this.store.dispatch(
      PatientActions.populateFacility({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
      }),
    );
  }

  populatePatient(): void {
    this.store.dispatch(
      PatientActions.populatePatient({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
        patientId: this.selectedPatientId(),
      }),
    );
  }

  onPatientTool({action, patient}: PatientToolRequest): void {
    if (action === 'open') {
      this.router.navigate([
        '/t',
        this.tenantId(),
        'f',
        this.facilityId(),
        'patients',
        patient.id,
      ]);
      return;
    }
    if (action === 'edit') {
      this.openEdit(patient);
      return;
    }
    if (action === 'hl7') {
      this.openMessaging({tenantId: this.tenantId(), facilityId: this.facilityId(), patientId: patient.id!}, undefined);
      return;
    }
    if (action === 'fhir' || action === 'ips') {
      this.openFhir(patient.id!, undefined, action === 'ips' ? 'ips' : 'resource');
      return;
    }
    if (action === 'remoteHistory') {
      this.remoteHistoryTarget.set({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
        patientId: patient.id!,
        label: patientDisplayName(patient) || `Patient ${patient.id}`,
      });
      return;
    }
    if (action === 'localCopy') {
      this.openLocalCopy(patient);
      return;
    }
    if (action === 'json') {
      this.showJson(patientDisplayName(patient) || `Patient ${patient.id}`, patient);
      return;
    }
    this.notImplemented(RECORD_TOOL_NAMES[action]);
  }

  openCreate(): void {
    this.editingPatient.set(undefined);
    this.formOpen.set(true);
  }

  openEdit(patient: EhrPatient): void {
    this.editingPatient.set(patient);
    this.formOpen.set(true);
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.store.dispatch(PatientActions.refresh());
  }

  onVaccinationTool({action, vaccination}: VaccinationToolRequest): void {
    if (action === 'edit') {
      this.editingVaccination.set(vaccination);
      this.vaccinationFormOpen.set(true);
      return;
    }
    if (action === 'hl7') {
      this.openMessaging(
        {tenantId: this.tenantId(), facilityId: this.facilityId(), patientId: this.selectedPatientId()},
        vaccination.id,
      );
      return;
    }
    if (action === 'fhir') {
      this.openFhir(this.selectedPatientId(), vaccination.id, 'resource');
      return;
    }
    if (action === 'localCopy') {
      const patient = this.selectedPatient();
      if (patient) this.openLocalCopy(patient, vaccination);
      return;
    }
    if (action === 'json') {
      this.showJson(`Immunization #${vaccination.id}`, vaccination);
      return;
    }
    this.notImplemented(RECORD_TOOL_NAMES[action]);
  }

  private showJson(label: string, record: unknown): void {
    this.jsonTitle.set(`JSON — ${label}`);
    this.jsonViewer().open(JSON.stringify(record ?? null, null, 2));
  }

  private openLocalCopy(patient: EhrPatient, vaccination?: VaccinationEvent): void {
    this.localCopyTarget.set({
      tenantId: this.tenantId(),
      facilityId: this.facilityId(),
      patientId: patient.id!,
      vaccination,
      label: patientDisplayName(patient) || `Patient ${patient.id}`,
    });
  }

  private openFhir(patientId: number, vaccinationId: number | undefined, mode: FhirSendMode): void {
    this.fhirTarget.set({tenantId: this.tenantId(), facilityId: this.facilityId(), patientId, vaccinationId, mode});
  }

  /** The registry's answer may have added feedback, which the patient rows count, and an acknowledgement. */
  onFhirSent(): void {
    this.store.dispatch(PatientActions.refresh());
    this.store.dispatch(AckActions.refresh());
  }

  private openMessaging(ctx: MessagingContext, vaccinationId: number | undefined): void {
    this.messagingContext.set(ctx);
    this.messagingVaccinationId.set(vaccinationId);
    this.messagingOpen.set(true);
  }

  openVaccinationCreate(): void {
    this.editingVaccination.set(undefined);
    this.vaccinationFormOpen.set(true);
  }

  /** An immunization was imported or merged: the patient's counts and history changed. */
  onRemoteHistorySaved(): void {
    this.store.dispatch(PatientActions.refresh());
    this.store.dispatch(VaccinationActions.refresh());
  }

  onVaccinationSaved(): void {
    this.vaccinationFormOpen.set(false);
    this.store.dispatch(VaccinationActions.refresh());
  }

  /** Dialogs are not built yet; say so rather than failing silently. */
  notImplemented(feature: string): void {
    this.messageService.add({
      severity: 'info',
      summary: `${feature} is not available yet`,
      detail: 'This dialog has not been migrated to the new UI yet.',
      life: 3500,
    });
  }
}
