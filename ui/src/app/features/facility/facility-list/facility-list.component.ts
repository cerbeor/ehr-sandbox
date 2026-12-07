import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {Facility} from '../../../core/models';
import {DialogModule} from 'primeng/dialog';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {FacilityFormComponent} from '../facility-form/facility-form.component';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {FacilityActions} from '../../../core/store/facility/facility.actions';
import {selectAllFacilities, selectFacilitiesLoading,} from '../../../core/store/facility/facility.selectors';
import {selectRouteFacilityId, selectRouteTenantId,} from '../../../core/store/router.selectors';
import {selectCurrentTenant} from '../../../core/store/tenant/tenant.selectors';
import {tenantLabel} from '../../../core/store/tenant/tenant-label';
import {recordSearchText} from '../../../shared/util/search-text';

interface FacilityRow extends DataRow {
  /** The whole record's values, for the search box (recordSearchText). */
  searchText: string;
  facility: Facility;
  id: number;
  name: string;
  type: string;
  children: number;
  issues: number;
}

/**
 * Facility selection page for the tenant in the url. Picking a facility
 * navigates to /t/:tenantId/f/:facilityId/dashboard.
 */
@Component({
  selector: 'app-facility-list',
  standalone: true,
  imports: [
    RouterLink,
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    FacilityFormComponent,
    ScopeIntroComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-facility">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-sitemap"></i></span>
          <h1>Facilities</h1>
          @if (tenant(); as current) {
            <a
              class="scope-chip scope-tenant"
              routerLink="/tenants"
              pTooltip="Tenant these facilities belong to: switch tenant"
              tooltipPosition="bottom"
            >
              <i class="pi pi-building"></i>{{ tenantLabel(current) }}
            </a>
          }
        </div>
        <p-button label="New facility" icon="pi pi-plus" (onClick)="create()" />
      </header>

      <app-scope-intro
        level="facility"
        storageKey="facilities"
        title="What a facility is"
        icon="pi pi-sitemap"
        question="What is a facility?"
        [facts]="facts()"
      >
        Facilities are the information sources that report to this tenant's IIS, such as clinics or
        hospitals. Patients, immunizations and groups are recorded in a facility, and a facility can
        have child facilities. Pick one to open its patients dashboard.
      </app-scope-intro>

      <sui-data-table
        [rows]="rows()"
        [columns]="columns"
        [loading]="loading()"
        [activeId]="activeFacilityId()"
        [searchFields]="['searchText']"
        searchPlaceholder="Search facilities"
        emptyMessage="No facilities in this tenant yet. Create one to get started."
        loadingMessage="Loading facilities…"
        (rowSelect)="select($event.facility)"
      >
        <ng-template #cell let-row let-column="column">
          @switch (column.field) {
            @case ('name') {
              {{ row.name }}
              @if (row.id === activeFacilityId()) {
                <p-tag value="active" severity="success" [rounded]="true" />
              }
            }
            @case ('issues') {
              @if (row.issues) {
                <p-tag [value]="row.issues" severity="warn" [rounded]="true" />
              } @else {
                <span class="muted">—</span>
              }
            }
            @default {
              {{ row[column.field] === 0 ? 0 : row[column.field] || '—' }}
            }
          }
        </ng-template>
      </sui-data-table>

      <p-dialog
        header="New facility"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-facility-form (saved)="onSaved()" (cancelled)="formOpen.set(false)" />
        }
      </p-dialog>
    </div>
  `,
  styleUrl: './facility-list.component.scss',
})
export class FacilityListComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly tenant = this.store.selectSignal(selectCurrentTenant);
  protected readonly tenantLabel = tenantLabel;
  readonly facilities = this.store.selectSignal(selectAllFacilities);
  readonly loading = this.store.selectSignal(selectFacilitiesLoading);
  readonly activeFacilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly columns: DataColumn[] = [
    {field: 'id', header: 'ID', mono: true, width: '5rem'},
    {field: 'name', header: 'Name'},
    {field: 'type', header: 'Type'},
    {field: 'children', header: 'Sub-facilities'},
    {field: 'issues', header: 'Issues'},
  ];

  readonly rows = computed<FacilityRow[]>(() =>
    this.facilities().map((facility) => ({
      facility,
      id: facility.id ?? -1,
      searchText: recordSearchText(facility),
      name: facility.nameDisplay ?? '',
      type: facility.type ?? '',
      children: facility.childrenCount ?? 0,
      issues: facility.feedbacksCount ?? 0,
    })),
  );

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Facilities', value: this.rows().length},
    {label: 'Top level', value: this.facilities().filter((facility) => !facility.parentFacility).length},
    {label: 'Issues', value: this.rows().reduce((sum, row) => sum + row.issues, 0)},
  ]);

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      if (tenantId > 0) {
        this.store.dispatch(FacilityActions.loadFacilities({tenantId}));
      }
    });
  }

  select(facility: Facility): void {
    this.router.navigate(['/t', this.tenantId(), 'f', facility.id, 'dashboard']);
  }

  readonly formOpen = signal(false);

  create(): void {
    this.formOpen.set(true);
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.store.dispatch(FacilityActions.refresh());
  }
}
