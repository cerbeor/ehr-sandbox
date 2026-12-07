import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import {of} from 'rxjs';
import {
  aFacility,
  aPatient,
  aRegistry,
  aTenant,
  aVaccinationEvent,
  ComponentHarness,
  recordDispatches,
  renderComponent,
  setSelector,
} from '../../../testing';
import {Hl7Service} from '../../core/services/fhir/hl7.service';
import {FacilityActions} from '../../core/store/facility/facility.actions';
import {selectAllFacilities} from '../../core/store/facility/facility.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../core/store/patient/patient.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectCurrentRegistry} from '../../core/store/registry/registry.selectors';
import {TenantActions} from '../../core/store/tenant/tenant.actions';
import {selectAllTenants} from '../../core/store/tenant/tenant.selectors';
import {VaccinationActions} from '../../core/store/vaccination/vaccination.actions';
import {selectAllVaccinations} from '../../core/store/vaccination/vaccination.selectors';
import {VxuStepsComponent} from './vxu-steps.component';

describe('VxuStepsComponent', () => {
  let hl7: jasmine.SpyObj<Hl7Service>;
  let h: ComponentHarness<VxuStepsComponent>;
  let dispatched: {actions: unknown[]};
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    hl7 = jasmine.createSpyObj<Hl7Service>('Hl7Service', ['getVXU', 'getVXUAll', 'postVXU', 'getQBP', 'postQBP']);
    hl7.getVXU.and.returnValue(of('MSH|one shot'));
    hl7.getVXUAll.and.returnValue(of('MSH|all shots'));
    h = await renderComponent(VxuStepsComponent, {providers: [{provide: Hl7Service, useValue: hl7}]});
    dispatched = recordDispatches(h.store);
    navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
  });

  /** Picks a tenant, facility and patient, as the first steps' tables would. */
  function pickAll(): void {
    h.component.onTenantSelect({id: 1, tenant: aTenant({id: 1}), name: ''});
    h.component.onFacilitySelect({id: 2, facility: aFacility({id: 2}), name: ''});
    h.component.onPatientSelect({id: 3, patient: aPatient({id: 3}), name: '', mrn: ''});
  }

  it('lists the tenants, facilities, patients and vaccinations as its tables show them', () => {
    setSelector(h.store, selectAllTenants, [aTenant({id: 1, nameDisplay: 'North_Clinic', alias: 'North'})]);
    setSelector(h.store, selectAllFacilities, [aFacility({id: 2, nameDisplay: 'Main site'}), aFacility({id: 4, nameDisplay: ''})]);
    setSelector(h.store, selectAllPatients, [aPatient({id: 3})]);
    setSelector(h.store, selectAllVaccinations, [aVaccinationEvent({id: 5})]);

    expect(h.component.tenantRows().map((r) => r.name)).toEqual(['North']);
    expect(h.component.facilityRows().map((r) => r.name)).toEqual(['Main site', '']);
    expect(h.component.patientRows().map((r) => [r.name, r.mrn])).toEqual([['Ada Lovelace', 'MRN-3']]);
    expect(h.component.vaccRows().map((r) => r.cvx)).toEqual(['08']);
  });

  it('builds the sending context step by step, loading each next table', () => {
    pickAll();

    expect(h.component.ctx()).toEqual({tenantId: 1, facilityId: 2, patientId: 3});
    expect(dispatched.actions).toContain(FacilityActions.loadFacilities({tenantId: 1}));
    expect(dispatched.actions).toContain(PatientActions.loadPatients({tenantId: 1, facilityId: 2}));
    expect(dispatched.actions).toContain(VaccinationActions.loadVaccinations({tenantId: 1, facilityId: 2, patientId: 3}));

    const vaccination = aVaccinationEvent({id: 5});
    h.component.onVaccinationSelect({id: 5, vaccination, cvx: '', date: ''});
    expect(h.component.chosenVaccination()).toBe(vaccination);
  });

  // /vxu-steps has no ids in its url, so the store's refresh actions (which read them there) do nothing:
  // after a form saves, the wizard reloads that table with its own picks.
  it('picks what its forms create and reloads each table, the new entry in it', () => {
    h.component.tenantFormOpen.set(true);
    dispatched.actions.length = 0;
    h.component.onTenantCreated(aTenant({id: 1}));
    expect(h.component.tenantFormOpen()).toBeFalse();
    expect(h.component.chosenTenant()?.id).toBe(1);
    expect(dispatched.actions).toContain(TenantActions.refresh());
    expect(dispatched.actions).not.toContain(FacilityActions.refresh());

    dispatched.actions.length = 0;
    h.component.onFacilityCreated(aFacility({id: 2}));
    expect(h.component.chosenFacility()?.id).toBe(2);
    expect(dispatched.actions).toContain(FacilityActions.loadFacilities({tenantId: 1}));

    dispatched.actions.length = 0;
    h.component.onPatientCreated(aPatient({id: 3}));
    expect(h.component.chosenPatient()?.id).toBe(3);
    expect(dispatched.actions).toContain(PatientActions.loadPatients({tenantId: 1, facilityId: 2}));

    dispatched.actions.length = 0;
    const vaccination = aVaccinationEvent({id: 5});
    h.component.onVaccinationCreated(vaccination);
    expect(h.component.chosenVaccination()).toBe(vaccination);
    expect(dispatched.actions).toEqual([VaccinationActions.loadVaccinations({tenantId: 1, facilityId: 2, patientId: 3})]);
  });

  it('reloads the table, keeping the picks, when a form answers with only an id', () => {
    pickAll();
    dispatched.actions.length = 0;

    h.component.onPatientCreated(12);
    expect(dispatched.actions).toEqual([PatientActions.loadPatients({tenantId: 1, facilityId: 2})]);
    expect(h.component.chosenPatient()?.id).toBe(3);

    dispatched.actions.length = 0;
    h.component.onVaccinationCreated(13);
    expect(dispatched.actions).toEqual([VaccinationActions.loadVaccinations({tenantId: 1, facilityId: 2, patientId: 3})]);
  });

  it('reloads nothing it has no picks for', () => {
    dispatched.actions.length = 0;

    h.component.onPatientCreated(12);
    h.component.onVaccinationCreated(13);
    h.component.onFacilityCreated(aFacility({id: 2}));

    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: PatientActions.loadPatients.type}));
    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: VaccinationActions.loadVaccinations.type}));
    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: FacilityActions.loadFacilities.type}));
  });

  it('makes the picked registry the one step 6 sends to', () => {
    h.component.selectRegistry(aRegistry({id: 4}));
    h.component.selectRegistry({...aRegistry(), id: undefined});

    expect(dispatched.actions).toEqual([RegistryActions.selectRegistry({registryId: 4})]);
  });

  it('generates and sends the VXU of one shot, or of all of them', () => {
    const ctx = {tenantId: 1, facilityId: 2, patientId: 3};

    h.component.vxuKind.generate!(ctx, 5).subscribe();
    h.component.vxuKind.generate!(ctx, undefined).subscribe();
    h.component.vxuKind.send(ctx, 5, 'MSH|', 4);

    expect(hl7.getVXU).toHaveBeenCalledWith(ctx, 5);
    expect(hl7.getVXUAll).toHaveBeenCalledWith(ctx);
    expect(hl7.postVXU).toHaveBeenCalledWith(ctx, 5, 'MSH|', 4);
  });

  describe('the last step', () => {
    async function showStep6(): Promise<void> {
      h.component.step.set(6);
      h.detectChanges();
      await h.fixture.whenStable();
      // The composer reads the registries itself: not what is tested here.
      TestBed.inject(HttpTestingController).match(() => true);
      h.detectChanges();
    }

    it('asks for the earlier steps before it can send', async () => {
      await showStep6();

      expect(document.body.textContent).toContain('Complete the earlier steps');
      expect(h.query('app-message-composer')).toBeNull();
    });

    it('shows the composer, naming the registry it sends to', async () => {
      pickAll();
      setSelector(h.store, selectCurrentRegistry, aRegistry({id: 4, name: 'County IIS'}));
      await showStep6();

      expect(h.text('.target-iis')).toContain('County IIS');
      expect(h.query('app-message-composer')).not.toBeNull();
      expect(hl7.getVXUAll).toHaveBeenCalledWith({tenantId: 1, facilityId: 2, patientId: 3});

      setSelector(h.store, selectCurrentRegistry, undefined);
      h.detectChanges();
      expect(h.text('.target-iis')).toContain('the default registry');
    });
  });

  describe('done', () => {
    it("goes to the facility's dashboard", () => {
      pickAll();
      h.component.done();
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'dashboard']);
    });

    it("goes to the tenant's facilities with only a tenant", () => {
      h.component.onTenantSelect({id: 1, tenant: aTenant({id: 1}), name: ''});
      h.component.done();
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'facilities']);
    });

    it('goes home with nothing picked', () => {
      h.component.done();
      expect(navigate).toHaveBeenCalledWith(['/home']);
    });
  });

  it('loads the tenants and registries on entry', async () => {
    // The first instance dispatched before the recorder existed: create another.
    dispatched.actions.length = 0;
    TestBed.createComponent(VxuStepsComponent);
    expect(dispatched.actions).toEqual([TenantActions.loadTenants(), RegistryActions.loadRegistries()]);
  });
});
