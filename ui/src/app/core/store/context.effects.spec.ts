import {Action} from '@ngrx/store';
import {firstValueFrom, Observable, of, toArray} from 'rxjs';
import {aFacility, createEffectsHarness} from '../../../testing';
import {LastFacilityService} from '../services/last-facility.service';
import {ContextEffects} from './context.effects';
import {FacilityActions} from './facility/facility.actions';

describe('ContextEffects last facility', () => {
  let lastFacility: jasmine.SpyObj<LastFacilityService>;

  beforeEach(() => {
    lastFacility = jasmine.createSpyObj<LastFacilityService>('LastFacilityService', ['remember', 'forget', 'get']);
  });

  function harness(actions: Observable<Action>) {
    return createEffectsHarness(ContextEffects, {
      actions,
      state: {route: {tenantId: 1, facilityId: 2}},
      providers: [{provide: LastFacilityService, useValue: lastFacility}],
    }).effects;
  }

  it('remembers the facility in the url once it has loaded', async () => {
    const effects = harness(of(FacilityActions.loadFacilitySuccess({facility: aFacility({id: 2})})));

    await firstValueFrom(effects.rememberFacility$.pipe(toArray()));

    expect(lastFacility.remember).toHaveBeenCalledOnceWith(1, 2);
  });

  it('ignores a loaded facility that is not the one in the url', async () => {
    const effects = harness(of(FacilityActions.loadFacilitySuccess({facility: aFacility({id: 8})})));

    await firstValueFrom(effects.rememberFacility$.pipe(toArray()));

    expect(lastFacility.remember).not.toHaveBeenCalled();
  });

  it('forgets the facility in the url when it fails to load', async () => {
    const effects = harness(of(FacilityActions.loadFacilityFailure({error: 'Not Found'})));

    await firstValueFrom(effects.forgetFacility$.pipe(toArray()));

    expect(lastFacility.forget).toHaveBeenCalledOnceWith(1, 2);
  });
});
