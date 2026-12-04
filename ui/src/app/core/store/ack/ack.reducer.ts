import {createReducer, on} from '@ngrx/store';
import {AcknowledgementObject, Feedback} from '../../models';
import {CallState} from '../call-state';
import {AckActions} from './ack.actions';

export const ackFeatureKey = 'ack';

export interface AckState {
  acks: AcknowledgementObject<Feedback>[];
  callState: CallState;
}

export const initialState: AckState = {acks: [], callState: 'init'};

export const reducer = createReducer(
  initialState,
  on(AckActions.loadFacilityAcks, (state) => ({...state, callState: 'loading' as CallState})),
  on(AckActions.loadAcksSuccess, (state, {acks}) => ({...state, acks, callState: 'loaded' as CallState})),
  on(AckActions.loadAcksFailure, (state, {error}) => ({...state, callState: {error}})),
  on(AckActions.clear, () => initialState),
);
