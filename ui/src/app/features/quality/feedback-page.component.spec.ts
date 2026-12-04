import {aFacility, aFeedback, aPatient, ComponentHarness, recordDispatches, renderComponent} from '../../../testing';
import {adapter as facilityAdapter, initialState as facilityInitial} from '../../core/store/facility/facility.reducer';
import {FeedbackActions} from '../../core/store/feedback/feedback.actions';
import {initialState as feedbackInitial} from '../../core/store/feedback/feedback.reducer';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {adapter as patientAdapter, initialState as patientInitial} from '../../core/store/patient/patient.reducer';
import {FeedbackPageComponent} from './feedback-page.component';

describe('FeedbackPageComponent', () => {
  const feedbacks = [
    aFeedback({id: 1, severity: 'E', content: 'Birth date is required', patient: 7}),
    aFeedback({id: 2, severity: 'W', content: 'Address zip malformed'}),
    aFeedback({id: 3, severity: 'W', content: 'Vaccine code not recognized'}),
  ];

  async function render(): Promise<ComponentHarness<FeedbackPageComponent>> {
    return renderComponent(FeedbackPageComponent, {
      state: {
        route: {tenantId: 2, facilityId: 4},
        facility: facilityAdapter.setAll([aFacility({id: 4, nameDisplay: 'North clinic'})], facilityInitial),
        patient: patientAdapter.setAll([aPatient({id: 7, names: [{nameFirst: 'Ada', nameLast: 'Lovelace'}]})], patientInitial),
        feedback: {...feedbackInitial, feedbacks, callState: 'loaded'},
      },
    });
  }

  it("lists the facility's issues with the patient each is about", async () => {
    const h = await render();

    expect(h.text('h1')).toBe('Data Quality Issues');
    expect(h.text('.subtitle')).toBe('in North clinic');
    expect(h.queryAll('tbody tr').length).toBe(3);
    expect(h.query('a.patient-link')?.textContent?.trim()).toBe('Ada Lovelace');
    expect(h.query('a.patient-link')?.getAttribute('href')).toBe('/t/2/f/4/patients/7');
  });

  it('splits the issues by severity', async () => {
    const h = await render();

    expect(h.query('.segments')?.getAttribute('aria-label')).toBe('Issues: 1 errors, 2 warnings');
  });

  it("reloads the facility's issues and patients on refresh", async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);

    h.component.load();

    expect(dispatches.actions).toEqual([
      FeedbackActions.loadFacilityFeedback({tenantId: 2, facilityId: 4}),
      PatientActions.loadPatients({tenantId: 2, facilityId: 4}),
    ]);
  });
});
