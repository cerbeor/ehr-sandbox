import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {Select, SelectModule} from 'primeng/select';
import {TooltipModule} from 'primeng/tooltip';
import {EhrGroup, EhrPatient, Facility, Tenant} from '../../../core/models/rest.model';
import {selectAllFacilities} from '../../../core/store/facility/facility.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients, selectCurrentPatient, selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {
  selectRouteFacilityId,
  selectRouteGroupId,
  selectRoutePatientId,
  selectRouteTenantId,
  selectIsTutorialPage,
  selectUrl,
} from '../../../core/store/router.selectors';
import {patientDisplayName} from '../../pipes/patient-name.pipe';
import {LastFacilityService} from '../../../core/services/last-facility.service';
import {TenantActions} from '../../../core/store/tenant/tenant.actions';
import {selectAllTenants} from '../../../core/store/tenant/tenant.selectors';
import {FacilityActions} from '../../../core/store/facility/facility.actions';
import {FacilityFormComponent} from '../../../features/facility/facility-form/facility-form.component';
import {TenantFormComponent} from '../../../features/tenant/tenant-form/tenant-form.component';
import {PatientFormComponent} from '../../../features/patient/patient-form/patient-form.component';
import {GroupFormComponent} from '../../../features/group/group-form/group-form.component';
import {
  facilitySwitchCommands,
  groupSwitchCommands,
  isGroupsPage,
  patientSwitchCommands,
  tenantSwitchCommands,
} from './context-url';
import {GroupActions} from '../../../core/store/group/group.actions';
import {selectGroupsLoading, selectPlainGroups} from '../../../core/store/group/group.selectors';
import {tenantLabel} from '../../../core/store/tenant/tenant-label';

interface ContextOption {
  label: string;
  value: number;
  /** A tenant's full name, which its alias may hide: the filter finds either. */
  name?: string;
  /** Nesting level: child facilities are indented under their parent. */
  depth: number;
}

function idOf(ref: Tenant | Facility | number | undefined): number | undefined {
  return typeof ref === 'number' ? ref : ref?.id;
}

/** Facilities ordered as a tree: each parent followed by its children, depth-first. */
function facilityTree(facilities: Facility[]): ContextOption[] {
  const ids = new Set(facilities.map((f) => f.id));
  const children = new Map<number | undefined, Facility[]>();
  for (const facility of facilities) {
    const parentId = idOf(facility.parentFacility);
    // A child whose parent is not loaded is shown at the top level.
    const key = parentId !== undefined && ids.has(parentId) ? parentId : undefined;
    children.set(key, [...(children.get(key) ?? []), facility]);
  }
  const options: ContextOption[] = [];
  const visit = (parentId: number | undefined, depth: number) => {
    for (const facility of children.get(parentId) ?? []) {
      if (facility.id === undefined) continue;
      options.push({label: facility.nameDisplay || `Facility ${facility.id}`, value: facility.id, depth});
      visit(facility.id, depth + 1);
    }
  };
  visit(undefined, 0);
  return options;
}

/**
 * The top bar's context: a tenant dropdown and a facility dropdown, each
 * ending with a "New …" entry (as the old UI's menus did) and sitting next to
 * a button opening the current one's page; on a patient's page, a third
 * level shows that patient, with a dropdown of the facility's patients (on
 * the groups pages, an amber Groups level does the same for groups). Picking an entry only navigates
 * (see context-url.ts): the url stays the source of truth for the context.
 */
@Component({
  selector: 'app-context-switcher',
  imports: [FormsModule, RouterLink, ButtonModule, DialogModule, SelectModule, TooltipModule, TenantFormComponent, FacilityFormComponent, PatientFormComponent, GroupFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tutorial()) {
      <!-- The tutorial's steps pick the tenant and facility; selectors here would fight them. -->
      <span class="context-tutorial">
        <i class="pi pi-compass" aria-hidden="true"></i>
        Tutorial: its steps choose the tenant and facility
      </span>
    } @else {
    <nav class="context-switcher" aria-label="Current context">
      <div class="context scope-tenant">
        <p-select
          #tenantSelect
          class="context-select"
          [options]="tenantOptions()"
          optionLabel="label"
          optionValue="value"
          [ngModel]="tenantId() > 0 ? tenantId() : null"
          (ngModelChange)="selectTenant($event)"
          placeholder="Select a tenant"
          [filter]="tenantOptions().length > 8"
          filterBy="label,name"
          appendTo="body"
          size="small"
          ariaLabel="Tenant"
        >
          <ng-template #selectedItem let-option>
            @if (option) {
              <span class="context-value"><i class="pi pi-building"></i>{{ option.label }}</span>
            }
          </ng-template>
          <!-- As in the old UI's tenant menu: the list ends with a way to create one. -->
          <ng-template #footer>
            <div class="context-footer">
              <p-button
                label="New tenant"
                icon="pi pi-plus"
                [text]="true"
                size="small"
                [fluid]="true"
                (onClick)="openTenantForm(tenantSelect)"
              />
            </div>
          </ng-template>
        </p-select>
        @if (tenantId() > 0) {
          <a
            pButton
            class="context-open"
            [routerLink]="['/t', tenantId(), 'facilities']"
            [text]="true"
            size="small"
            pTooltip="Open the tenant"
            tooltipPosition="bottom"
            aria-label="Open the tenant"
          ><i class="pi pi-arrow-right" pButtonIcon></i></a>
        }
      </div>

      @if (tenantId() > 0) {
        <i class="pi pi-angle-right context-sep" aria-hidden="true"></i>
        <div class="context scope-facility">
          <p-select
            #facilitySelect
            class="context-select"
            [options]="facilityOptions()"
            optionLabel="label"
            optionValue="value"
            [ngModel]="facilityId() > 0 ? facilityId() : null"
            (ngModelChange)="selectFacility($event)"
            placeholder="Select a facility"
            [filter]="facilityOptions().length > 8"
            filterBy="label"
            appendTo="body"
            size="small"
            ariaLabel="Facility"
            emptyMessage="No facility in this tenant yet"
          >
            <ng-template #item let-option>
              <span class="context-option" [style.padding-left.rem]="option.depth * 1.1">
                @if (option.depth > 0) {
                  <i class="pi pi-angle-right" aria-hidden="true"></i>
                }
                {{ option.label }}
              </span>
            </ng-template>
            <ng-template #selectedItem let-option>
              @if (option) {
                <span class="context-value"><i class="pi pi-sitemap"></i>{{ option.label }}</span>
              }
            </ng-template>
            <ng-template #footer>
              <div class="context-footer">
                <p-button
                  label="New facility"
                  icon="pi pi-plus"
                  [text]="true"
                  size="small"
                  [fluid]="true"
                  (onClick)="openFacilityForm(facilitySelect)"
                />
              </div>
            </ng-template>
          </p-select>
          @if (facilityId() > 0) {
            <a
              pButton
              class="context-open"
              [routerLink]="['/t', tenantId(), 'f', facilityId(), 'dashboard']"
              [text]="true"
              size="small"
              pTooltip="Open the facility"
              tooltipPosition="bottom"
              aria-label="Open the facility"
            ><i class="pi pi-arrow-right" pButtonIcon></i></a>
          }
        </div>

        @if (facilityId() > 0 && patientId() > 0) {
          <i class="pi pi-angle-right context-sep" aria-hidden="true"></i>
          <div class="context scope-patient">
            <!-- The facility's patients load when the list is first opened. -->
            <p-select
              #patientSelect
              class="context-select"
              [options]="patientOptions()"
              optionLabel="label"
              optionValue="value"
              [ngModel]="patientId()"
              (ngModelChange)="selectPatient($event)"
              (onShow)="loadPatientList()"
              [loading]="patientsLoading()"
              [filter]="patientOptions().length > 8"
              filterBy="label"
              appendTo="body"
              size="small"
              ariaLabel="Patient"
              emptyMessage="No patient in this facility"
            >
              <ng-template #selectedItem let-option>
                @if (option) {
                  <span class="context-value"><i class="pi pi-user"></i>{{ option.label }}</span>
                }
              </ng-template>
              <ng-template #footer>
                <div class="context-footer">
                  <p-button
                    label="New patient"
                    icon="pi pi-plus"
                    [text]="true"
                    size="small"
                    [fluid]="true"
                    (onClick)="openPatientForm(patientSelect)"
                  />
                </div>
              </ng-template>
            </p-select>
            <a
              pButton
              class="context-open"
              [routerLink]="['/t', tenantId(), 'f', facilityId(), 'patients', patientId()]"
              [text]="true"
              size="small"
              pTooltip="Open the patient"
              tooltipPosition="bottom"
              aria-label="Open the patient"
            ><i class="pi pi-arrow-right" pButtonIcon></i></a>
          </div>
        }

        @if (facilityId() > 0 && onGroupsPage()) {
          <i class="pi pi-angle-right context-sep" aria-hidden="true"></i>
          <div class="context scope-group">
            <!-- The facility's groups load when the list is first opened. -->
            <p-select
              #groupSelect
              class="context-select"
              [options]="groupOptions()"
              optionLabel="label"
              optionValue="value"
              [ngModel]="groupId() > 0 ? groupId() : null"
              (ngModelChange)="selectGroup($event)"
              (onShow)="loadGroupList()"
              [loading]="groupsLoading()"
              [filter]="groupOptions().length > 8"
              filterBy="label"
              appendTo="body"
              size="small"
              ariaLabel="Group"
              placeholder="Pick a group"
              emptyMessage="No group in this facility"
            >
              <ng-template #selectedItem let-option>
                @if (option) {
                  <span class="context-value"><i class="pi pi-users"></i>{{ option.label }}</span>
                }
              </ng-template>
              <ng-template #footer>
                <div class="context-footer">
                  <p-button
                    label="New group"
                    icon="pi pi-plus"
                    [text]="true"
                    size="small"
                    [fluid]="true"
                    (onClick)="openGroupForm(groupSelect)"
                  />
                </div>
              </ng-template>
            </p-select>
            @if (groupId() > 0) {
              <a
                pButton
                class="context-open"
                [routerLink]="['/t', tenantId(), 'f', facilityId(), 'groups', groupId(), 'details']"
                [text]="true"
                size="small"
                pTooltip="Open the group"
                tooltipPosition="bottom"
                aria-label="Open the group"
              ><i class="pi pi-arrow-right" pButtonIcon></i></a>
            }
          </div>
        }
      }
    </nav>
    }

    <p-dialog
      header="New tenant"
      [visible]="tenantFormOpen()"
      (visibleChange)="tenantFormOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      <!-- @defer keeps the forms out of the initial bundle: they load when a dialog opens. -->
      @if (tenantFormOpen()) {
        @defer (on immediate) {
          <app-tenant-form (saved)="onTenantSaved($event)" (cancelled)="tenantFormOpen.set(false)" />
        } @loading {
          <i class="pi pi-spin pi-spinner" aria-label="Loading"></i>
        }
      }
    </p-dialog>

    <p-dialog
      header="New facility"
      [visible]="facilityFormOpen()"
      (visibleChange)="facilityFormOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (facilityFormOpen()) {
        @defer (on immediate) {
          <app-facility-form
            [tenantId]="tenantId()"
            (saved)="onFacilitySaved($event)"
            (cancelled)="facilityFormOpen.set(false)"
          />
        } @loading {
          <i class="pi pi-spin pi-spinner" aria-label="Loading"></i>
        }
      }
    </p-dialog>

    <p-dialog
      header="New patient"
      [visible]="patientFormOpen()"
      (visibleChange)="patientFormOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (patientFormOpen()) {
        @defer (on immediate) {
          <app-patient-form
            [tenantId]="tenantId()"
            [facilityId]="facilityId()"
            (saved)="onPatientSaved($event)"
            (cancelled)="patientFormOpen.set(false)"
          />
        } @loading {
          <i class="pi pi-spin pi-spinner" aria-label="Loading"></i>
        }
      }
    </p-dialog>

    <p-dialog
      header="New group"
      [visible]="groupFormOpen()"
      (visibleChange)="groupFormOpen.set($event)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      styleClass="form-dialog"
    >
      @if (groupFormOpen()) {
        @defer (on immediate) {
          <app-group-form (saved)="onGroupSaved($event)" (cancelled)="groupFormOpen.set(false)" />
        } @loading {
          <i class="pi pi-spin pi-spinner" aria-label="Loading"></i>
        }
      }
    </p-dialog>
  `,
  styles: `
    /* Shrinks with the top bar: three levels (tenant, facility, patient or group) do not fit at full width. */
    :host {
      display: block;
      min-width: 0;
    }

    .context-switcher {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
    }

    .context {
      display: flex;
      align-items: center;
      gap: 0.1rem;
      min-width: 0;
    }

    .context-select {
      width: 15rem;
      max-width: 22vw;
      min-width: 7rem;
      border-color: var(--scope-border);
    }

    .context-value {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 600;
      color: var(--scope-ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      i {
        color: var(--scope-color);
      }
    }

    .context-option {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;

      i {
        font-size: 0.7rem;
        opacity: 0.6;
      }
    }

    .context-open {
      color: var(--scope-color);
    }

    .context-footer {
      padding: 0.25rem;
      border-top: 1px solid var(--app-border);
    }

    .context-tutorial {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.85rem;
      color: var(--app-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .context-sep {
      font-size: 0.75rem;
      color: var(--app-text-muted);
    }
  `,
})
export class ContextSwitcherComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly lastFacility = inject(LastFacilityService);

  protected readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  protected readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  private readonly url = this.store.selectSignal(selectUrl);
  /** On a tutorial page the selectors give way to a note. */
  protected readonly tutorial = this.store.selectSignal(selectIsTutorialPage);
  private readonly tenants = this.store.selectSignal(selectAllTenants);
  private readonly facilities = this.store.selectSignal(selectAllFacilities);
  protected readonly patientId = this.store.selectSignal(selectRoutePatientId);
  private readonly currentPatient = this.store.selectSignal(selectCurrentPatient);
  private readonly patients = this.store.selectSignal(selectAllPatients);
  protected readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  /**
   * The facility (tenant/facility ids) whose patient list was last requested.
   * Reset on every facility change, since leaving a facility clears the patients.
   */
  private patientListFor = '';

  protected readonly groupId = this.store.selectSignal(selectRouteGroupId);
  private readonly groups = this.store.selectSignal(selectPlainGroups);
  protected readonly groupsLoading = this.store.selectSignal(selectGroupsLoading);
  /** The Groups level shows on a facility's groups pages, picked group or not. */
  protected readonly onGroupsPage = computed(() => isGroupsPage(this.url() ?? '/'));
  /** As patientListFor, for the group list. */
  private groupListFor = '';

  protected readonly tenantOptions = computed<ContextOption[]>(() =>
    this.tenants().map((t) => ({label: tenantLabel(t), name: t.nameDisplay ?? '', value: t.id, depth: 0})),
  );

  /** The current tenant's facilities (the store can briefly hold another tenant's). */
  protected readonly facilityOptions = computed<ContextOption[]>(() => {
    const tenantId = this.tenantId();
    return facilityTree(
      this.facilities().filter((f) => {
        const owner = idOf(f.tenant);
        return owner === undefined || owner === tenantId;
      }),
    );
  });

  /** The facility's patients; the current one is always offered, even before the list loads. */
  protected readonly patientOptions = computed<ContextOption[]>(() => {
    const options = this.patients()
      .filter((p) => p.id !== undefined)
      .map((p) => ({label: patientDisplayName(p) || `Patient ${p.id}`, value: p.id!, depth: 0}));
    const patientId = this.patientId();
    if (patientId > 0 && !options.some((o) => o.value === patientId)) {
      options.unshift({label: patientDisplayName(this.currentPatient()) || `Patient ${patientId}`, value: patientId, depth: 0});
    }
    return options;
  });

  /** The facility's groups; the current one is always offered, even before the list loads. */
  protected readonly groupOptions = computed<ContextOption[]>(() => {
    const options = this.groups()
      .filter((g) => g.id !== undefined)
      .map((g) => ({label: g.name || `Group ${g.id}`, value: g.id!, depth: 0}));
    const groupId = this.groupId();
    if (groupId > 0 && !options.some((o) => o.value === groupId)) {
      options.unshift({label: `Group ${groupId}`, value: groupId, depth: 0});
    }
    return options;
  });

  protected readonly tenantFormOpen = signal(false);
  protected readonly facilityFormOpen = signal(false);
  protected readonly patientFormOpen = signal(false);
  protected readonly groupFormOpen = signal(false);

  constructor() {
    // The tenant guard only loads the current tenant; the dropdown lists them all.
    this.store.dispatch(TenantActions.loadTenants());
    effect(() => {
      this.facilityId();
      this.patientListFor = '';
      this.groupListFor = '';
    });
  }

  protected selectTenant(tenantId: number | null): void {
    if (tenantId == null || tenantId === this.tenantId()) return;
    void this.router.navigate(tenantSwitchCommands(this.url() ?? '/', tenantId, this.lastFacility.get(tenantId)));
  }

  protected openTenantForm(select: Select): void {
    select.hide();
    // The form lists the processing flavors beside the name.
    this.store.dispatch(TenantActions.loadFlavors());
    this.tenantFormOpen.set(true);
  }

  /** Like the tenants page: the new tenant becomes the context, on its (empty) facility list. */
  protected onTenantSaved(tenant: Tenant): void {
    this.tenantFormOpen.set(false);
    this.store.dispatch(TenantActions.refresh());
    if (tenant.id) {
      void this.router.navigate(['/t', tenant.id, 'facilities']);
    }
  }

  protected openFacilityForm(select: Select): void {
    select.hide();
    this.facilityFormOpen.set(true);
  }

  /** The new facility becomes the context, keeping the current facility page when there is one. */
  protected onFacilitySaved(facility: Facility): void {
    this.facilityFormOpen.set(false);
    this.store.dispatch(FacilityActions.refresh());
    if (facility.id) {
      void this.router.navigate(facilitySwitchCommands(this.url() ?? '/', this.tenantId(), facility.id));
    }
  }

  protected openPatientForm(select: Select): void {
    select.hide();
    this.patientFormOpen.set(true);
  }

  /** The new patient becomes the context, on their page. */
  protected onPatientSaved(saved: EhrPatient | number): void {
    this.patientFormOpen.set(false);
    this.store.dispatch(PatientActions.refresh());
    const id = typeof saved === 'number' ? saved : saved?.id;
    if (id && id > 0) {
      void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', id]);
    }
  }

  protected openGroupForm(select: Select): void {
    select.hide();
    this.groupFormOpen.set(true);
  }

  /** The new group becomes the picked one on the groups page. */
  protected onGroupSaved(saved: EhrGroup | number): void {
    this.groupFormOpen.set(false);
    this.store.dispatch(GroupActions.refresh());
    const id = typeof saved === 'number' ? saved : saved?.id;
    if (id && id > 0) {
      void this.router.navigate(groupSwitchCommands(this.tenantId(), this.facilityId(), id));
    }
  }

  protected loadPatientList(): void {
    const key = `${this.tenantId()}/${this.facilityId()}`;
    if (key === this.patientListFor) return;
    this.patientListFor = key;
    this.store.dispatch(PatientActions.loadPatients({tenantId: this.tenantId(), facilityId: this.facilityId()}));
  }

  protected selectPatient(patientId: number | null): void {
    if (patientId == null || patientId === this.patientId()) return;
    void this.router.navigate(patientSwitchCommands(this.url() ?? '/', this.tenantId(), this.facilityId(), patientId));
  }

  protected loadGroupList(): void {
    const key = `${this.tenantId()}/${this.facilityId()}`;
    if (key === this.groupListFor) return;
    this.groupListFor = key;
    this.store.dispatch(GroupActions.loadGroups({tenantId: this.tenantId(), facilityId: this.facilityId()}));
  }

  protected selectGroup(groupId: number | null): void {
    if (groupId == null || groupId === this.groupId()) return;
    void this.router.navigate(groupSwitchCommands(this.tenantId(), this.facilityId(), groupId, this.url() ?? ''));
  }

  protected selectFacility(facilityId: number | null): void {
    if (facilityId == null || facilityId === this.facilityId()) return;
    void this.router.navigate(facilitySwitchCommands(this.url() ?? '/', this.tenantId(), facilityId));
  }
}
