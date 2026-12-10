import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, WizardSelectStepComponent} from '@cerbeor/sandbox-ui/ui';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {StepperModule} from 'primeng/stepper';
import {EhrGroup, EhrPatient, Facility, ImmunizationRegistry, Tenant} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {FacilityActions} from '../../core/store/facility/facility.actions';
import {selectAllFacilities} from '../../core/store/facility/facility.selectors';
import {GroupActions} from '../../core/store/group/group.actions';
import {selectGroupEntities, selectPlainGroups} from '../../core/store/group/group.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../core/store/patient/patient.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistry, selectRegistriesLoading} from '../../core/store/registry/registry.selectors';
import {TenantActions} from '../../core/store/tenant/tenant.actions';
import {tenantLabel} from '../../core/store/tenant/tenant-label';
import {selectAllTenants} from '../../core/store/tenant/tenant.selectors';
import {FacilityFhirSendDialogComponent, FacilityFhirSendTarget} from '../../shared/fhir-send/facility-fhir-send-dialog.component';
import {RegistryStepComponent} from '../../shared/wizard/registry-step.component';
import {createWizardContext} from '../../shared/wizard/wizard-context';
import {FacilityFormComponent} from '../facility/facility-form/facility-form.component';
import {BulkImporterComponent} from '../group/bulk-import/bulk-importer.component';
import {GroupFormComponent} from '../group/group-form/group-form.component';
import {GroupPickerComponent} from '../group/group-picker/group-picker.component';
import {GroupMembersComponent, MemberRow, memberRows, registryName} from '../group/group-view';
import {PatientFormComponent} from '../patient/patient-form/patient-form.component';
import {TenantFormComponent} from '../tenant/tenant-form/tenant-form.component';

type TenantRow = DataRow & {tenant: Tenant; name: string};
type FacilityRow = DataRow & {facility: Facility; name: string};
type PatientRow = DataRow & {name: string; mrn: string};
type GroupRow = DataRow & {name: string; iis: string; members: number};

/**
 * Guided group wizard, after the old UI's /group-steps: tenant → facility →
 * IIS → patients → send them to the IIS (the facility's transaction Bundle)
 * → group → its members → bulk import from the IIS. Built on the shared
 * `wizard/` primitives, as /vxu-steps; the group form, picker, members table
 * and bulk importer are the groups pages' own, given the wizard's ids.
 */
@Component({
  selector: 'app-group-steps',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    StepperModule,
    WizardSelectStepComponent,
    RegistryStepComponent,
    TenantFormComponent,
    FacilityFormComponent,
    PatientFormComponent,
    FacilityFhirSendDialogComponent,
    GroupFormComponent,
    GroupPickerComponent,
    GroupMembersComponent,
    BulkImporterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page wizard-page">
      <header class="page-header">
        <h1>Group Step by Step</h1>
        <span class="subtitle">Send patients to an IIS, gather them in a group linked to it, then bulk import the group's data</span>
      </header>

      <p-stepper [value]="1" [linear]="true">
        <p-step-list>
          <p-step [value]="1">Environment</p-step>
          <p-step [value]="2">Facility</p-step>
          <p-step [value]="3">IIS connection</p-step>
          <p-step [value]="4">Patients</p-step>
          <p-step [value]="5">Send to IIS</p-step>
          <p-step [value]="6">Group</p-step>
          <p-step [value]="7">Members</p-step>
          <p-step [value]="8">Bulk import</p-step>
        </p-step-list>

        <p-step-panels>
          <!-- 1 — Environment -->
          <p-step-panel [value]="1">
            <ng-template #content let-activateCallback="activateCallback">
              <sui-wizard-select-step
                description="Select a tenant / testing environment."
                createLabel="New tenant"
                [chosenLabel]="chosenTenant() ? chosenTenantLabel() : undefined"
                [rows]="tenantRows()" [columns]="tenantCols"
                (createClick)="tenantFormOpen.set(true)"
                (rowSelect)="onTenantSelect($event); activateCallback(2)"
              />
            </ng-template>
          </p-step-panel>

          <!-- 2 — Facility -->
          <p-step-panel [value]="2">
            <ng-template #content let-activateCallback="activateCallback">
              <sui-wizard-select-step
                description="Select a facility."
                [createLabel]="chosenTenant() ? 'New facility' : undefined"
                [chosenLabel]="chosenFacility() ? (chosenFacility()!.nameDisplay ?? 'Facility ' + chosenFacility()!.id) : undefined"
                hint="Pick an environment first."
                [blocked]="!chosenTenant()"
                [rows]="facilityRows()" [columns]="facilityCols"
                (createClick)="facilityFormOpen.set(true)"
                (rowSelect)="onFacilitySelect($event); activateCallback(3)"
              />
            </ng-template>
          </p-step-panel>

          <!-- 3 — IIS connection -->
          <p-step-panel [value]="3">
            <ng-template #content let-activateCallback="activateCallback">
              <app-registry-step
                description="Configure the remote IIS the patients and the group go to. The default registry is used when this step is skipped."
                [registries]="registries()" [registriesLoading]="registriesLoading()"
                [currentRegistryId]="currentRegistry()?.id"
                (registrySelected)="selectRegistry($event)"
                (skipped)="activateCallback(4)" (continued)="activateCallback(4)"
              />
            </ng-template>
          </p-step-panel>

          <!-- 4 — Patients -->
          <p-step-panel [value]="4">
            <ng-template #content let-activateCallback="activateCallback">
              <sui-wizard-select-step
                description="Create the facility's patients: they are the group's future members."
                [createLabel]="chosenFacility() ? 'New patient' : undefined"
                hint="Pick a facility first."
                [blocked]="!chosenFacility()"
                [rows]="patientRows()" [columns]="patientCols"
                (createClick)="patientFormOpen.set(true)"
                (rowSelect)="activateCallback(5)"
              >
                @if (chosenFacility()) {
                  <p-button label="Continue" icon="pi pi-arrow-right" (onClick)="activateCallback(5)" />
                }
              </sui-wizard-select-step>
            </ng-template>
          </p-step-panel>

          <!-- 5 — Send the patients to the IIS -->
          <p-step-panel [value]="5">
            <ng-template #content let-activateCallback="activateCallback">
              <div class="step-panel">
                @if (sendTarget(); as target) {
                  <p class="hint">
                    The IIS must know the patients before they join a group there: send the facility's patients and
                    immunizations as a FHIR transaction Bundle.
                  </p>
                  <app-facility-fhir-send-dialog [target]="target" />
                } @else {
                  <p class="hint">Pick a facility first.</p>
                }
                <div class="step-actions">
                  <p-button label="Skip step" severity="secondary" [outlined]="true" (onClick)="activateCallback(6)" />
                  <p-button label="Continue" icon="pi pi-arrow-right" (onClick)="activateCallback(6)" />
                </div>
              </div>
            </ng-template>
          </p-step-panel>

          <!-- 6 — Group -->
          <p-step-panel [value]="6">
            <ng-template #content let-activateCallback="activateCallback">
              <sui-wizard-select-step
                description="Select a group, or create one linked to the IIS: its members are then added and removed on the IIS too."
                [createLabel]="chosenFacility() ? 'New group' : undefined"
                [chosenLabel]="chosenGroup()?.name || undefined"
                hint="Pick a facility first."
                [blocked]="!chosenFacility()"
                [rows]="groupRows()" [columns]="groupCols"
                (createClick)="groupFormOpen.set(true)"
                (rowSelect)="chosenGroupId.set($event.id); activateCallback(7)"
              >
                @if (chosenGroup()) {
                  <p-button label="Continue" icon="pi pi-arrow-right" (onClick)="activateCallback(7)" />
                }
              </sui-wizard-select-step>
            </ng-template>
          </p-step-panel>

          <!-- 7 — Members -->
          <p-step-panel [value]="7">
            <ng-template #content let-activateCallback="activateCallback">
              <div class="step-panel">
                @if (chosenGroup(); as group) {
                  <p class="hint">Add patients to {{ group.name || 'the group' }}, or remove them.</p>
                  <app-group-members [members]="members()" [openable]="false" (add)="pickerOpen.set(true)" (remove)="removeMember($event)" />
                } @else {
                  <p class="hint">Pick a group first.</p>
                }
                <div class="step-actions">
                  <p-button label="Continue" icon="pi pi-arrow-right" [disabled]="!chosenGroup()" (onClick)="activateCallback(8)" />
                </div>
              </div>
            </ng-template>
          </p-step-panel>

          <!-- 8 — Bulk import -->
          <p-step-panel [value]="8">
            <ng-template #content>
              <div class="step-panel">
                @if (chosenGroup(); as group) {
                  <p class="hint">
                    Ask the IIS for the data of {{ group.name || 'the group' }}'s patients ($export on the group), then
                    import it.
                  </p>
                  <app-bulk-importer [groupId]="group.id!" [tenantId]="ctx().tenantId" [facilityId]="ctx().facilityId" />
                } @else {
                  <p class="hint">Pick a group first.</p>
                }
                <div class="step-actions">
                  <p-button label="Done — open the group" severity="secondary" [outlined]="true" (onClick)="done()" />
                </div>
              </div>
            </ng-template>
          </p-step-panel>
        </p-step-panels>
      </p-stepper>

      <p-dialog header="New tenant" [visible]="tenantFormOpen()" (visibleChange)="tenantFormOpen.set($event)" [modal]="true" [draggable]="false" styleClass="form-dialog">
        @if (tenantFormOpen()) { <app-tenant-form (saved)="onTenantCreated($event)" (cancelled)="tenantFormOpen.set(false)" /> }
      </p-dialog>

      <p-dialog header="New facility" [visible]="facilityFormOpen()" (visibleChange)="facilityFormOpen.set($event)" [modal]="true" [draggable]="false" styleClass="form-dialog">
        @if (facilityFormOpen()) { <app-facility-form [tenantId]="chosenTenant()?.id" (saved)="onFacilityCreated($event)" (cancelled)="facilityFormOpen.set(false)" /> }
      </p-dialog>

      <p-dialog header="New patient" [visible]="patientFormOpen()" (visibleChange)="patientFormOpen.set($event)" [modal]="true" [draggable]="false" styleClass="form-dialog">
        @if (patientFormOpen()) {
          <app-patient-form [tenantId]="ctx().tenantId" [facilityId]="ctx().facilityId" (saved)="onPatientCreated()" (cancelled)="patientFormOpen.set(false)" />
        }
      </p-dialog>

      <p-dialog header="New group" [visible]="groupFormOpen()" (visibleChange)="groupFormOpen.set($event)" [modal]="true" [draggable]="false" styleClass="form-dialog">
        @if (groupFormOpen()) {
          <app-group-form
            [tenantId]="ctx().tenantId"
            [facilityId]="ctx().facilityId"
            [defaultRegistryId]="currentRegistry()?.id"
            (saved)="onGroupCreated($event)"
            (cancelled)="groupFormOpen.set(false)"
          />
        }
      </p-dialog>

      <p-dialog
        [header]="'Add patients to ' + (chosenGroup()?.name || 'the group')"
        [visible]="pickerOpen()"
        (visibleChange)="pickerOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (pickerOpen() && chosenGroup()) {
          <app-group-picker
            [groupId]="chosenGroupId()"
            [tenantId]="ctx().tenantId"
            [facilityId]="ctx().facilityId"
            (closed)="pickerOpen.set(false)"
          />
        }
      </p-dialog>
    </div>
  `,
  styleUrls: ['../../shared/wizard/wizard.scss'],
})
export class GroupStepsComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly groupService = inject(GroupService);
  private readonly messageService = inject(MessageService);

  // Wizard-owned context — seeded on construction (loadTenants + loadRegistries).
  private readonly wizard = createWizardContext(this.store);
  readonly chosenTenant = this.wizard.chosenTenant;
  readonly chosenFacility = this.wizard.chosenFacility;
  readonly ctx = this.wizard.ctx;

  readonly tenants = this.store.selectSignal(selectAllTenants);
  readonly facilities = this.store.selectSignal(selectAllFacilities);
  readonly patients = this.store.selectSignal(selectAllPatients);
  readonly groups = this.store.selectSignal(selectPlainGroups);
  private readonly groupEntities = this.store.selectSignal(selectGroupEntities);
  readonly registries = this.store.selectSignal(selectAllRegistries);
  readonly registriesLoading = this.store.selectSignal(selectRegistriesLoading);
  /** The store's current registry: the one picked in the IIS step, else the API default. */
  readonly currentRegistry = this.store.selectSignal(selectCurrentRegistry);

  /** The group picked or created in step 6; -1 when none. */
  readonly chosenGroupId = signal(-1);
  /** Read from the store, so members added or removed show at once. */
  readonly chosenGroup = computed<EhrGroup | undefined>(() => this.groupEntities()[this.chosenGroupId()]);
  readonly members = computed<MemberRow[]>(() => memberRows(this.chosenGroup()));

  readonly sendTarget = computed<FacilityFhirSendTarget | null>(() => {
    const {tenantId, facilityId} = this.ctx();
    return tenantId > 0 && facilityId > 0 ? {tenantId, facilityId, mode: 'bundle'} : null;
  });

  readonly tenantCols: DataColumn[] = [{field: 'name', header: 'Tenant'}];
  readonly facilityCols: DataColumn[] = [{field: 'name', header: 'Facility'}];
  readonly patientCols: DataColumn[] = [{field: 'name', header: 'Patient'}, {field: 'mrn', header: 'MRN'}];
  readonly groupCols: DataColumn[] = [
    {field: 'name', header: 'Group'},
    {field: 'iis', header: 'Remote IIS'},
    {field: 'members', header: 'Members'},
  ];

  readonly tenantRows = computed<TenantRow[]>(() =>
    this.tenants().map((t) => ({id: Number(t.id ?? -1), tenant: t, name: tenantLabel(t)})),
  );
  readonly chosenTenantLabel = computed(() => tenantLabel(this.chosenTenant()));
  readonly facilityRows = computed<FacilityRow[]>(() =>
    this.facilities().map((f) => ({id: Number(f.id ?? -1), facility: f, name: f.nameDisplay ?? `Facility ${f.id}`})),
  );
  readonly patientRows = computed<PatientRow[]>(() =>
    this.patients().map((p: EhrPatient) => ({
      id: Number(p.id ?? -1),
      name: `${p.names?.[0]?.nameFirst ?? ''} ${p.names?.[0]?.nameLast ?? ''}`.trim(),
      mrn: p.identifiers?.[0]?.value ?? '',
    })),
  );
  readonly groupRows = computed<GroupRow[]>(() =>
    this.groups().map((g) => ({
      id: Number(g.id ?? -1),
      name: g.name || `Group ${g.id}`,
      iis: registryName(g),
      members: g.patientList?.length ?? 0,
    })),
  );

  readonly tenantFormOpen = signal(false);
  readonly facilityFormOpen = signal(false);
  readonly patientFormOpen = signal(false);
  readonly groupFormOpen = signal(false);
  readonly pickerOpen = signal(false);

  onTenantSelect(row: DataRow): void {
    this.wizard.pickTenant((row as TenantRow).tenant);
    this.chosenGroupId.set(-1);
    this.store.dispatch(GroupActions.clear());
  }

  /** The wizard context loads the facility's patients; its groups load here. */
  onFacilitySelect(row: DataRow): void {
    this.wizard.pickFacility((row as FacilityRow).facility);
    this.chosenGroupId.set(-1);
    this.reloadGroups();
  }

  /*
   * The store's refresh actions read their ids from the url, and /group-steps
   * has none: after a form saves, each table is reloaded with the wizard's picks.
   */

  onTenantCreated(tenant: Tenant): void {
    this.tenantFormOpen.set(false);
    this.wizard.pickTenant(tenant);
    this.store.dispatch(TenantActions.refresh());
  }

  onFacilityCreated(facility: Facility): void {
    this.facilityFormOpen.set(false);
    this.wizard.pickFacility(facility);
    this.reloadGroups();
    const tenantId = this.chosenTenant()?.id;
    if (tenantId !== undefined) this.store.dispatch(FacilityActions.loadFacilities({tenantId}));
  }

  onPatientCreated(): void {
    this.patientFormOpen.set(false);
    const {tenantId, facilityId} = this.ctx();
    if (tenantId > 0 && facilityId > 0) this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
  }

  /** The form answers with the saved group, or only its id: it is picked either way. */
  onGroupCreated(saved: EhrGroup | number): void {
    this.groupFormOpen.set(false);
    const id = typeof saved === 'number' ? saved : saved.id;
    if (typeof saved !== 'number') this.store.dispatch(GroupActions.loadGroupSuccess({group: saved}));
    if (id !== undefined) this.chosenGroupId.set(id);
    this.reloadGroups();
  }

  removeMember(row: MemberRow): void {
    const {tenantId, facilityId} = this.ctx();
    const groupId = this.chosenGroupId();
    if (tenantId <= 0 || facilityId <= 0 || groupId <= 0 || !row.patient?.id) return;
    this.groupService.removeMember(tenantId, facilityId, groupId, row.patient.id).subscribe({
      next: (group) => {
        this.store.dispatch(GroupActions.loadGroupSuccess({group}));
        this.messageService.add({severity: 'success', summary: 'Member removed', life: 2500});
      },
      error: (err: {message?: string}) =>
        this.messageService.add({severity: 'error', summary: 'Remove failed', detail: err?.message ?? String(err), life: 3500}),
    });
  }

  /** Makes the picked or newly saved registry the current one: the send step and a new group start on it. */
  selectRegistry(registry: ImmunizationRegistry): void {
    if (registry.id !== undefined) this.store.dispatch(RegistryActions.selectRegistry({registryId: registry.id}));
  }

  /** On to the group's own page, or as far as the picks go. */
  done(): void {
    const tid = this.chosenTenant()?.id;
    const fid = this.chosenFacility()?.id;
    const gid = this.chosenGroupId();
    if (tid !== undefined && fid !== undefined) {
      void this.router.navigate(gid > 0 ? ['/t', tid, 'f', fid, 'groups', gid, 'details'] : ['/t', tid, 'f', fid, 'groups']);
    } else if (tid !== undefined) {
      void this.router.navigate(['/t', tid, 'facilities']);
    } else {
      void this.router.navigate(['/home']);
    }
  }

  private reloadGroups(): void {
    const {tenantId, facilityId} = this.ctx();
    if (tenantId > 0 && facilityId > 0) this.store.dispatch(GroupActions.loadGroups({tenantId, facilityId}));
  }
}
