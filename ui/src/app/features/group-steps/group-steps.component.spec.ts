import {By} from '@angular/platform-browser';
import {Router} from '@angular/router';
import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {
  aFacility,
  aGroup,
  aHumanName,
  aPatient,
  aRegistry,
  aTenant,
  ComponentHarness,
  recordDispatches,
  renderComponent,
  setSelector,
} from '../../../testing';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../core/services/group.service';
import {FacilityActions} from '../../core/store/facility/facility.actions';
import {selectAllFacilities} from '../../core/store/facility/facility.selectors';
import {GroupActions} from '../../core/store/group/group.actions';
import {adapter as groupAdapter, initialState as groupInitial} from '../../core/store/group/group.reducer';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../core/store/patient/patient.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectCurrentRegistry} from '../../core/store/registry/registry.selectors';
import {TenantActions} from '../../core/store/tenant/tenant.actions';
import {selectAllTenants} from '../../core/store/tenant/tenant.selectors';
import {GroupFormComponent} from '../group/group-form/group-form.component';
import {GroupStepsComponent} from './group-steps.component';

describe('GroupStepsComponent', () => {
  const ada = aPatient({id: 3, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})]});
  const cohort = aGroup({id: 7, name: 'Asthma cohort', patientList: [ada], immunizationRegistry: aRegistry({id: 4, name: 'IIS A'})});
  const schoolClass = aGroup({id: 8, name: 'Grade 3', code: 'SCHOOL_CLASS'});

  let h: ComponentHarness<GroupStepsComponent>;
  let groupService: jasmine.SpyObj<GroupService>;
  let dispatched: {actions: unknown[]};
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', [
      'removeMember',
      'groupBulkImportKickoff',
      'getGroupBulkImportStatus',
      'groupBulkImportStatusForceRefresh',
    ]);
    // The bulk importer reads the group's import when it shows: none.
    groupService.getGroupBulkImportStatus.and.returnValue(of(null) as never);
    const resources = jasmine.createSpyObj<FhirResourceService>('FhirResourceService', ['getFacilityExportBundle']);
    resources.getFacilityExportBundle.and.returnValue(of('{"resourceType":"Bundle"}'));
    h = await renderComponent(GroupStepsComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: FhirResourceService, useValue: resources},
      ],
      state: {group: groupAdapter.setAll([cohort, schoolClass], groupInitial)},
    });
    dispatched = recordDispatches(h.store);
    navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
  });

  /** Picks a tenant and a facility, as the first steps' tables would. */
  function pickFacility(): void {
    h.component.onTenantSelect({id: 1, tenant: aTenant({id: 1}), name: ''});
    h.component.onFacilitySelect({id: 2, facility: aFacility({id: 2}), name: ''});
  }

  it('walks through the old group tutorial: environment to bulk import', () => {
    const steps = h.queryAll<HTMLElement>('p-step .p-step-title').map((s) => s.textContent?.trim());

    expect(h.text('h1')).toBe('Group Step by Step');
    expect(steps).toEqual(['Environment', 'Facility', 'IIS connection', 'Patients', 'Send to IIS', 'Group', 'Members', 'Bulk import']);
  });

  it("lists the tenants, facilities, patients and the facility's groups, school classes left out", () => {
    setSelector(h.store, selectAllTenants, [aTenant({id: 1, nameDisplay: 'North_Clinic', alias: 'North'})]);
    setSelector(h.store, selectAllFacilities, [aFacility({id: 2, nameDisplay: 'Main site'})]);
    setSelector(h.store, selectAllPatients, [ada]);

    expect(h.component.tenantRows().map((r) => r.name)).toEqual(['North']);
    expect(h.component.facilityRows().map((r) => r.name)).toEqual(['Main site']);
    expect(h.component.patientRows().map((r) => [r.name, r.mrn])).toEqual([['Ada Lovelace', 'MRN-3']]);
    expect(h.component.groupRows()).toEqual([{id: 7, name: 'Asthma cohort', iis: 'IIS A', members: 1}]);
  });

  it("loads the facility's groups with its patients, and forgets the group when the facility changes", () => {
    pickFacility();
    h.component.chosenGroupId.set(7);

    expect(dispatched.actions).toContain(GroupActions.clear());
    expect(dispatched.actions).toContain(PatientActions.loadPatients({tenantId: 1, facilityId: 2}));
    expect(dispatched.actions).toContain(GroupActions.loadGroups({tenantId: 1, facilityId: 2}));
    expect(h.component.chosenGroup()?.name).toBe('Asthma cohort');

    h.component.onFacilitySelect({id: 5, facility: aFacility({id: 5}), name: ''});
    expect(h.component.chosenGroupId()).toBe(-1);
  });

  it("sends the facility's patients as a transaction Bundle once a facility is picked", () => {
    expect(h.component.sendTarget()).toBeNull();

    pickFacility();

    expect(h.component.sendTarget()).toEqual({tenantId: 1, facilityId: 2, mode: 'bundle'});
  });

  it('reloads each table with its own picks after a form saves', () => {
    h.component.onTenantCreated(aTenant({id: 1}));
    expect(dispatched.actions).toContain(TenantActions.refresh());

    h.component.onFacilityCreated(aFacility({id: 2}));
    expect(dispatched.actions).toContain(FacilityActions.loadFacilities({tenantId: 1}));
    expect(dispatched.actions).toContain(GroupActions.loadGroups({tenantId: 1, facilityId: 2}));

    h.component.patientFormOpen.set(true);
    h.component.onPatientCreated();
    expect(h.component.patientFormOpen()).toBeFalse();
    expect(dispatched.actions).toContain(PatientActions.loadPatients({tenantId: 1, facilityId: 2}));
  });

  it('picks a created group, given whole or as an id', () => {
    pickFacility();
    const created = aGroup({id: 9, name: 'Flu cohort'});

    h.component.groupFormOpen.set(true);
    h.component.onGroupCreated(created);
    expect(h.component.groupFormOpen()).toBeFalse();
    expect(dispatched.actions).toContain(GroupActions.loadGroupSuccess({group: created}));
    expect(h.component.chosenGroupId()).toBe(9);

    h.component.onGroupCreated(7);
    expect(h.component.chosenGroupId()).toBe(7);
  });

  it('opens the group form on the wizard\'s facility, starting on the current IIS, as the old tutorial did', () => {
    setSelector(h.store, selectCurrentRegistry, aRegistry({id: 4, name: 'IIS A'}));
    pickFacility();
    h.component.groupFormOpen.set(true);
    h.detectChanges();

    const form = h.fixture.debugElement.query(By.directive(GroupFormComponent)).componentInstance as GroupFormComponent;
    expect(form.tenantId()).toBe(1);
    expect(form.facilityId()).toBe(2);
    expect(form.defaultRegistryId()).toBe(4);
    expect(form.registryId()).toBe(4);
  });

  it("removes a member from the picked group and shows the group's answer", () => {
    pickFacility();
    h.component.chosenGroupId.set(7);
    const updated = aGroup({id: 7, name: 'Asthma cohort', patientList: []});
    groupService.removeMember.and.returnValue(of(updated));

    h.component.removeMember(h.component.members()[0]);

    expect(groupService.removeMember).toHaveBeenCalledWith(1, 2, 7, 3);
    expect(dispatched.actions).toContain(GroupActions.loadGroupSuccess({group: updated}));
  });

  it('does not remove without a picked group, and reports a failed remove', () => {
    pickFacility();
    h.component.removeMember({id: 3, patient: ada} as never);
    expect(groupService.removeMember).not.toHaveBeenCalled();

    h.component.chosenGroupId.set(7);
    const toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
    groupService.removeMember.and.returnValue(throwError(() => new Error('IIS down')));
    h.component.removeMember(h.component.members()[0]);

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'error', summary: 'Remove failed', detail: 'IIS down'}));
  });

  it('makes the registry picked in the IIS step the current one', () => {
    h.component.selectRegistry(aRegistry({id: 4}));
    h.component.selectRegistry({} as never);

    expect(dispatched.actions.filter((a) => (a as {type: string}).type === RegistryActions.selectRegistry.type)).toEqual([
      RegistryActions.selectRegistry({registryId: 4}),
    ]);
  });

  it('ends on the group page, or as far as the picks go', () => {
    h.component.done();
    expect(navigate).toHaveBeenCalledWith(['/home']);

    h.component.onTenantSelect({id: 1, tenant: aTenant({id: 1}), name: ''});
    h.component.done();
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'facilities']);

    h.component.onFacilitySelect({id: 2, facility: aFacility({id: 2}), name: ''});
    h.component.done();
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups']);

    h.component.chosenGroupId.set(7);
    h.component.done();
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 7, 'details']);
  });
});
