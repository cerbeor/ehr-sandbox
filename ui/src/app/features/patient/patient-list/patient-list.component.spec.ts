import {Router} from '@angular/router';
import {aFacility, aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds} from '../../../../testing';
import {adapter as facilityAdapter, initialState as facilityInitial} from '../../../core/store/facility/facility.reducer';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {adapter, initialState} from '../../../core/store/patient/patient.reducer';
import {EhrPatient} from '../../../core/models';
import {PatientListComponent} from './patient-list.component';

describe('PatientListComponent', () => {
  const patients = [
    aPatient({id: 7, names: [{nameFirst: 'Ada', nameLast: 'Lovelace'}], feedbacksCount: 2, groupNames: ['Asthma cohort']}),
    aPatient({id: 8, names: [{nameFirst: 'Grace', nameLast: 'Hopper'}]}),
  ];

  async function render(list: EhrPatient[] = patients): Promise<ComponentHarness<PatientListComponent>> {
    return renderComponent(PatientListComponent, {
      state: {
        route: {tenantId: 3, facilityId: 5},
        facility: facilityAdapter.setAll([aFacility({id: 5, nameDisplay: 'North Clinic'})], facilityInitial),
        patient: {...adapter.setAll(list, initialState), callState: 'loaded'},
      },
    });
  }

  beforeEach(() => resetFixtureIds());

  it("lists the facility's patients with their groups and issues", async () => {
    const h = await render();
    const rows = h.queryAll<HTMLElement>('tbody tr');

    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Ada Lovelace');
    expect(rows[0].textContent).toContain('Asthma cohort');
  });

  it('explains patients in the patient colour, under their facility, with their counts', async () => {
    const h = await render();

    expect(h.query('.page')?.classList).toContain('scope-patient');
    expect(h.query('a.scope-chip.scope-facility')?.getAttribute('href')).toBe('/t/3/f/5/facility');
    expect(h.component.facts()).toEqual([
      {label: 'Patients', value: 2},
      {label: 'With issues', value: 1},
      {label: 'Issues', value: 2},
    ]);
  });

  it("opens a patient's page", async () => {
    const h = await render();
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate');

    h.component.open(patients[0]);

    expect(navigate).toHaveBeenCalledWith(['/t', 3, 'f', 5, 'patients', 7]);
  });

  it('offers Populate only for an empty facility', async () => {
    const h = await render();

    expect(h.component.canPopulate()).toBeFalse();
    expect(h.component.populateHint()).toBe('Only for a facility without patients');
  });

  it('populates an empty facility', async () => {
    const h = await render([]);
    const dispatches = recordDispatches(h.store);
    h.component.populate();

    expect(dispatches.actions).toEqual([PatientActions.populateFacility({tenantId: 3, facilityId: 5})]);
  });

  it('reloads the list after a patient is created', async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);
    h.component.formOpen.set(true);

    h.component.onSaved();

    expect(h.component.formOpen()).toBeFalse();
    expect(dispatches.actions).toEqual([PatientActions.refresh()]);
  });
});
