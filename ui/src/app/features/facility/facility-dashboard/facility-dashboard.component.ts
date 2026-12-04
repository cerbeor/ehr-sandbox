import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Actions, ofType} from '@ngrx/effects';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {Facility} from '../../../core/models';
import {FacilityFormComponent} from '../facility-form/facility-form.component';
import {FacilityActions} from '../../../core/store/facility/facility.actions';
import {
  selectAllFacilities,
  selectCurrentFacility,
  selectFacilitiesLoading,
} from '../../../core/store/facility/facility.selectors';
import {FeedbackActions} from '../../../core/store/feedback/feedback.actions';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectFeedbackLoading, selectFeedbacks,} from '../../../core/store/feedback/feedback.selectors';
import {selectAllPatients, selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId, selectRouteTenantId,} from '../../../core/store/router.selectors';
import {DialogModule} from 'primeng/dialog';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {FeedbackTableComponent} from '../../../shared/components/feedback-table/feedback-table.component';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {
  FacilityFhirSendDialogComponent,
  FacilityFhirSendMode,
  FacilityFhirSendTarget,
  facilityFhirSendTitle,
} from '../../../shared/fhir-send/facility-fhir-send-dialog.component';
import {recordSearchText} from '../../../shared/util/search-text';

interface ChildRow extends DataRow {
  /** The whole record's values, for the search box (recordSearchText). */
  searchText: string;
  facility: Facility;
  name: string;
  type: string;
  issues: number;
}

/**
 * Everything about one facility: actions, its place in the facility tree,
 * its children, and the issues reported against it.
 */
@Component({
  selector: 'app-facility-dashboard',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DashboardPanelComponent,
    DataTableComponent,
    FeedbackTableComponent,
    FacilityFormComponent,
    FacilityFhirSendDialogComponent,
    ScopeIntroComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-facility">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-building-columns"></i></span>
          <h1>{{ facility()?.nameDisplay ?? 'Facility' }}</h1>
          @if (facility()?.type; as type) {
            <p-tag [value]="type" severity="secondary" [rounded]="true" />
          }
        </div>
        <div class="header-actions">
          <p-button
            label="Patients"
            icon="pi pi-users"
            severity="secondary"
            [outlined]="true"
            (onClick)="openPatients()"
          />
          <p-button
            label="All facilities"
            icon="pi pi-arrow-left"
            severity="secondary"
            [text]="true"
            (onClick)="openFacilities()"
          />
        </div>
      </header>

      <app-scope-intro
        level="facility"
        storageKey="facility-details"
        title="This facility"
        icon="pi pi-building-columns"
        question="About this facility"
        [facts]="facts()"
      >
        Patients and immunizations recorded here are what this facility sends to an IIS. Its child
        facilities sit under it in the tenant's facility tree, and its issues are the feedback that
        IIS answers reported against it.
      </app-scope-intro>

      <div class="grid">
        <app-dashboard-panel class="panel panel--tools" title="Actions" icon="pi pi-wrench">
          <div class="tools">
            <p-button
              label="Edit facility"
              icon="pi pi-pencil"
              size="small"
              [outlined]="true"
              severity="secondary"
              (onClick)="formOpen.set(true)"
            />
            <p-button
              label="Populate"
              icon="pi pi-sparkles"
              size="small"
              [outlined]="true"
              severity="secondary"
              [pTooltip]="populateHint()"
              tooltipPosition="top"
              [loading]="populating()"
              [disabled]="!canPopulate()"
              (onClick)="populate()"
            />
            <p-button
              label="FHIR"
              icon="pi pi-send"
              size="small"
              [outlined]="true"
              severity="secondary"
              pTooltip="Send this facility to an IIS as a FHIR Organization"
              tooltipPosition="top"
              (onClick)="openFhir('organization')"
            />
            <p-button
              label="FHIR bundle"
              icon="pi pi-send"
              size="small"
              [outlined]="true"
              severity="secondary"
              pTooltip="Send all its patients and immunizations to an IIS in a transaction Bundle"
              tooltipPosition="top"
              (onClick)="openFhir('bundle')"
            />
          </div>
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--parent"
          title="Parent facility"
          icon="pi pi-sitemap"
        >
          @if (parent(); as parentFacility) {
            <div class="parent">
              <span class="parent-name">{{ parentFacility.nameDisplay }}</span>
              <p-button
                icon="pi pi-external-link"
                [text]="true"
                size="small"
                severity="secondary"
                pTooltip="Open this facility"
                tooltipPosition="top"
                ariaLabel="Open parent facility"
                (onClick)="open(parentFacility)"
              />
            </div>
          } @else {
            <p class="placeholder">This is a top-level facility.</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--children"
          title="Child facilities"
          icon="pi pi-share-alt"
          [count]="children().length"
          [loading]="facilitiesLoading()"
        >
          <sui-data-table
            [rows]="children()"
            [columns]="childColumns"
            [loading]="facilitiesLoading()"
            [paginated]="false"
            [searchFields]="['searchText']"
            searchPlaceholder="Search child facilities"
            emptyMessage="No child facilities."
            (rowSelect)="open($event.facility)"
          >
            <ng-template #cell let-row let-column="column">
              @switch (column.field) {
                @case ('issues') {
                  @if (row.issues) {
                    <p-tag [value]="row.issues" severity="warn" [rounded]="true" />
                  } @else {
                    <span class="muted">—</span>
                  }
                }
                @default {
                  {{ row[column.field] || '—' }}
                }
              }
            </ng-template>
          </sui-data-table>
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--issues"
          title="Issues for this facility"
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
      </div>

      <p-dialog
        header="Edit facility"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-facility-form [facility]="facility()" (saved)="onSaved()" (cancelled)="formOpen.set(false)" />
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
          <app-facility-fhir-send-dialog [target]="target" (sent)="onFhirSent()" />
        }
      </p-dialog>
    </div>
  `,
  styleUrl: './facility-dashboard.component.scss',
})
export class FacilityDashboardComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly facility = this.store.selectSignal(selectCurrentFacility);
  private readonly facilities = this.store.selectSignal(selectAllFacilities);
  readonly facilitiesLoading = this.store.selectSignal(selectFacilitiesLoading);
  readonly feedbacks = this.store.selectSignal(selectFeedbacks);
  readonly feedbackLoading = this.store.selectSignal(selectFeedbackLoading);

  readonly formOpen = signal(false);
  /** While a Populate request runs. */
  readonly populating = signal(false);
  /** This facility's patients, loaded here only to know whether it has any. */
  private readonly patients = this.store.selectSignal(selectAllPatients);
  private readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  /**
   * Populate is for an empty facility, as on the dashboard and in the old UI.
   * Off until the patients have loaded: the store may still hold another facility's.
   */
  readonly canPopulate = computed(() => !this.patientsLoading() && this.patients().length === 0);
  readonly populateHint = computed(() =>
    this.patientsLoading()
      ? 'Checking for patients…'
      : this.patients().length
        ? 'Only for a facility without patients'
        : 'Fill this facility with random patients',
  );
  readonly fhirTarget = signal<FacilityFhirSendTarget | null>(null);
  readonly fhirTitle = computed(() => facilityFhirSendTitle(this.fhirTarget()));

  readonly childColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'type', header: 'Type'},
    {field: 'issues', header: 'Issues', width: '7rem'},
  ];

  /** The parent may arrive as an id or an expanded facility. */
  readonly parent = computed<Facility | undefined>(() => {
    const parent = this.facility()?.parentFacility;
    if (!parent) {
      return undefined;
    }
    const id = typeof parent === 'number' ? parent : parent.id;
    return this.facilities().find((candidate) => candidate.id === id);
  });

  readonly children = computed<ChildRow[]>(() => {
    const currentId = this.facilityId();
    return this.facilities()
      .filter((candidate) => {
        const parent = candidate.parentFacility;
        const parentId = typeof parent === 'number' ? parent : parent?.id;
        return parentId === currentId;
      })
      .map((candidate) => ({
        facility: candidate,
        id: candidate.id ?? -1,
        searchText: recordSearchText(candidate),
        name: candidate.nameDisplay ?? '',
        type: candidate.type ?? '',
        issues: candidate.feedbacksCount ?? 0,
      }));
  });

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Child facilities', value: this.children().length},
    {label: 'Patients', value: this.patientsLoading() ? '…' : this.patients().length},
    {label: 'Issues', value: this.feedbacks().length},
  ]);

  constructor() {
    // The populate effect does the work; this page reports how it went.
    inject(Actions)
      .pipe(
        ofType(PatientActions.populateFacilitySuccess, PatientActions.populateFacilityFailure),
        takeUntilDestroyed(),
      )
      .subscribe((action) => {
        if (!this.populating()) return;
        this.populating.set(false);
        this.messageService.add(
          action.type === PatientActions.populateFacilitySuccess.type
            ? {
                severity: 'success',
                summary: 'Random patients added',
                detail: `${this.facility()?.nameDisplay ?? 'The facility'} has new patients: open Patients to see them.`,
                life: 3500,
              }
            : {
                severity: 'error',
                summary: 'Populate failed',
                detail: 'error' in action ? action.error : undefined,
                life: 5000,
              },
        );
      });

    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) {
        this.store.dispatch(FacilityActions.loadFacilities({tenantId}));
        this.store.dispatch(FeedbackActions.loadFacilityFeedback({tenantId, facilityId}));
        this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
      }
    });
  }

  open(facility: Facility): void {
    this.router.navigate(['/t', this.tenantId(), 'f', facility.id, 'facility']);
  }

  openPatients(): void {
    this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'dashboard']);
  }

  openFacilities(): void {
    this.router.navigate(['/t', this.tenantId(), 'facilities']);
  }

  /** Seeds the facility with random patients. */
  populate(): void {
    if (this.populating() || !this.canPopulate()) return;
    this.populating.set(true);
    this.store.dispatch(
      PatientActions.populateFacility({
        tenantId: this.tenantId(),
        facilityId: this.facilityId(),
      }),
    );
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.store.dispatch(FacilityActions.refresh());
  }

  openFhir(mode: FacilityFhirSendMode): void {
    this.fhirTarget.set({tenantId: this.tenantId(), facilityId: this.facilityId(), mode});
  }

  /** A registry's answer can report issues against this facility. */
  onFhirSent(): void {
    this.store.dispatch(
      FeedbackActions.loadFacilityFeedback({tenantId: this.tenantId(), facilityId: this.facilityId()}),
    );
  }
}
