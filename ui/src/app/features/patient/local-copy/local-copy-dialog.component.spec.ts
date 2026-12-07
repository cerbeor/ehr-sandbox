import {HttpResponse} from '@angular/common/http';
import {of, throwError} from 'rxjs';
import {aClinician, aFacility, aPatient, aTenant, aVaccinationEvent, ComponentHarness, renderComponent, setSelector} from '../../../../testing';
import {Facility} from '../../../core/models';
import {selectAllTenants} from '../../../core/store/tenant/tenant.selectors';
import {FacilityService} from '../../../core/services/facility.service';
import {PatientService} from '../../../core/services/patient.service';
import {VaccinationService} from '../../../core/services/vaccination.service';
import {COPIED_ENTITY_ID, COPIED_FACILITY_ID, LocalCopyDialogComponent, LocalCopyTarget} from './local-copy-dialog.component';

const TARGET: LocalCopyTarget = {tenantId: 1, facilityId: 2, patientId: 3, label: 'Jane Doe'};

describe('LocalCopyDialogComponent', () => {
  let facilities: jasmine.SpyObj<FacilityService>;
  let patients: jasmine.SpyObj<PatientService>;
  let vaccinations: jasmine.SpyObj<VaccinationService>;
  const tenantOne = aTenant({id: 1, nameDisplay: 'Clinic tenant'});
  const tenantTwo = aTenant({id: 9, nameDisplay: 'Other tenant'});
  const current = aFacility({id: 2, nameDisplay: 'Current', tenant: tenantOne});
  const sibling = aFacility({id: 5, nameDisplay: 'Sibling', tenant: tenantOne, parentFacility: 2});
  const elsewhere = aFacility({id: 7, nameDisplay: 'Elsewhere', tenant: tenantTwo});

  beforeEach(() => {
    facilities = jasmine.createSpyObj<FacilityService>('FacilityService', ['readAllFacilities']);
    patients = jasmine.createSpyObj<PatientService>('PatientService', ['readPatient', 'postPatient']);
    vaccinations = jasmine.createSpyObj<VaccinationService>('VaccinationService', ['postVaccination']);
    facilities.readAllFacilities.and.returnValue(of([current, sibling, elsewhere]));
    patients.readPatient.and.returnValue(of(aPatient({id: 3})));
  });

  async function render(target: LocalCopyTarget = TARGET): Promise<ComponentHarness<LocalCopyDialogComponent>> {
    return renderComponent(LocalCopyDialogComponent, {
      inputs: {target},
      providers: [
        {provide: FacilityService, useValue: facilities},
        {provide: PatientService, useValue: patients},
        {provide: VaccinationService, useValue: vaccinations},
      ],
    });
  }

  it("lists the user's other facilities, any tenant, with their parent", async () => {
    const h = await render();

    expect(patients.readPatient).toHaveBeenCalledWith(1, 2, 3);
    expect(h.component.rows().map((r) => [r.name, r.tenant, r.parent, r.tenantId])).toEqual([
      ['Sibling', 'Clinic tenant', 'Current', 1],
      ['Elsewhere', 'Other tenant', '', 9],
    ]);
    expect(document.body.textContent).toContain('Copy the patient — Jane Doe');
  });

  it('copies the patient without its id, with the audit parameters, and tells a new copy from one already there', async () => {
    patients.postPatient.and.returnValues(
      of(new HttpResponse({status: 201, body: '40'})),
      of(new HttpResponse({status: 202, body: '40'})),
    );
    const h = await render();
    const [row] = h.component.rows();

    h.component.copy(row);
    const [tenantId, facilityId, copy, params] = patients.postPatient.calls.mostRecent().args;
    expect([tenantId, facilityId]).toEqual([1, 5]);
    expect(copy.id).toBeUndefined();
    expect(params?.get(COPIED_FACILITY_ID)).toBe('2');
    expect(params?.get(COPIED_ENTITY_ID)).toBe('3');
    expect(h.component.results()[5]).toEqual({state: 'done', patientId: 40, existed: false});

    h.component.copy(row);
    h.detectChanges();
    expect(h.component.results()[5]).toEqual(jasmine.objectContaining({existed: true}));
    expect(document.body.textContent).toContain('Already there');
    expect(vaccinations.postVaccination).not.toHaveBeenCalled();
  });

  it('copies an immunization onto the copied patient, historical, its clinicians created again in another tenant', async () => {
    patients.postPatient.and.returnValue(of(new HttpResponse({status: 201, body: '41'})));
    vaccinations.postVaccination.and.returnValue(of(new HttpResponse({status: 201, body: '90'})));
    const vaccination = aVaccinationEvent({id: 12, primarySource: true, administeringClinician: aClinician({id: 6})});
    const h = await render({...TARGET, vaccination});
    const [sameTenant, otherTenant] = h.component.rows();

    h.component.copy(otherTenant);
    let [tenantId, facilityId, patientId, copy, params] = vaccinations.postVaccination.calls.mostRecent().args;
    expect([tenantId, facilityId, patientId]).toEqual([9, 7, 41]);
    expect(copy.id).toBeUndefined();
    expect(copy.vaccine.id).toBeUndefined();
    expect(copy.primarySource).toBeFalse();
    expect(copy.administeringClinician?.id).toBeUndefined();
    expect(copy.administeringClinician?.nameLast).toBe('Hopper');
    expect(params?.get(COPIED_ENTITY_ID)).toBe('12');
    expect(h.component.results()[7]).toEqual(jasmine.objectContaining({state: 'done', cliniciansCreated: true}));

    h.component.historical.set(false);
    h.component.copy(sameTenant);
    [, , , copy] = vaccinations.postVaccination.calls.mostRecent().args;
    expect(copy.primarySource).toBeTrue();
    expect(copy.administeringClinician?.id).toBe(6);
    expect(h.component.results()[5].cliniciansCreated).toBeFalse();
    expect(vaccination.id).toBe(12);
  });

  it("loads the list as the backend writes it: a tenant in full once then by id, a null for an empty tenant", async () => {
    facilities.readAllFacilities.and.returnValue(
      of([
        current,
        aFacility({id: 5, nameDisplay: 'Sibling', tenant: 1, parentFacility: 2}),
        aFacility({id: 6, nameDisplay: 'Cousin', tenant: 1}),
        elsewhere,
        null,
      ] as unknown as Facility[]),
    );
    const h = await render();

    expect(h.component.error()).toBeUndefined();
    expect(h.component.rows().map((r) => [r.name, r.tenant, r.parent])).toEqual([
      ['Sibling', 'Clinic tenant', 'Current'],
      ['Cousin', 'Clinic tenant', ''],
      ['Elsewhere', 'Other tenant', ''],
    ]);
    expect(h.queryAll('tbody tr').length).toBe(3);

    // The store's tenants win: their alias is what the menus show.
    setSelector(h.store, selectAllTenants, [aTenant({id: 9, nameDisplay: 'Other tenant', alias: 'Other'})]);
    expect(h.component.rows()[2].tenant).toBe('Other');
  });

  it('reads the tenant from an id or the current one, and the parent from an object', async () => {
    facilities.readAllFacilities.and.returnValue(
      of([
        aFacility({id: 5, nameDisplay: 'By id', tenant: 9, parentFacility: aFacility({id: 8})}),
        aFacility({id: 6, nameDisplay: '', tenant: undefined}),
      ]),
    );
    const h = await render();

    expect(h.component.rows().map((r) => [r.name, r.tenantId, r.parent])).toEqual([
      ['By id', 9, 'Facility 8'],
      ['Facility 6', 1, ''],
    ]);
  });

  it('says when the patient or the facilities cannot be read, and copies nothing without the patient', async () => {
    patients.readPatient.and.returnValue(throwError(() => new Error('Patient gone')));
    facilities.readAllFacilities.and.returnValue(throwError(() => ({error: {message: 'Forbidden'}})));
    const h = await render();

    expect(h.component.error()).toBe('Your facilities could not be read: Forbidden');
    expect(h.component.loading()).toBeFalse();
    h.component.copy({id: 5, facility: sibling, tenantId: 1, name: 'Sibling', tenant: '', parent: '', searchText: ''});
    expect(patients.postPatient).not.toHaveBeenCalled();
  });

  it("shows the backend's refusal beside the facility", async () => {
    patients.postPatient.and.returnValue(throwError(() => ({status: 500, error: 'Facility not found'})));
    const h = await render();

    h.component.copy(h.component.rows()[1]);
    h.detectChanges();

    expect(h.component.results()[7]).toEqual({state: 'error', message: 'Not copied: Facility not found'});
    expect(document.body.textContent).toContain('Not copied: Facility not found');
  });
});
