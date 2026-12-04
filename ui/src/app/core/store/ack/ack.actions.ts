import {createActionGroup, emptyProps, props} from '@ngrx/store';
import {AcknowledgementObject, Feedback} from '../../models';

/** The facility's stored HL7v2 acknowledgements (`GET …/facilities/:id/acks`). */
export const AckActions = createActionGroup({
  source: 'Ack',
  events: {
    'Load Facility Acks': props<{ tenantId: number; facilityId: number }>(),
    'Load Acks Success': props<{ acks: AcknowledgementObject<Feedback>[] }>(),
    'Load Acks Failure': props<{ error: string }>(),
    /** Re-reads the facility in the url. */
    Refresh: emptyProps(),
    Clear: emptyProps(),
  },
});
