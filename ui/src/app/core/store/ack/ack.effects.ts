import {inject, Injectable} from '@angular/core';
import {Actions, createEffect, ofType} from '@ngrx/effects';
import {concatLatestFrom} from '@ngrx/operators';
import {Store} from '@ngrx/store';
import {catchError, filter, map, of, switchMap} from 'rxjs';
import {FeedbackService} from '../../services';
import {selectRouteFacilityId, selectRouteTenantId} from '../router.selectors';
import {AckActions} from './ack.actions';

@Injectable()
export class AckEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly feedbackService = inject(FeedbackService);

  loadFacilityAcks$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AckActions.loadFacilityAcks),
      switchMap(({tenantId, facilityId}) =>
        this.feedbackService.readAcks(tenantId, facilityId).pipe(
          map((acks) => AckActions.loadAcksSuccess({acks})),
          catchError((error) => of(AckActions.loadAcksFailure({error: error.message}))),
        ),
      ),
    ),
  );

  refresh$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AckActions.refresh),
      concatLatestFrom(() => [this.store.select(selectRouteTenantId), this.store.select(selectRouteFacilityId)]),
      filter(([, tenantId, facilityId]) => tenantId > 0 && facilityId > 0),
      map(([, tenantId, facilityId]) => AckActions.loadFacilityAcks({tenantId, facilityId})),
    ),
  );
}
