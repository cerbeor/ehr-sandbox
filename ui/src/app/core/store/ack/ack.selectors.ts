import {createFeatureSelector, createSelector} from '@ngrx/store';
import {getError, isLoading} from '../call-state';
import {ackFeatureKey, AckState} from './ack.reducer';

export const selectAckState = createFeatureSelector<AckState>(ackFeatureKey);

export const selectAcks = createSelector(selectAckState, (s) => s.acks);
export const selectAcksLoading = createSelector(selectAckState, (s) => isLoading(s.callState));
export const selectAcksError = createSelector(selectAckState, (s) => getError(s.callState));
