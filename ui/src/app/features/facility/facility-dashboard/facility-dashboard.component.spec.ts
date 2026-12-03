import {Router} from '@angular/router';
import {Action} from '@ngrx/store';
import {provideMockActions} from '@ngrx/effects/testing';
import {MessageService, ToastMessageOptions} from 'primeng/api';
import {Subject} from 'rxjs';
import {aFacility, aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds, setSelector} from '../../../../testing';
import {
  adapter as facilityAdapter,
  initialState as facilityInitial,
} from '../../../core/store/facility/facility.reducer';
import {FeedbackActions} from '../../../core/store/feedback/feedback.actions';
import {initialState as feedbackInitial} from '../../../core/store/feedback/feedback.reducer';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId} from '../../../core/store/router.selectors';
import {FacilityDashboardComponent} from './facility-dashboard.component';

describe('FacilityDashboardComponent', () => {
  const facilities = [
    aFacility({id: 5, nameDisplay: 'North Clinic', type: 'clinic'}),
    aFacility({id: 6, nameDisplay: 'North Annex', type: 'satellite', parentFacility: 5}),
    aFacility({id: 7, nameDisplay: 'North Lab', type: 'lab', parentFacility: 5}),
    aFacility({id: 8, nameDisplay: 'South Clinic'}),
  ];

  let actions$: Subject<Action>;

  async function render(facilityId = 5) {
    resetFixtureIds();
    actions$ = new Subject<Action>();
    return renderComponent(FacilityDashboardComponent, {
      providers: [provideMockActions(() => actions$)],
      state: {
        route: {tenantId: 1, facilityId},
        facility: facilityAdapter.setAll(facilities, facilityInitial),
        feedback: {
          ...feedbackInitial,
          feedbacks: [{id: 1, severity: 'WARN', code: 'W1', content: 'Something'}],
        },
      },
    });
  }

  function panels(h: ComponentHarness<FacilityDashboardComponent>): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  it('shows the facility name as the page title', async () => {
    const h = await render();

    expect(h.text('.page-title h1')).toBe('North Clinic');
  });

  it('lays out the panels of the old dashboard', async () => {
    const h = await render();

    expect(panels(h)).toEqual([
      'Actions',
      'Parent facility',
      'Child facilities',
      'Issues for this facility',
    ]);
  });

  it('lists only the children of this facility', async () => {
    const h = await render();

    expect(h.component.children().map((row) => row.name)).toEqual([
      'North Annex',
      'North Lab',
    ]);
  });

  it('says so when the facility is top level', async () => {
    const h = await render();

    expect(h.component.parent()).toBeUndefined();
    expect(h.text('.panel--parent .placeholder')).toContain('top-level');
  });

  it('resolves a parent referenced by id', async () => {
    const h = await render(6);

    expect(h.component.parent()?.nameDisplay).toBe('North Clinic');
  });

  it('opens a child facility dashboard', async () => {
    const h = await render();
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.open(facilities[1]);

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 6, 'facility']);
  });

  it('shows the issues reported against this facility', async () => {
    const h = await render();

    expect(h.queryAll('.panel--issues tbody tr').length).toBe(1);
  });

  describe('populate', () => {
    function toasts(h: ComponentHarness<FacilityDashboardComponent>): ToastMessageOptions[] {
      const messages: ToastMessageOptions[] = [];
      spyOn(h.fixture.debugElement.injector.get(MessageService), 'add').and.callFake((m: ToastMessageOptions) => {
        messages.push(m);
      });
      return messages;
    }

    it('populates once, shows it is busy, and says when it is done', async () => {
      const h = await render();
      const dispatches = recordDispatches(h.store);
      const messages = toasts(h);

      h.component.populate();
      h.component.populate();
      h.detectChanges();

      expect(dispatches.actions.filter((action) => action.type === PatientActions.populateFacility.type)).toEqual([
        PatientActions.populateFacility({tenantId: 1, facilityId: 5}),
      ]);
      expect(h.component.populating()).toBeTrue();

      actions$.next(PatientActions.populateFacilitySuccess());

      expect(h.component.populating()).toBeFalse();
      expect(messages.map((m) => m.severity)).toEqual(['success']);
      expect(messages[0].detail).toContain('North Clinic');
    });

    it('reports a failure', async () => {
      const h = await render();
      const messages = toasts(h);

      h.component.populate();
      actions$.next(PatientActions.populateFacilityFailure({error: 'Http failure response: 500'}));

      expect(h.component.populating()).toBeFalse();
      expect(messages).toEqual([jasmine.objectContaining({severity: 'error', detail: 'Http failure response: 500'})]);
    });

    function populateButton(h: ComponentHarness<FacilityDashboardComponent>): HTMLButtonElement {
      return h
        .queryAll<HTMLButtonElement>('.tools p-button button')
        .find((b) => b.textContent?.includes('Populate'))!;
    }

    it("loads the facility's patients to know whether it has any", async () => {
      const h = await render();
      const dispatches = recordDispatches(h.store);

      setSelector(h.store, selectRouteFacilityId, 6);
      h.detectChanges();

      expect(dispatches.actions).toContain(PatientActions.loadPatients({tenantId: 1, facilityId: 6}));
    });

    it('is off when the facility already has patients, and says why', async () => {
      const h = await render();
      setSelector(h.store, selectAllPatients, [aPatient({id: 1})]);
      h.detectChanges();
      const dispatches = recordDispatches(h.store);

      expect(h.component.canPopulate()).toBeFalse();
      expect(populateButton(h).disabled).toBeTrue();
      expect(h.component.populateHint()).toBe('Only for a facility without patients');
      expect(h.component.facts()).toContain({label: 'Patients', value: 1});

      h.component.populate();
      expect(dispatches.actions).toEqual([]);
    });

    it('is off while the patients load', async () => {
      const h = await render();
      setSelector(h.store, selectPatientsLoading, true);
      h.detectChanges();

      expect(populateButton(h).disabled).toBeTrue();
      expect(h.component.populateHint()).toBe('Checking for patients…');
    });

    it('is on for an empty facility', async () => {
      const h = await render();
      h.detectChanges();

      expect(populateButton(h).disabled).toBeFalse();
      expect(h.component.facts()).toContain({label: 'Patients', value: 0});
    });

    it('ignores populates started elsewhere', async () => {
      const h = await render();
      const messages = toasts(h);

      actions$.next(PatientActions.populateFacilitySuccess());

      expect(messages).toEqual([]);
    });
  });

  describe('FHIR', () => {
    it('opens the send dialog for the Organization or the bundle', async () => {
      const h = await render();

      h.component.openFhir('organization');
      expect(h.component.fhirTarget()).toEqual({tenantId: 1, facilityId: 5, mode: 'organization'});
      expect(h.component.fhirTitle()).toContain('Organization');

      h.component.openFhir('bundle');
      expect(h.component.fhirTarget()).toEqual({tenantId: 1, facilityId: 5, mode: 'bundle'});
    });

    it("reloads the facility's issues after a send", async () => {
      const h = await render();
      const dispatches = recordDispatches(h.store);

      h.component.onFhirSent();

      expect(dispatches.actions).toEqual([FeedbackActions.loadFacilityFeedback({tenantId: 1, facilityId: 5})]);
    });

    it('has a button for each, as in the old UI', async () => {
      const h = await render();

      const labels = h.queryAll<HTMLElement>('.tools p-button').map((b) => b.textContent?.trim());
      expect(labels).toEqual(['Edit facility', 'Populate', 'FHIR', 'FHIR bundle']);
    });
  });
});
