import {Router} from '@angular/router';
import {MessageService, ToastMessageOptions} from 'primeng/api';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {VaccinationActions} from '../../core/store/vaccination/vaccination.actions';
import {AckActions} from '../../core/store/ack/ack.actions';
import {adapter as patientAdapter, initialState as patientInitial} from '../../core/store/patient/patient.reducer';
import {aPatient, aVaccinationEvent, ComponentHarness, recordDispatches, renderComponent,} from '../../../testing';
import {DashboardComponent} from './dashboard.component';

describe('DashboardComponent', () => {
  const patients = [aPatient({id: 1}), aPatient({id: 2})];

  async function render(route: Record<string, number>): Promise<ComponentHarness<DashboardComponent>> {
    return renderComponent(DashboardComponent, {
      state: {
        route,
        patient: patientAdapter.setAll(patients, patientInitial),
      },
    });
  }

  it('has no refresh buttons in its cards: the top bar refreshes, and the search boxes get the room', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});

    expect(h.queryAll('.panel-header [aria-label^="Refresh"]').length).toBe(0);
  });

  it('renders a row per patient', async () => {
    const h = await render({tenantId: 4, facilityId: 9});

    expect(h.queryAll('tbody tr').length).toBeGreaterThanOrEqual(patients.length);
  });

  it('prompts for a patient when none is selected', async () => {
    const h = await render({tenantId: 4, facilityId: 9});

    expect(h.text('.panel--vaccinations .placeholder')).toContain('Select a patient');
  });

  it('titles the immunization panel with the selected patient', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});

    expect(h.component.vaccinationsTitle()).toContain('Ada');
  });

  it('navigates when a patient is selected, instead of mutating state', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.selectPatient(patients[1]);

    expect(navigate).toHaveBeenCalledWith(['/t', 4, 'f', 9, 'dashboard', 'patients', 2]);
  });

  it('populates an empty facility through the store', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const dispatches = recordDispatches(h.store);

    h.component.populateFacility();

    expect(dispatches.actions).toEqual([
      PatientActions.populateFacility({tenantId: 4, facilityId: 9}),
    ]);
  });

  it('populates the selected patient with random vaccinations', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});
    const dispatches = recordDispatches(h.store);

    h.component.populatePatient();

    expect(dispatches.actions).toEqual([
      PatientActions.populatePatient({tenantId: 4, facilityId: 9, patientId: 1}),
    ]);
  });

  it('opens the patient dashboard from the open tool', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.onPatientTool({action: 'open', patient: patients[0]});

    // The patient's own dashboard, not inline selection.
    expect(navigate).toHaveBeenCalledWith(['/t', 4, 'f', 9, 'patients', 1]);
  });

  it('still selects inline when a row is clicked', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.selectPatient(patients[0]);

    expect(navigate).toHaveBeenCalledWith(['/t', 4, 'f', 9, 'dashboard', 'patients', 1]);
  });

  it('opens the HL7 messaging dialog for a patient QBP', async () => {
    const h = await render({tenantId: 4, facilityId: 9});

    h.component.onPatientTool({action: 'hl7', patient: patients[0]});
    h.detectChanges();

    expect(h.component.messagingOpen()).toBeTrue();
    expect(h.component.messagingContext().patientId).toBe(1);
    // The patient's dialog: QBP and VXU (all immunizations) tabs.
    expect(h.component.messagingVaccinationId()).toBeUndefined();
    expect(h.component.messagingTitle()).toBe('Send HL7v2 — QBP or VXU');
  });

  it('opens the HL7 messaging dialog for a vaccination VXU', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});
    const vacc = {id: 11} as any;

    h.component.onVaccinationTool({action: 'hl7', vaccination: vacc});
    h.detectChanges();

    expect(h.component.messagingOpen()).toBeTrue();
    expect(h.component.messagingVaccinationId()).toBe(11);
    expect(h.component.messagingTitle()).toBe('Send VXU — vaccination update');
  });

  it('reports a tool it does not handle instead of failing silently', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const messageService = h.fixture.debugElement.injector.get(MessageService);
    const messages: ToastMessageOptions[] = [];
    spyOn(messageService, 'add').and.callFake((message: ToastMessageOptions) => {
      messages.push(message);
    });

    // No immunization tool offers an IPS bundle: a request for one still says so.
    h.component.onVaccinationTool({action: 'ips', vaccination: aVaccinationEvent({id: 11})});

    expect(messages.length).toBe(1);
    expect(messages[0].summary).toContain('IPS bundle');
  });

  it('opens the FHIR send dialog for a patient, its IPS bundle, or an immunization', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});

    h.component.onPatientTool({action: 'fhir', patient: patients[1]});
    expect(h.component.fhirTarget()).toEqual({tenantId: 4, facilityId: 9, patientId: 2, vaccinationId: undefined, mode: 'resource'});
    expect(h.component.fhirTitle()).toBe('Send FHIR resources: patient');

    h.component.onPatientTool({action: 'ips', patient: patients[1]});
    expect(h.component.fhirTarget()?.mode).toBe('ips');
    expect(h.component.fhirTitle()).toBe('Send FHIR IPS bundle');

    h.component.onVaccinationTool({action: 'fhir', vaccination: aVaccinationEvent({id: 11})});
    expect(h.component.fhirTarget()).toEqual({tenantId: 4, facilityId: 9, patientId: 1, vaccinationId: 11, mode: 'resource'});
    expect(h.component.fhirTitle()).toBe('Send FHIR resources: patient and immunization');
  });

  it("opens a patient's remote history, and refreshes the patients and immunizations after an import", async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});

    h.component.onPatientTool({action: 'remoteHistory', patient: patients[1]});
    expect(h.component.remoteHistoryTarget()).toEqual(
      jasmine.objectContaining({tenantId: 4, facilityId: 9, patientId: 2}),
    );
    expect(h.component.remoteHistoryTarget()?.label).toBeTruthy();

    const dispatches = recordDispatches(h.store);
    h.component.onRemoteHistorySaved();
    expect(dispatches.actions).toEqual([PatientActions.refresh(), VaccinationActions.refresh()]);
  });

  it('opens the local copy for a patient, or for an immunization of the selected patient', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});

    h.component.onPatientTool({action: 'localCopy', patient: patients[1]});
    expect(h.component.localCopyTarget()).toEqual(
      jasmine.objectContaining({tenantId: 4, facilityId: 9, patientId: 2, vaccination: undefined}),
    );

    const vaccination = aVaccinationEvent({id: 11});
    h.component.onVaccinationTool({action: 'localCopy', vaccination});
    expect(h.component.localCopyTarget()).toEqual(jasmine.objectContaining({patientId: 1, vaccination}));
  });

  it('shows a patient, or an immunization, in the JSON viewer', async () => {
    const h = await render({tenantId: 4, facilityId: 9, patientId: 1});
    const open = spyOn(h.component.jsonViewer(), 'open');

    h.component.onPatientTool({action: 'json', patient: patients[1]});
    expect(JSON.parse(open.calls.mostRecent().args[0]).id).toBe(2);

    h.component.onVaccinationTool({action: 'json', vaccination: aVaccinationEvent({id: 11})});
    expect(JSON.parse(open.calls.mostRecent().args[0]).id).toBe(11);
    expect(h.component.jsonTitle()).toBe('JSON — Immunization #11');
  });

  it('refreshes the patients (feedback counts) and the acknowledgements after a send', async () => {
    const h = await render({tenantId: 4, facilityId: 9});
    const dispatches = recordDispatches(h.store);

    h.component.onFhirSent();

    expect(dispatches.actions).toEqual([PatientActions.refresh(), AckActions.refresh()]);
  });
});
