import {VaccinationActions} from '../../../core/store/vaccination/vaccination.actions';
import {Router} from '@angular/router';
import {Confirmation, ConfirmationService, MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {FeedbackService} from '../../../core/services';
import {
  aGroup,
  aPatient,
  aVaccinationEvent,
  ComponentHarness,
  recordDispatches,
  renderComponent,
  resetFixtureIds,
  setSelector,
} from '../../../../testing';
import {selectAllGroups} from '../../../core/store/group/group.selectors';
import {FeedbackActions} from '../../../core/store/feedback/feedback.actions';
import {initialState as feedbackInitial} from '../../../core/store/feedback/feedback.reducer';
import {adapter as patientAdapter, initialState as patientInitial,} from '../../../core/store/patient/patient.reducer';
import {
  adapter as vaccinationAdapter,
  initialState as vaccinationInitial,
} from '../../../core/store/vaccination/vaccination.reducer';
import {PatientDashboardComponent} from './patient-dashboard.component';
import {By} from '@angular/platform-browser';
import {PatientHl7Component} from '../../../shared/messaging/patient-hl7.component';

const ROUTE = {tenantId: 1, facilityId: 5, patientId: 7};

describe('PatientDashboardComponent', () => {
  const patient = aPatient({
    id: 7,
    names: [{nameFirst: 'Ada', nameLast: 'Lovelace', nameType: 'L'}],
    sex: 'F',
    groupNames: ['Cohort A', 'Study B'],
  });

  let feedbackService: jasmine.SpyObj<FeedbackService>;

  async function render() {
    resetFixtureIds();
    feedbackService = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['cleanPatientAcks']);
    return renderComponent(PatientDashboardComponent, {
      providers: [{provide: FeedbackService, useValue: feedbackService}],
      state: {
        route: ROUTE,
        patient: patientAdapter.setAll([patient], patientInitial),
        vaccination: vaccinationAdapter.setAll(
          [aVaccinationEvent({id: 11})],
          vaccinationInitial,
        ),
        feedback: {
          ...feedbackInitial,
          feedbacks: [{id: 1, severity: 'ERROR', code: 'E001', content: 'Bad date'}],
        },
      },
    });
  }

  function panels(h: ComponentHarness<PatientDashboardComponent>): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  it('shows the patient name as the page title', async () => {
    const h = await render();

    expect(h.text('.page-title h1')).toBe('Ada Lovelace');
  });

  it('lays out the panels of the old dashboard', async () => {
    const h = await render();

    expect(panels(h)).toEqual([
      'Actions',
      'Groups',
      'Data quality issues',
      'Immunizations',
      'Recommendations',
      'History',
    ]);
  });

  it('lists the groups the patient belongs to', async () => {
    const h = await render();

    const groups = h.queryAll<HTMLElement>('.groups p-tag').map((t) => t.textContent?.trim());
    expect(groups).toEqual(['Cohort A', 'Study B']);
  });

  it("links each group found in the facility to the group's page", async () => {
    const h = await render();
    setSelector(h.store, selectAllGroups, [aGroup({id: 4, name: 'Study B'})]);
    h.detectChanges();

    const link = h.query<HTMLAnchorElement>('.groups a.scope-chip');
    expect(link?.textContent?.trim()).toBe('Study B');
    expect(link?.getAttribute('href')).toBe('/t/1/f/5/groups/4/details');
    // Not found in this facility: a plain tag.
    expect(h.queryAll<HTMLElement>('.groups p-tag').map((t) => t.textContent?.trim())).toEqual(['Cohort A']);
  });

  it('says so when the patient is in no group', async () => {
    resetFixtureIds();
    const h = await renderComponent(PatientDashboardComponent, {
      state: {
        route: ROUTE,
        patient: patientAdapter.setAll([aPatient({id: 7, groupNames: []})], patientInitial),
      },
    });

    expect(h.text('.panel--groups .placeholder')).toContain('Not a member');
  });

  it('shows the registry issues for this patient', async () => {
    const h = await render();

    expect(h.queryAll('app-feedback-table tbody tr').length).toBe(1);
  });

  it('opens the edit form from the edit tool', async () => {
    const h = await render();

    h.component.onTool('edit');
    h.detectChanges();

    expect(h.component.editOpen()).toBeTrue();
  });

  it('does not offer an open tool, since this is that page', async () => {
    const h = await render();

    expect(h.component.patientTools.some((tool) => tool.action === 'open')).toBeFalse();
  });

  describe('Clear acknowledgements', () => {
    /** Picks the tool; `accept` says whether the confirm dialog is accepted. */
    function clearAcks(h: ComponentHarness<PatientDashboardComponent>, accept: boolean) {
      const injector = h.fixture.debugElement.injector;
      const confirm = spyOn(injector.get(ConfirmationService), 'confirm').and.callFake((confirmation: Confirmation) => {
        if (accept) confirmation.accept?.();
        return injector.get(ConfirmationService);
      });
      const toast = spyOn(injector.get(MessageService), 'add');
      const dispatched = recordDispatches(h.store);
      h.component.onTool('clearAcks');
      return {confirm, toast, dispatched};
    }

    it('is offered last among the tools', async () => {
      const h = await render();

      expect(h.component.patientTools.at(-1)?.label).toBe('Clear acknowledgements');
      expect(h.queryAll<HTMLButtonElement>('sui-record-tools button').some((b) => b.textContent?.includes('Clear acknowledgements'))).toBeTrue();
    });

    it("clears the patient's acknowledgements once confirmed, then reloads their issues", async () => {
      const h = await render();
      feedbackService.cleanPatientAcks.and.returnValue(of(''));

      const {confirm, toast, dispatched} = clearAcks(h, true);

      expect(confirm).toHaveBeenCalledWith(jasmine.objectContaining({header: 'Clear acknowledgements', acceptLabel: 'Clear'}));
      expect(feedbackService.cleanPatientAcks).toHaveBeenCalledOnceWith(1, 5, 7);
      expect(dispatched.actions).toContain(FeedbackActions.loadPatientFeedback({tenantId: 1, facilityId: 5, patientId: 7}));
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'success', summary: 'Acknowledgements cleared'}));
    });

    it('clears nothing when the confirm dialog is dismissed', async () => {
      const h = await render();

      clearAcks(h, false);

      expect(feedbackService.cleanPatientAcks).not.toHaveBeenCalled();
    });

    it('leaves a failure to the global error toast, and reloads nothing', async () => {
      const h = await render();
      feedbackService.cleanPatientAcks.and.returnValue(throwError(() => new Error('500')));

      const {toast, dispatched} = clearAcks(h, true);

      expect(toast).not.toHaveBeenCalled();
      expect(dispatched.actions).not.toContain(FeedbackActions.loadPatientFeedback({tenantId: 1, facilityId: 5, patientId: 7}));
    });
  });

  it('opens the HL7 messaging dialog for the current patient', async () => {
    const h = await render();

    h.component.onTool('hl7');
    h.detectChanges();

    expect(h.component.messagingOpen()).toBeTrue();
    // The patient's dialog: QBP and VXU (all immunizations) tabs.
    expect(h.component.messagingVaccinationId()).toBeUndefined();
    expect(h.component.messagingTitle()).toBe('Send HL7v2 — QBP or VXU');
    expect(h.component.messagingContext().patientId).toBe(7);
  });

  it('opens the HL7 messaging dialog for a vaccination', async () => {
    const h = await render();
    const vacc = aVaccinationEvent({id: 99});

    h.component.onVaccinationTool({action: 'hl7', vaccination: vacc});
    h.detectChanges();

    expect(h.component.messagingOpen()).toBeTrue();
    expect(h.component.messagingVaccinationId()).toBe(99);
    expect(h.component.messagingTitle()).toBe('Send VXU — vaccination update');
  });

  it("reloads the patient's feedback after an HL7v2 send", async () => {
    const h = await render();
    h.component.onTool('hl7');
    h.detectChanges();
    const dispatches = recordDispatches(h.store);

    h.fixture.debugElement.query(By.directive(PatientHl7Component)).triggerEventHandler('sent');

    expect(dispatches.actions).toEqual([FeedbackActions.loadPatientFeedback({tenantId: 1, facilityId: 5, patientId: 7})]);
  });

  it('opens the FHIR send dialog for the patient, its IPS bundle, or a vaccination', async () => {
    const h = await render();

    h.component.onTool('fhir');
    expect(h.component.fhirTarget()).toEqual({tenantId: 1, facilityId: 5, patientId: 7, vaccinationId: undefined, mode: 'resource'});
    h.component.onTool('ips');
    expect(h.component.fhirTarget()?.mode).toBe('ips');
    h.component.onVaccinationTool({action: 'fhir', vaccination: aVaccinationEvent({id: 99})});
    expect(h.component.fhirTarget()).toEqual({tenantId: 1, facilityId: 5, patientId: 7, vaccinationId: 99, mode: 'resource'});
  });

  it("opens the patient's remote history, and reloads the immunizations after an import", async () => {
    const h = await render();

    h.component.onTool('remoteHistory');
    expect(h.component.remoteHistoryTarget()).toEqual(jasmine.objectContaining({tenantId: 1, facilityId: 5, patientId: 7}));

    const dispatches = recordDispatches(h.store);
    h.component.onRemoteHistorySaved();
    expect(dispatches.actions).toEqual([VaccinationActions.refresh()]);
  });

  it('opens the local copy for the patient, or for one of its immunizations', async () => {
    const h = await render();

    h.component.onTool('localCopy');
    expect(h.component.localCopyTarget()).toEqual(
      jasmine.objectContaining({tenantId: 1, facilityId: 5, patientId: 7, vaccination: undefined}),
    );

    const vaccination = aVaccinationEvent({id: 99});
    h.component.onVaccinationTool({action: 'localCopy', vaccination});
    expect(h.component.localCopyTarget()?.vaccination).toBe(vaccination);
    expect(h.component.localCopyTarget()?.label).toBeTruthy();
  });

  it('shows the patient, or one of its immunizations, in the JSON viewer', async () => {
    const h = await render();
    const open = spyOn(h.component.jsonViewer(), 'open').and.callThrough();

    h.component.onTool('json');
    expect(JSON.parse(open.calls.mostRecent().args[0]).id).toBe(7);
    expect(h.component.jsonTitle()).toMatch(/^JSON — /);
    expect(h.component.jsonViewer().visible()).toBeTrue();

    h.component.onVaccinationTool({action: 'json', vaccination: aVaccinationEvent({id: 99})});
    expect(JSON.parse(open.calls.mostRecent().args[0]).id).toBe(99);
    expect(h.component.jsonTitle()).toBe('JSON — Immunization #99');
  });

  it("reloads the patient's feedback after a FHIR send", async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);

    h.component.onFhirSent();

    expect(dispatches.actions).toEqual([FeedbackActions.loadPatientFeedback({tenantId: 1, facilityId: 5, patientId: 7})]);
  });

  it('opens the dashboard with this patient selected, or goes back to all patients', async () => {
    const h = await render();
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.openDashboard();
    h.component.openPatients();

    expect(navigate.calls.allArgs()).toEqual([
      [['/t', 1, 'f', 5, 'dashboard', 'patients', 7]],
      [['/t', 1, 'f', 5, 'patients']],
    ]);
  });

  it("frames the page at the patient level, under its facility, with the patient's counts", async () => {
    const h = await render();

    expect(h.query('.page.scope-patient')).not.toBeNull();
    expect(h.query('app-scope-intro')?.classList).toContain('scope-patient');
    expect(h.component.facts().map((fact) => fact.label)).toEqual(['Immunizations', 'Issues', 'Groups']);
  });
});
