import {TestBed} from '@angular/core/testing';
import {MockStore} from '@ngrx/store/testing';
import {aFacility, aPatient, aTenant, aVaccinationEvent, provideTestStore, recordDispatches} from '../../../testing';
import {FacilityActions} from '../../core/store/facility/facility.actions';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {TenantActions} from '../../core/store/tenant/tenant.actions';
import {VaccinationActions} from '../../core/store/vaccination/vaccination.actions';
import {createWizardContext, WizardContext} from './wizard-context';

describe('createWizardContext', () => {
  let dispatched: {actions: unknown[]};
  let wizard: WizardContext;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: provideTestStore()});
    const store = TestBed.inject(MockStore);
    dispatched = recordDispatches(store);
    wizard = createWizardContext(store);
  });

  it('loads the tenants and registries on entry, with nothing chosen', () => {
    expect(dispatched.actions).toEqual([TenantActions.loadTenants(), RegistryActions.loadRegistries()]);
    expect(wizard.ctx()).toEqual({tenantId: -1, facilityId: -1, patientId: -1});
  });

  it('cascades: each pick loads the next level and clears the ones below', () => {
    dispatched.actions.length = 0;

    wizard.pickTenant(aTenant({id: 1}));
    expect(dispatched.actions).toEqual([
      FacilityActions.clear(),
      PatientActions.clear(),
      VaccinationActions.clear(),
      FacilityActions.loadFacilities({tenantId: 1}),
    ]);

    dispatched.actions.length = 0;
    wizard.pickFacility(aFacility({id: 2}));
    expect(dispatched.actions).toEqual([
      PatientActions.clear(),
      VaccinationActions.clear(),
      PatientActions.loadPatients({tenantId: 1, facilityId: 2}),
    ]);

    dispatched.actions.length = 0;
    wizard.pickPatient(aPatient({id: 3}));
    expect(dispatched.actions).toEqual([
      VaccinationActions.clear(),
      VaccinationActions.loadVaccinations({tenantId: 1, facilityId: 2, patientId: 3}),
    ]);
    expect(wizard.ctx()).toEqual({tenantId: 1, facilityId: 2, patientId: 3});

    const vaccination = aVaccinationEvent({id: 4});
    wizard.pickVaccination(vaccination);
    expect(wizard.chosenVaccination()).toBe(vaccination);
  });

  it('forgets the lower levels when a higher one is picked again', () => {
    wizard.pickTenant(aTenant({id: 1}));
    wizard.pickFacility(aFacility({id: 2}));
    wizard.pickPatient(aPatient({id: 3}));
    wizard.pickVaccination(aVaccinationEvent({id: 4}));

    wizard.pickFacility(aFacility({id: 5}));
    expect(wizard.chosenPatient()).toBeUndefined();
    expect(wizard.chosenVaccination()).toBeUndefined();
    expect(wizard.ctx()).toEqual({tenantId: 1, facilityId: 5, patientId: -1});

    wizard.pickTenant(aTenant({id: 6}));
    expect(wizard.chosenFacility()).toBeUndefined();
    expect(wizard.ctx()).toEqual({tenantId: 6, facilityId: -1, patientId: -1});
  });

  it('loads nothing below a level that was skipped', () => {
    dispatched.actions.length = 0;

    wizard.pickFacility(aFacility({id: 2}));
    wizard.pickPatient(aPatient({id: 3}));

    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: PatientActions.loadPatients.type}));
    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: VaccinationActions.loadVaccinations.type}));
  });
});
