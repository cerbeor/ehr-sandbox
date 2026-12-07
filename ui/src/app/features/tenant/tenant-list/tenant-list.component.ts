import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {Tenant} from '../../../core/models';
import {FacilityService, LastFacilityService, TenantService} from '../../../core/services';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {selectRouteTenantId} from '../../../core/store/router.selectors';
import {TenantActions} from '../../../core/store/tenant/tenant.actions';
import {flavorsInName} from '../../../core/store/tenant/tenant-flavors';
import {selectAllTenants, selectFlavors, selectTenantsLoading,} from '../../../core/store/tenant/tenant.selectors';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {TenantFormComponent} from '../tenant-form/tenant-form.component';
import {recordSearchText} from '../../../shared/util/search-text';
import {tenantLabel} from '../../../core/store/tenant/tenant-label';

interface TenantRow extends DataRow {
  /** The whole record's values and its flavors, for the search box (recordSearchText). */
  searchText: string;
  tenant: Tenant;
  id: number;
  name: string;
  alias: string;
  flavors: string[];
}

/**
 * Tenant selection page. Picking a tenant navigates to /t/:tenantId, which is
 * what makes the choice persist — context lives in the url, not in a service.
 */
@Component({
  selector: 'app-tenant-list',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    ScopeIntroComponent,
    TenantFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-tenant">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-building"></i></span>
          <h1>Tenants</h1>
        </div>
        <div class="header-actions">
          <p-button
            label="Sample data"
            icon="pi pi-sparkles"
            severity="secondary"
            [outlined]="true"
            (onClick)="createSampleData()"
            [loading]="sampleLoading()"
            pTooltip="Create a random tenant with a populated facility"
            tooltipPosition="left"
          />
          <p-button label="New tenant" icon="pi pi-plus" (onClick)="create()" />
        </div>
      </header>

      <app-scope-intro
        level="tenant"
        storageKey="tenants"
        title="What a tenant is"
        icon="pi pi-building"
        question="What is a tenant?"
        [facts]="facts()"
      >
        A tenant is an isolated testing environment: it stands in for one IIS and keeps its own
        facilities, clinicians, patients and immunizations apart from other tenants. Words in its
        name can switch on flavors that change how records are generated. Pick a tenant to work
        inside it.
      </app-scope-intro>

      <sui-data-table
        [rows]="rows()"
        [columns]="columns"
        [loading]="loading()"
        [activeId]="activeTenantId()"
        [searchFields]="['searchText']"
        searchPlaceholder="Search tenants"
        emptyMessage="No tenants yet. Create one to get started."
        loadingMessage="Loading tenants…"
        (rowSelect)="select($event.tenant)"
      >
        <ng-template #cell let-row let-column="column">
          @switch (column.field) {
            @case ('name') {
              {{ row.name }}
              @if (row.id === activeTenantId()) {
                <p-tag value="active" severity="success" [rounded]="true" />
              }
            }
            @case ('flavors') {
              @if (row.flavors.length) {
                <div class="flavors">
                  @for (flavor of row.flavors; track flavor) {
                    <p-tag [value]="flavor" severity="warn" [rounded]="true" />
                  }
                </div>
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

      <p-dialog header="New tenant" [visible]="formOpen()" (visibleChange)="formOpen.set($event)" [modal]="true" [draggable]="false" styleClass="form-dialog">
        @if (formOpen()) {
          <app-tenant-form (saved)="onSaved($event)" (cancelled)="formOpen.set(false)" />
        }
      </p-dialog>
    </div>
  `,
  styleUrl: './tenant-list.component.scss',
})
export class TenantListComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly lastFacility = inject(LastFacilityService);
  private readonly messageService = inject(MessageService);
  private readonly tenantService = inject(TenantService);
  private readonly facilityService = inject(FacilityService);

  readonly tenants = this.store.selectSignal(selectAllTenants);
  readonly loading = this.store.selectSignal(selectTenantsLoading);
  readonly activeTenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly flavors = this.store.selectSignal(selectFlavors);

  readonly columns: DataColumn[] = [
    {field: 'id', header: 'ID', mono: true, width: '5rem'},
    {field: 'name', header: 'Name'},
    {field: 'alias', header: 'Alias'},
    {field: 'flavors', header: 'Flavors', noSort: true},
  ];

  readonly rows = computed<TenantRow[]>(() => {
    const flavors = this.flavors();
    return this.tenants().map((tenant) => {
      const name = tenant.nameDisplay ?? '';
      // Flavors are encoded in the tenant name, read as the backend reads them.
      const tenantFlavors = flavorsInName(
        name,
        flavors.filter((flavor) => !flavor.hidden).map((flavor) => flavor.key),
      );
      return {
        tenant,
        id: tenant.id,
        searchText: recordSearchText(tenant, ...tenantFlavors),
        name,
        alias: tenant.alias ?? '',
        flavors: tenantFlavors,
      };
    });
  });

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Tenants', value: this.rows().length},
    {label: 'With flavors', value: this.rows().filter((row) => row.flavors.length).length},
  ]);

  constructor() {
    this.store.dispatch(TenantActions.loadTenants());
    this.store.dispatch(TenantActions.loadFlavors());
  }

  /** Opens the tenant's last used facility when there is one, else its facility list. */
  select(tenant: Tenant): void {
    const lastFacilityId = tenant.id ? this.lastFacility.get(tenant.id) : undefined;
    this.router.navigate(
      lastFacilityId ? ['/t', tenant.id, 'f', lastFacilityId, 'dashboard'] : ['/t', tenant.id, 'facilities'],
    );
  }

  readonly formOpen = signal(false);

  create(): void {
    this.formOpen.set(true);
  }

  onSaved(tenant: Tenant): void {
    this.formOpen.set(false);
    this.store.dispatch(TenantActions.refresh());
    if (tenant.id) {
      this.router.navigate(['/t', tenant.id, 'facilities']);
    }
  }

  readonly sampleLoading = signal(false);

  /** Old StepsComponent.random(): create a random tenant with a populated facility. */
  createSampleData(): void {
    this.sampleLoading.set(true);
    this.tenantService.getRandom().subscribe({
      next: (tenant) => {
        this.tenantService.postTenant(tenant).subscribe({
          next: (tenantRes) => {
            const savedTenant = tenantRes.body;
            if (!savedTenant) {
              this.sampleLoading.set(false);
              return;
            }
            this.store.dispatch(TenantActions.refresh());
            const tenantId = savedTenant.id;
            this.facilityService.getRandom(tenantId).subscribe({
              next: (facility) => {
                this.facilityService.postFacility(tenantId, facility, true).subscribe({
                  next: (facilityRes) => {
                    this.sampleLoading.set(false);
                    const savedFacility = facilityRes.body;
                    if (savedFacility?.id) {
                      this.router.navigate(['/t', tenantId, 'f', savedFacility.id, 'dashboard']);
                    } else {
                      this.router.navigate(['/t', tenantId, 'facilities']);
                    }
                    this.messageService.add({
                      severity: 'success',
                      summary: 'Sample data created',
                      detail: `${tenantLabel(savedTenant) || 'Tenant'} is ready.`,
                      life: 3000
                    });
                  },
                  error: (err: { error?: { message?: string }; message?: string }) => {
                    this.sampleLoading.set(false);
                    this.messageService.add({
                      severity: 'error',
                      summary: 'Could not create facility',
                      detail: err?.error?.message ?? err?.message ?? 'Unknown error',
                      life: 4000
                    });
                    this.router.navigate(['/t', tenantId, 'facilities']);
                  },
                });
              },
              error: () => this.sampleLoading.set(false),
            });
          },
          error: (err: { error?: { message?: string }; message?: string }) => {
            this.sampleLoading.set(false);
            this.messageService.add({
              severity: 'error',
              summary: 'Could not create tenant',
              detail: err?.error?.message ?? err?.message ?? 'Unknown error',
              life: 4000
            });
          },
        });
      },
      error: () => this.sampleLoading.set(false),
    });
  }
}
