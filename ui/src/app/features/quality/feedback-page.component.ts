import {ChangeDetectionStrategy, Component, computed, effect, inject} from '@angular/core';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {FeedbackActions} from '../../core/store/feedback/feedback.actions';
import {selectFeedbackLoading, selectFeedbacks} from '../../core/store/feedback/feedback.selectors';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../core/store/patient/patient.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries} from '../../core/store/registry/registry.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {severityCounts} from '../../shared/components/feedback-table/feedback-severity';
import {FeedbackTableComponent} from '../../shared/components/feedback-table/feedback-table.component';
import {issuesBar, SummaryBarsComponent} from '../../shared/components/summary-bars/summary-bars.component';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';

/**
 * The old UI's Data Quality Issues page: every issue the IIS answers reported
 * against this facility, with the patient, immunization and IIS each is about,
 * their split by severity, and a row opening the whole issue.
 */
@Component({
  selector: 'app-feedback-page',
  standalone: true,
  imports: [ButtonModule, DashboardPanelComponent, FeedbackTableComponent, SummaryBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>Data Quality Issues</h1>
          @if (facility(); as current) {
            <span class="subtitle">in {{ current.nameDisplay }}</span>
          }
        </div>
        <p-button label="Refresh" icon="pi pi-refresh" severity="secondary" [text]="true" [loading]="loading()" (onClick)="load()" />
      </header>
      <p class="intro">
        What IIS answers reported about this facility's messages: the errors and warnings of HL7v2
        acknowledgements and FHIR OperationOutcomes. A row opens the whole issue.
      </p>

      <app-dashboard-panel class="table-panel" title="Issues" icon="pi pi-exclamation-triangle" [count]="feedbacks().length" [loading]="loading()">
        @if (feedbacks().length) {
          <app-summary-bars [bars]="bars()" />
        }
        <app-feedback-table
          [feedbacks]="feedbacks()"
          [loading]="loading()"
          [references]="true"
          [details]="true"
          [paginated]="false"
          [tenantId]="tenantId()"
          [facilityId]="facilityId()"
          [patients]="patients()"
          [registries]="registries()"
        />
      </app-dashboard-panel>
    </div>
  `,
  styleUrl: './quality-page.scss',
})
export class FeedbackPageComponent {
  private readonly store = inject(Store);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly facility = this.store.selectSignal(selectCurrentFacility);
  readonly feedbacks = this.store.selectSignal(selectFeedbacks);
  readonly loading = this.store.selectSignal(selectFeedbackLoading);
  readonly patients = this.store.selectSignal(selectAllPatients);
  readonly registries = this.store.selectSignal(selectAllRegistries);

  /** One bar: the issues by severity. */
  readonly bars = computed(() => {
    const counts = severityCounts(this.feedbacks());
    return [
      issuesBar({errors: counts.error, warnings: counts.warning, notices: counts.notice, infos: counts.info, other: counts.other}),
    ];
  });

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());
    effect(() => {
      if (this.tenantId() > 0 && this.facilityId() > 0) this.load();
    });
  }

  /** The facility's issues, and its patients to name them. */
  load(): void {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    this.store.dispatch(FeedbackActions.loadFacilityFeedback({tenantId, facilityId}));
    this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
  }
}
