import {DebugElement} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {Router} from '@angular/router';
import {Select} from 'primeng/select';
import {aFacility, aGroup, aPatient, aTenant, ComponentHarness, recordDispatches, renderComponent, RouteContext, setSelector} from '../../../../testing';
import {selectAllFacilities} from '../../../core/store/facility/facility.selectors';
import {GroupActions} from '../../../core/store/group/group.actions';
import {selectPlainGroups} from '../../../core/store/group/group.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients, selectCurrentPatient} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId} from '../../../core/store/router.selectors';
import {TenantActions} from '../../../core/store/tenant/tenant.actions';
import {selectAllTenants} from '../../../core/store/tenant/tenant.selectors';
import {LastFacilityService} from '../../../core/services/last-facility.service';
import {FacilityActions} from '../../../core/store/facility/facility.actions';
import {FacilityFormComponent} from '../../../features/facility/facility-form/facility-form.component';
import {TenantFormComponent} from '../../../features/tenant/tenant-form/tenant-form.component';
import {PatientFormComponent} from '../../../features/patient/patient-form/patient-form.component';
import {GroupFormComponent} from '../../../features/group/group-form/group-form.component';
import {ContextSwitcherComponent} from './context-switcher.component';

type Harness = ComponentHarness<ContextSwitcherComponent>;

const TENANTS = [aTenant({id: 1, nameDisplay: 'Clinic network'}), aTenant({id: 7, nameDisplay: 'Hospital'})];
const FACILITIES = [
  aFacility({id: 2, nameDisplay: 'Main site', tenant: 1}),
  aFacility({id: 3, nameDisplay: 'Annex', tenant: 1, parentFacility: 2}),
  aFacility({id: 4, nameDisplay: 'North', tenant: 1}),
  // Left over from another tenant: not offered.
  aFacility({id: 9, nameDisplay: 'Elsewhere', tenant: 7}),
];

async function render(route: RouteContext = {}): Promise<Harness> {
  const h = await renderComponent(ContextSwitcherComponent, {state: {route}});
  setSelector(h.store, selectAllTenants, TENANTS);
  setSelector(h.store, selectAllFacilities, FACILITIES);
  h.detectChanges();
  return h;
}

function selects(h: Harness): DebugElement[] {
  return h.fixture.debugElement.queryAll(By.directive(Select));
}

type Level = 'Tenant' | 'Facility' | 'Patient' | 'Group';

function selectFor(h: Harness, label: Level): DebugElement {
  const found = selects(h).find((de) => (de.componentInstance as Select).ariaLabel === label);
  if (!found) throw new Error(`no ${label} select`);
  return found;
}

function optionsOf(h: Harness, label: Level): {label: string; value: number; depth: number}[] {
  return (selectFor(h, label).componentInstance as Select).options as never;
}

function navigateSpy(h: Harness): jasmine.Spy {
  return spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
}

/** Opens a dropdown (its panel is appended to the body) and clicks its "New …" footer button. */
async function openCreateForm(h: Harness, label: 'Tenant' | 'Facility' | 'Patient' | 'Group'): Promise<void> {
  (selectFor(h, label).componentInstance as Select).show();
  h.detectChanges();
  await h.fixture.whenStable();
  const text = `New ${label.toLowerCase()}`;
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>('.context-footer button')).find((b) =>
    b.textContent?.includes(text),
  );
  if (!button) throw new Error(`no "${text}" button in the open dropdown`);
  button.click();
  h.detectChanges();
  // The form sits in a @defer block: let it load, then bind its inputs.
  await h.fixture.whenStable();
  h.detectChanges();
}

function openHref(h: Harness, label: string): string | null {
  return h.query<HTMLAnchorElement>(`a[aria-label="${label}"]`)?.getAttribute('href') ?? null;
}

describe('ContextSwitcherComponent', () => {
  it('loads every tenant for the dropdown', async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);

    // The first instance dispatched before the spy existed: create another.
    TestBed.createComponent(ContextSwitcherComponent);

    expect(dispatches.actions).toEqual([TenantActions.loadTenants()]);
  });

  it('offers only a tenant dropdown, with no open button, outside a tenant', async () => {
    const h = await render();

    expect(selects(h).length).toBe(1);
    expect(optionsOf(h, 'Tenant').map((o) => o.label)).toEqual(['Clinic network', 'Hospital']);
    expect(openHref(h, 'Open the tenant')).toBeNull();
  });

  it('shows a tenant by its alias when it has one, and filters on both', async () => {
    const h = await render({tenantId: 7});
    setSelector(h.store, selectAllTenants, [TENANTS[0], aTenant({id: 7, nameDisplay: 'Hospital_SINGLENAME_R4', alias: 'Hospital'}), aTenant({id: 8, nameDisplay: 'Lab', alias: '  '})]);
    h.detectChanges();

    expect(optionsOf(h, 'Tenant').map((o) => o.label)).toEqual(['Clinic network', 'Hospital', 'Lab']);
    expect(h.text('.scope-tenant .context-value')).toBe('Hospital');
    expect((selectFor(h, 'Tenant').componentInstance as Select).filterBy).toBe('label,name');
    expect((optionsOf(h, 'Tenant')[1] as {name?: string}).name).toBe('Hospital_SINGLENAME_R4');
  });

  it('shows the current tenant and links to its page', async () => {
    const h = await render({tenantId: 1});

    expect(h.text('.scope-tenant .context-value')).toBe('Clinic network');
    expect(openHref(h, 'Open the tenant')).toBe('/t/1/facilities');
    // No facility yet: the facility dropdown waits for a choice.
    expect(selects(h).length).toBe(2);
    expect(openHref(h, 'Open the facility')).toBeNull();
  });

  it("lists the tenant's facilities as a tree", async () => {
    const h = await render({tenantId: 1});

    expect(optionsOf(h, 'Facility')).toEqual([
      {label: 'Main site', value: 2, depth: 0},
      {label: 'Annex', value: 3, depth: 1},
      {label: 'North', value: 4, depth: 0},
    ]);
  });

  it('shows the current facility and links to its dashboard', async () => {
    const h = await render({tenantId: 1, facilityId: 2});

    expect(h.text('.scope-facility .context-value')).toBe('Main site');
    expect(openHref(h, 'Open the facility')).toBe('/t/1/f/2/dashboard');
  });

  it('switching tenant keeps a tenant page', async () => {
    const h = await render({tenantId: 1, url: '/t/1/clinicians'});
    const navigate = navigateSpy(h);

    selectFor(h, 'Tenant').triggerEventHandler('ngModelChange', 7);

    expect(navigate).toHaveBeenCalledWith(['/t', 7, 'clinicians']);
  });

  it("switching tenant goes back to that tenant's last used facility", async () => {
    const h = await render({tenantId: 1, facilityId: 2, url: '/t/1/f/2/patients/9'});
    const navigate = navigateSpy(h);
    const lastFacility = h.fixture.debugElement.injector.get(LastFacilityService);
    spyOn(lastFacility, 'get').withArgs(7).and.returnValue(12);

    selectFor(h, 'Tenant').triggerEventHandler('ngModelChange', 7);

    expect(navigate).toHaveBeenCalledWith(['/t', 7, 'f', 12, 'patients']);
  });

  it('switching facility keeps the page, minus ids of the old facility', async () => {
    const h = await render({tenantId: 1, facilityId: 2, url: '/t/1/f/2/patients/9'});
    const navigate = navigateSpy(h);

    selectFor(h, 'Facility').triggerEventHandler('ngModelChange', 4);

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 4, 'patients']);
  });

  it('switching facility with a patient picked on the dashboard opens the new dashboard, not the home page', async () => {
    // …/dashboard/patients/9 used to give …/dashboard/patients, which has no route: the catch-all sent it home.
    const h = await render({tenantId: 1, facilityId: 2, patientId: 9, url: '/t/1/f/2/dashboard/patients/9'});
    const navigate = navigateSpy(h);

    selectFor(h, 'Facility').triggerEventHandler('ngModelChange', 4);

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 4, 'dashboard']);
  });

  it('does not navigate when the current entry is picked again or cleared', async () => {
    const h = await render({tenantId: 1, facilityId: 2});
    const navigate = navigateSpy(h);

    selectFor(h, 'Tenant').triggerEventHandler('ngModelChange', 1);
    selectFor(h, 'Facility').triggerEventHandler('ngModelChange', 2);
    selectFor(h, 'Facility').triggerEventHandler('ngModelChange', null);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('ends the tenant list with "New tenant", which opens the tenant form', async () => {
    const h = await render({tenantId: 1});
    const dispatches = recordDispatches(h.store);

    await openCreateForm(h, 'Tenant');

    expect(h.fixture.debugElement.query(By.directive(TenantFormComponent))).not.toBeNull();
    // The form lists the processing flavors.
    expect(dispatches.actions).toContain(TenantActions.loadFlavors());
  });

  it('makes a created tenant the context', async () => {
    const h = await render({tenantId: 1, url: '/t/1/clinicians'});
    await openCreateForm(h, 'Tenant');
    const dispatches = recordDispatches(h.store);
    const navigate = navigateSpy(h);

    h.fixture.debugElement.query(By.directive(TenantFormComponent)).triggerEventHandler('saved', aTenant({id: 12}));
    h.detectChanges();

    expect(dispatches.actions).toEqual([TenantActions.refresh()]);
    expect(navigate).toHaveBeenCalledWith(['/t', 12, 'facilities']);
    expect(h.fixture.debugElement.query(By.directive(TenantFormComponent))).toBeNull();
  });

  it('closes the form on cancel without navigating', async () => {
    const h = await render({tenantId: 1});
    await openCreateForm(h, 'Tenant');
    const navigate = navigateSpy(h);

    h.fixture.debugElement.query(By.directive(TenantFormComponent)).triggerEventHandler('cancelled');
    h.detectChanges();

    expect(h.fixture.debugElement.query(By.directive(TenantFormComponent))).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ends the facility list with "New facility", which opens the facility form for this tenant', async () => {
    const h = await render({tenantId: 1});

    await openCreateForm(h, 'Facility');

    const form = h.fixture.debugElement.query(By.directive(FacilityFormComponent));
    expect(form).not.toBeNull();
    expect((form.componentInstance as FacilityFormComponent).tenantId()).toBe(1);
  });

  it('makes a created facility the context, keeping the facility page', async () => {
    const h = await render({tenantId: 1, facilityId: 2, url: '/t/1/f/2/patients/9'});
    await openCreateForm(h, 'Facility');
    const dispatches = recordDispatches(h.store);
    const navigate = navigateSpy(h);

    h.fixture.debugElement.query(By.directive(FacilityFormComponent)).triggerEventHandler('saved', aFacility({id: 15, tenant: 1}));
    h.detectChanges();

    expect(dispatches.actions).toEqual([FacilityActions.refresh()]);
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 15, 'patients']);
    expect(h.fixture.debugElement.query(By.directive(FacilityFormComponent))).toBeNull();
  });

  it('gives way to a note on a tutorial page, whose steps pick the tenant and facility', async () => {
    const h = await render({url: '/vxu-steps', data: {tutorial: true}});

    expect(selects(h).length).toBe(0);
    expect(h.query('nav.context-switcher')).toBeNull();
    expect(h.text('.context-tutorial')).toBe('Tutorial: its steps choose the tenant and facility');
  });

  it('keeps its selectors outside the tutorials', async () => {
    const h = await render({tenantId: 1, facilityId: 2});
    expect(h.query('.context-tutorial')).toBeNull();
    expect(selects(h).length).toBeGreaterThan(0);
  });

  describe('patient level', () => {
    const ADA = aPatient({id: 9, names: [{nameFirst: 'Ada', nameLast: 'Lovelace'}]});
    const ALAN = aPatient({id: 12, names: [{nameFirst: 'Alan', nameLast: 'Turing'}]});

    async function renderPatient(route: RouteContext, patients = [ADA, ALAN], current: typeof ADA | null = ADA) {
      const h = await render(route);
      setSelector(h.store, selectAllPatients, patients);
      setSelector(h.store, selectCurrentPatient, current ?? undefined);
      h.detectChanges();
      return h;
    }

    it('ends the patient list with "New patient", for this facility, and opens the created patient', async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2, patientId: 9});
      await openCreateForm(h, 'Patient');
      const dispatches = recordDispatches(h.store);
      const navigate = navigateSpy(h);

      const form = h.fixture.debugElement.query(By.directive(PatientFormComponent));
      const instance = form.componentInstance as PatientFormComponent;
      expect([instance.patient(), instance.tenantId(), instance.facilityId()]).toEqual([undefined, 1, 2]);
      // The backend answers a create with the new id.
      form.triggerEventHandler('saved', 14);
      h.detectChanges();

      expect(dispatches.actions).toEqual([PatientActions.refresh()]);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'patients', 14]);
      expect(h.fixture.debugElement.query(By.directive(PatientFormComponent))).toBeNull();
    });

    it('is absent without a patient in the url', async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2});

      expect(selects(h).length).toBe(2);
      expect(h.query('.scope-patient')).toBeNull();
    });

    it("shows the current patient and links to the patient's page", async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2, patientId: 9});

      expect(h.text('.scope-patient .context-value')).toBe('Ada Lovelace');
      expect(openHref(h, 'Open the patient')).toBe('/t/1/f/2/patients/9');
      expect(optionsOf(h, 'Patient').map((o) => o.label)).toEqual(['Ada Lovelace', 'Alan Turing']);
    });

    it('offers the current patient before the list is loaded, by id until it is', async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2, patientId: 9}, [], null);

      expect(optionsOf(h, 'Patient')).toEqual([{label: 'Patient 9', value: 9, depth: 0}]);
    });

    it("loads the facility's patients when the list is first opened", async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2, patientId: 9});
      const dispatches = recordDispatches(h.store);

      selectFor(h, 'Patient').triggerEventHandler('onShow', {});
      selectFor(h, 'Patient').triggerEventHandler('onShow', {});

      expect(dispatches.actions).toEqual([PatientActions.loadPatients({tenantId: 1, facilityId: 2})]);

      // Another facility clears the patients: its list loads again.
      setSelector(h.store, selectRouteFacilityId, 4);
      h.detectChanges();
      selectFor(h, 'Patient').triggerEventHandler('onShow', {});

      expect(dispatches.actions).toEqual([
        PatientActions.loadPatients({tenantId: 1, facilityId: 2}),
        PatientActions.loadPatients({tenantId: 1, facilityId: 4}),
      ]);
    });

    it('switching patient keeps the page', async () => {
      const h = await renderPatient({tenantId: 1, facilityId: 2, patientId: 9, url: '/t/1/f/2/dashboard/patients/9'});
      const navigate = navigateSpy(h);

      selectFor(h, 'Patient').triggerEventHandler('ngModelChange', 9);
      selectFor(h, 'Patient').triggerEventHandler('ngModelChange', null);
      expect(navigate).not.toHaveBeenCalled();

      selectFor(h, 'Patient').triggerEventHandler('ngModelChange', 12);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'dashboard', 'patients', 12]);
    });
  });

  describe('group level', () => {
    const FLU = aGroup({id: 5, name: 'Flu cohort'});
    const ASTHMA = aGroup({id: 6, name: 'Asthma cohort'});

    async function renderGroup(route: RouteContext, groups = [FLU, ASTHMA]) {
      const h = await render(route);
      setSelector(h.store, selectPlainGroups, groups);
      h.detectChanges();
      return h;
    }

    it('ends the group list with "New group", and picks the created group', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, groupId: 5});
      await openCreateForm(h, 'Group');
      const dispatches = recordDispatches(h.store);
      const navigate = navigateSpy(h);

      const form = h.fixture.debugElement.query(By.directive(GroupFormComponent));
      expect((form.componentInstance as GroupFormComponent).group()).toBeUndefined();
      form.triggerEventHandler('saved', aGroup({id: 8}));
      h.detectChanges();

      expect(dispatches.actions).toEqual([GroupActions.refresh()]);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 8]);
      expect(h.fixture.debugElement.query(By.directive(GroupFormComponent))).toBeNull();
    });

    it('closes the new group form on cancel, without navigating', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, url: '/t/1/f/2/groups'});
      await openCreateForm(h, 'Group');
      const navigate = navigateSpy(h);

      h.fixture.debugElement.query(By.directive(GroupFormComponent)).triggerEventHandler('cancelled');
      h.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(h.fixture.debugElement.query(By.directive(GroupFormComponent))).toBeNull();
    });

    it('is absent outside the groups pages', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, url: '/t/1/f/2/dashboard'});
      expect(h.query('.scope-group')).toBeNull();
    });

    it('asks for a pick on the groups page, with no open button', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, url: '/t/1/f/2/groups'});
      expect(h.query('.scope-group')).not.toBeNull();
      expect((selectFor(h, 'Group').componentInstance as Select).placeholder()).toBe('Pick a group');
      expect(openHref(h, 'Open the group')).toBeNull();
      expect(optionsOf(h, 'Group').map((o) => o.label)).toEqual(['Flu cohort', 'Asthma cohort']);
    });

    it('shows the picked group and links to it', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, groupId: 5});
      expect(h.text('.scope-group .context-value')).toBe('Flu cohort');
      expect(openHref(h, 'Open the group')).toBe('/t/1/f/2/groups/5/details');
    });

    it('offers the picked group by id before the list is loaded', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, groupId: 5}, []);
      expect(optionsOf(h, 'Group')).toEqual([{label: 'Group 5', value: 5, depth: 0}]);
    });

    it("loads the facility's groups when the list is first opened, again for another facility", async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, groupId: 5});
      const dispatches = recordDispatches(h.store);

      selectFor(h, 'Group').triggerEventHandler('onShow', {});
      selectFor(h, 'Group').triggerEventHandler('onShow', {});
      expect(dispatches.actions).toEqual([GroupActions.loadGroups({tenantId: 1, facilityId: 2})]);

      setSelector(h.store, selectRouteFacilityId, 4);
      h.detectChanges();
      selectFor(h, 'Group').triggerEventHandler('onShow', {});
      expect(dispatches.actions).toEqual([
        GroupActions.loadGroups({tenantId: 1, facilityId: 2}),
        GroupActions.loadGroups({tenantId: 1, facilityId: 4}),
      ]);
    });

    it('picking a group opens it on the groups dashboard', async () => {
      const h = await renderGroup({tenantId: 1, facilityId: 2, groupId: 5});
      const navigate = navigateSpy(h);

      selectFor(h, 'Group').triggerEventHandler('ngModelChange', 5);
      selectFor(h, 'Group').triggerEventHandler('ngModelChange', null);
      expect(navigate).not.toHaveBeenCalled();

      selectFor(h, 'Group').triggerEventHandler('ngModelChange', 6);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 6]);
    });
  });
});
