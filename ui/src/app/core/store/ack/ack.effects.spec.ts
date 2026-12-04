import {Action} from '@ngrx/store';
import {Observable, of, throwError} from 'rxjs';
import {
  anAcknowledgement,
  AppStateOverrides,
  createEffectsHarness,
  expectEmission,
  expectNoEmission,
} from '../../../../testing';
import {FeedbackService} from '../../services';
import {AckActions} from './ack.actions';
import {AckEffects} from './ack.effects';
import {initialState, reducer} from './ack.reducer';

describe('AckEffects', () => {
  let feedbackService: jasmine.SpyObj<FeedbackService>;

  beforeEach(() => {
    feedbackService = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['readAcks']);
  });

  function harness(actions: Observable<Action>, state: AppStateOverrides = {}) {
    return createEffectsHarness(AckEffects, {
      actions,
      state,
      providers: [{provide: FeedbackService, useValue: feedbackService}],
    });
  }

  it("emits success with the facility's acknowledgements", async () => {
    const acks = [anAcknowledgement({id: 1}), anAcknowledgement({id: 2})];
    feedbackService.readAcks.and.returnValue(of(acks));

    const {effects} = harness(of(AckActions.loadFacilityAcks({tenantId: 3, facilityId: 4})));

    await expectEmission(effects.loadFacilityAcks$, AckActions.loadAcksSuccess({acks}));
    expect(feedbackService.readAcks).toHaveBeenCalledWith(3, 4);
  });

  it('maps a failed request to a failure action instead of throwing', async () => {
    feedbackService.readAcks.and.returnValue(throwError(() => new Error('offline')));

    const {effects} = harness(of(AckActions.loadFacilityAcks({tenantId: 3, facilityId: 4})));

    await expectEmission(effects.loadFacilityAcks$, AckActions.loadAcksFailure({error: 'offline'}));
  });

  it('refreshes the facility in the url', async () => {
    const {effects} = harness(of(AckActions.refresh()), {route: {tenantId: 3, facilityId: 4}});

    await expectEmission(effects.refresh$, AckActions.loadFacilityAcks({tenantId: 3, facilityId: 4}));
  });

  it('ignores a refresh without a facility in the url', async () => {
    const {effects} = harness(of(AckActions.refresh()), {route: {tenantId: 3}});

    await expectNoEmission(effects.refresh$);
  });
});

describe('ack reducer', () => {
  it('keeps the loaded acknowledgements and empties on clear', () => {
    const acks = [anAcknowledgement({id: 1})];
    const loading = reducer(initialState, AckActions.loadFacilityAcks({tenantId: 1, facilityId: 2}));
    expect(loading.callState).toBe('loading');

    const loaded = reducer(loading, AckActions.loadAcksSuccess({acks}));
    expect([loaded.acks, loaded.callState]).toEqual([acks, 'loaded']);

    expect(reducer(loaded, AckActions.loadAcksFailure({error: 'x'})).callState).toEqual({error: 'x'});
    expect(reducer(loaded, AckActions.clear())).toEqual(initialState);
  });
});
