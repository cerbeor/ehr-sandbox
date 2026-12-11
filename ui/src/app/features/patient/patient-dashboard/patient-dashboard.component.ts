import {ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {ConfirmationService, MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {ConfirmDialogModule} from 'primeng/confirmdialog';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {JsonViewerDialogComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {VaccinationEvent} from '../../../core/models';
import {MessagingContext} from '../../../core/services/fhir/messaging.service';
import {PatientHl7Component, patientHl7Title} from '../../../shared/messaging/patient-hl7.component';
import {
  FhirSendDialogComponent,
  FhirSendMode,
  FhirSendTarget,
  fhirSendTitle,
} from '../../../shared/fhir-send/fhir-send-dialog.component';
import {FeedbackActions} from '../../../core/store/feedback/feedback.actions';
import {selectFeedbackLoading, selectFeedbacks,} from '../../../core/store/feedback/feedback.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectCurrentPatient, selectPatientHistory,} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId, selectRoutePatientId, selectRouteTenantId,} from '../../../core/store/router.selectors';
import {VaccinationActions} from '../../../core/store/vaccination/vaccination.actions';
import {GroupActions} from '../../../core/store/group/group.actions';
import {selectAllGroups} from '../../../core/store/group/group.selectors';
import {selectAllVaccinations, selectVaccinationsLoading,} from '../../../core/store/vaccination/vaccination.selectors';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {
  VaccinationSummaryTableComponent,
  VaccinationToolRequest,
} from '../../dashboard/vaccination-summary-table/vaccination-summary-table.component';
import {VaccinationFormComponent} from '../../vaccination/vaccination-form/vaccination-form.component';
import {FeedbackTableComponent} from '../../../shared/components/feedback-table/feedback-table.component';
import {HistoryTableComponent} from '../../../shared/components/history-table/history-table.component';
import {
  CLEAR_ACKS_TOOL,
  PATIENT_TOOLS,
  RECORD_TOOL_NAMES,
  RecordToolAction,
} from '../../../shared/components/record-tools/record-tools.config';
import {FeedbackService} from '../../../core/services';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {PatientFormComponent} from '../patient-form/patient-form.component';
import {RemoteHistoryDialogComponent, RemoteHistoryTarget} from '../remote-history/remote-history-dialog.component';
import {LocalCopyDialogComponent, LocalCopyTarget} from '../local-copy/local-copy-dialog.component';
import {selectCurrentFacility} from '../../../core/store/facility/facility.selectors';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {TooltipModule} from 'primeng/tooltip';

/**
 * Everything about one patient: actions, group membership, registry issues,
 * immunizations, forecast and audit history. Mirrors the old UI's layout.
 */
@Component({
  selector: 'app-patient-dashboard',
  standalone: true,
  imports: [
    JsonViewerDialogComponent,
    FhirSendDialogComponent,
    ButtonModule,
    ConfirmDialogModule,
    DialogModule,
    TagModule,
    DashboardPanelComponent,
    FeedbackTableComponent,
    HistoryTableComponent,
    PatientHl7Component,
    RecordToolsComponent,
    VaccinationSummaryTableComponent,
    PatientFormComponent,
    VaccinationFormComponent,
    RouterLink,
    ScopeIntroComponent,
    TooltipModule,
    RemoteHistoryDialogComponent, LocalCopyDialogComponent,
  ],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-patient">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-user"></i></span>
          <h1>{{ patientName() }}</h1>
          @if (patient()?.sex; as sex) {
            <p-tag [value]="sex" severity="secondary" [rounded]="true" />
          }
          @if (facility(); as current) {
            <a
              class="scope-chip scope-facility"
              [routerLink]="['/t', tenantId(), 'f', facilityId(), 'facility']"
              pTooltip="Facility this patient is recorded in: open its page"
              tooltipPosition="bottom"
            ><i class="pi pi-building-columns"></i>{{ current.nameDisplay }}</a>
          }
        </div>
        <div class="header-actions">
          <p-button
            label="Dashboard"
            icon="pi pi-th-large"
            severity="secondary"
            [outlined]="true"
            pTooltip="See this patient on the facility dashboard"
            tooltipPosition="bottom"
            (onClick)="openDashboard()"
          />
          <p-button
            label="All patients"
            icon="pi pi-arrow-left"
            severity="secondary"
            [text]="true"
            (onClick)="openPatients()"
          />
        </div>
      </header>

      <app-scope-intro
        level="patient"
        storageKey="patient-details"
        title="This patient"
        icon="pi pi-user"
        question="About this patient"
        [facts]="facts()"
      >
        A patient is recorded in this facility with their immunizations. Sending them to an IIS, as an
        HL7v2 VXU or in FHIR, is how the IIS learns about them; the issues it answers with are listed
        here, and shown on the fields they concern when you edit the patient.
      </app-scope-intro>

      <div class="grid">
        <app-dashboard-panel class="panel panel--tools" title="Actions" icon="pi pi-wrench">
          <sui-record-tools [tools]="patientTools" (toolSelect)="onTool($event)" />
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--groups" title="Groups" icon="pi pi-clone">
          @if (groupNames().length) {
            <div class="groups">
              <!-- As in the old UI, a group opens its page; one not found in this facility stays a plain tag. -->
              @for (group of patientGroups(); track group.name) {
                @if (group.id > 0) {
                  <a
                    class="scope-chip scope-group"
                    [routerLink]="['/t', tenantId(), 'f', facilityId(), 'groups', group.id, 'details']"
                    [attr.aria-label]="'Open the group ' + group.name"
                  ><i class="pi pi-users" aria-hidden="true"></i>{{ group.name }}</a>
                } @else {
                  <p-tag [value]="group.name" severity="info" [rounded]="true" />
                }
              }
            </div>
          } @else {
            <p class="placeholder">Not a member of any group.</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--issues"
          title="Data quality issues"
          icon="pi pi-exclamation-triangle"
          [count]="feedbacks().length"
          [loading]="feedbackLoading()"
        >
          <app-feedback-table
            [feedbacks]="feedbacks()"
            [loading]="feedbackLoading()"
            [paginated]="false"
          />
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--vaccinations"
          title="Immunizations"
          icon="pi pi-syringe"
          [count]="vaccinations().length"
          [loading]="vaccinationsLoading()"
        >
          <app-vaccination-summary-table
            [vaccinations]="vaccinations()"
            [loading]="vaccinationsLoading()"
            [canEdit]="true"
            (create)="openVaccinationCreate()"
            (populate)="populate()"
            (toolSelect)="onVaccinationTool($event)"
          />
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--forecast"
          title="Recommendations"
          icon="pi pi-calendar"
        >
          <p class="placeholder">Forecast returned by the registry will appear here.</p>
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--history"
          title="History"
          icon="pi pi-history"
          [count]="history().length"
        >
          <app-history-table [revisions]="history()" />
        </app-dashboard-panel>
      </div>

      <p-dialog
        header="Edit patient"
        [visible]="editOpen()"
        (visibleChange)="editOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (editOpen()) {
          <app-patient-form
            [patient]="patient()"
            [issues]="feedbacks()"
            (saved)="onPatientSaved()"
            (cancelled)="editOpen.set(false)"
          />
        }
      </p-dialog>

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
            [vaccinationCount]="vaccinations().length"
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
      <app-remote-history-dialog [target]="remoteHistoryTarget()" (closed)="remoteHistoryTarget.set(null)" (saved)="onRemoteHistorySaved()" />
      <app-local-copy-dialog [target]="localCopyTarget()" (closed)="localCopyTarget.set(null)" />
      <sui-json-viewer-dialog [header]="jsonTitle()" />
      <p-confirmdialog />
    </div>
  `,
  styleUrl: './patient-dashboard.component.scss',
})
export class PatientDashboardComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly feedbackService = inject(FeedbackService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly patientId = this.store.selectSignal(selectRoutePatientId);

  readonly patient = this.store.selectSignal(selectCurrentPatient);
  /** The patient whose remote history is open. */
  readonly remoteHistoryTarget = signal<RemoteHistoryTarget | null>(null);
  readonly localCopyTarget = signal<LocalCopyTarget | null>(null);
  /** The library's JSON viewer, as on the group pages (the old UI's JSON tool). */
  readonly jsonViewer = viewChild.required(JsonViewerDialogComponent);
  readonly jsonTitle = signal('JSON');
  readonly vaccinations = this.store.selectSignal(selectAllVaccinations);
  readonly vaccinationsLoading = this.store.selectSignal(selectVaccinationsLoading);
  readonly feedbacks = this.store.selectSignal(selectFeedbacks);
  readonly feedbackLoading = this.store.selectSignal(selectFeedbackLoading);
  readonly history = this.store.selectSignal(selectPatientHistory);


  readonly editOpen = signal(false);
  readonly vaccinationFormOpen = signal(false);
  readonly editingVaccination = signal<VaccinationEvent | undefined>(undefined);

  readonly messagingOpen = signal(false);

  readonly fhirTarget = signal<FhirSendTarget | null>(null);
  readonly fhirTitle = computed(() => fhirSendTitle(this.fhirTarget()));
  readonly messagingContext = signal<MessagingContext>({tenantId: -1, facilityId: -1, patientId: -1});
  readonly messagingVaccinationId = signal<number | undefined>(undefined);
  readonly messagingTitle = computed(() => patientHl7Title(this.messagingVaccinationId()));

  readonly patientTools = [...PATIENT_TOOLS.filter((tool) => tool.action !== 'open'), CLEAR_ACKS_TOOL];

  readonly patientName = computed(() => {
    const patient = this.patient();
    return patient ? patientDisplayName(patient) || 'Unnamed patient' : 'Patient';
  });

  readonly groupNames = computed(() => (this.patient()?.groupNames ?? []).map(String));
  private readonly facilityGroups = this.store.selectSignal(selectAllGroups);
  /** The patient's groups by name (all the API gives), matched to the facility's groups for their ids. */
  readonly patientGroups = computed(() =>
    this.groupNames().map((name) => ({name, id: this.facilityGroups().find((g) => g.name === name)?.id ?? -1})),
  );
  readonly issueCount = computed(() => this.feedbacks().length);
  readonly facility = this.store.selectSignal(selectCurrentFacility);

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Immunizations', value: this.vaccinationsLoading() ? '…' : this.vaccinations().length},
    {label: 'Issues', value: this.feedbackLoading() ? '…' : this.issueCount()},
    {label: 'Groups', value: this.groupNames().length},
  ]);

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      const patientId = this.patientId();
      if (tenantId > 0 && facilityId > 0 && patientId > 0) {
        this.store.dispatch(PatientActions.loadPatient({tenantId, facilityId, patientId}));
        this.store.dispatch(PatientActions.loadHistory({tenantId, facilityId, patientId}));
        this.store.dispatch(
          VaccinationActions.loadVaccinations({tenantId, facilityId, patientId}),
        );
        this.store.dispatch(
          FeedbackActions.loadPatientFeedback({tenantId, facilityId, patientId}),
        );
        this.store.dispatch(GroupActions.loadGroups({tenantId, facilityId}));
      }
    });
  }

  /** The dashboard, with this patient selected. */
  openDashboard(): void {
    this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'dashboard', 'patients', this.patientId()]);
  }

  openPatients(): void {
    this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients']);
  }

  onTool(action: RecordToolAction): void {
    if (action === 'edit') {
      this.editOpen.set(true);
      return;
    }
    if (action === 'hl7') {
      this.openMessaging(
        {tenantId: this.tenantId(), facilityId: this.facilityId(), patientId: this.patientId()},
        undefined,
      );
      return;
    }
    if (action === 'fhir' || action === 'ips') {
      this.openFhir(undefined, action === 'ips' ? 'ips' : 'resource');
      return;
    }
    if (action === 'remoteHistory') {
      this.remoteHistoryTarget.set({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
        patientId: this.patientId(),
        label: patientDisplayName(this.patient()) || `Patient ${this.patientId()}`,
      });
      return;
    }
    if (action === 'localCopy') {
      this.openLocalCopy();
      return;
    }
    if (action === 'json') {
      this.showJson(patientDisplayName(this.patient()) || `Patient ${this.patientId()}`, this.patient());
      return;
    }
    if (action === 'clearAcks') {
      this.confirmClearAcks();
      return;
    }
    this.notImplemented(action);
  }

  /**
   * Deletes, once confirmed, the patient's stored acknowledgements and data quality
   * issues, then reloads the issues. A failure is reported by the global error toast.
   */
  private confirmClearAcks(): void {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const patientId = this.patientId();
    this.confirmationService.confirm({
      header: 'Clear acknowledgements',
      message: "This patient's stored acknowledgements and all their data quality issues will be deleted. This cannot be undone.",
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Clear',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () =>
        this.feedbackService.cleanPatientAcks(tenantId, facilityId, patientId).subscribe({
          next: () => {
            this.store.dispatch(FeedbackActions.loadPatientFeedback({tenantId, facilityId, patientId}));
            this.messageService.add({severity: 'success', summary: 'Acknowledgements cleared', life: 2500});
          },
          error: () => undefined,
        }),
    });
  }

  onVaccinationTool({action, vaccination}: VaccinationToolRequest): void {
    if (action === 'edit') {
      this.editingVaccination.set(vaccination);
      this.vaccinationFormOpen.set(true);
      return;
    }
    if (action === 'hl7') {
      this.openMessaging(
        {tenantId: this.tenantId(), facilityId: this.facilityId(), patientId: this.patientId()},
        vaccination.id,
      );
      return;
    }
    if (action === 'fhir') {
      this.openFhir(vaccination.id, 'resource');
      return;
    }
    if (action === 'localCopy') {
      this.openLocalCopy(vaccination);
      return;
    }
    if (action === 'json') {
      this.showJson(`Immunization #${vaccination.id}`, vaccination);
      return;
    }
    this.notImplemented(action);
  }

  private showJson(label: string, record: unknown): void {
    this.jsonTitle.set(`JSON — ${label}`);
    this.jsonViewer().open(JSON.stringify(record ?? null, null, 2));
  }

  private openLocalCopy(vaccination?: VaccinationEvent): void {
    this.localCopyTarget.set({
      tenantId: this.tenantId(),
      facilityId: this.facilityId(),
      patientId: this.patientId(),
      vaccination,
      label: patientDisplayName(this.patient()) || `Patient ${this.patientId()}`,
    });
  }

  private openFhir(vaccinationId: number | undefined, mode: FhirSendMode): void {
    this.fhirTarget.set({
      tenantId: this.tenantId(),
      facilityId: this.facilityId(),
      patientId: this.patientId(),
      vaccinationId,
      mode,
    });
  }

  /** The registry's answer may have added feedback for this patient. */
  onFhirSent(): void {
    this.store.dispatch(
      FeedbackActions.loadPatientFeedback({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
        patientId: this.patientId(),
      }),
    );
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

  populate(): void {
    this.store.dispatch(
      PatientActions.populatePatient({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
        patientId: this.patientId(),
      }),
    );
  }

  onPatientSaved(): void {
    this.editOpen.set(false);
    this.store.dispatch(PatientActions.refresh());
  }

  onVaccinationSaved(): void {
    this.vaccinationFormOpen.set(false);
    this.store.dispatch(VaccinationActions.refresh());
  }

  /** An immunization was imported or merged from the remote history. */
  onRemoteHistorySaved(): void {
    this.store.dispatch(VaccinationActions.refresh());
  }

  private notImplemented(action: RecordToolAction): void {
    this.messageService.add({
      severity: 'info',
      summary: `${RECORD_TOOL_NAMES[action]} is not available yet`,
      detail: 'This dialog has not been migrated to the new UI yet.',
      life: 3500,
    });
  }
}
