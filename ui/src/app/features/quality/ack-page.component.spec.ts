import {of, throwError} from 'rxjs';
import {HttpErrorResponse} from '@angular/common/http';
import {anAcknowledgement, ComponentHarness, recordDispatches, renderComponent} from '../../../testing';
import {FeedbackService} from '../../core/services';
import {AckActions} from '../../core/store/ack/ack.actions';
import {initialState as ackInitial} from '../../core/store/ack/ack.reducer';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {AckPageComponent} from './ack-page.component';

describe('AckPageComponent', () => {
  let feedbackService: jasmine.SpyObj<FeedbackService>;

  beforeEach(() => {
    feedbackService = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['convertAck', 'readAcks']);
  });

  async function render(): Promise<ComponentHarness<AckPageComponent>> {
    return renderComponent(AckPageComponent, {
      state: {
        route: {tenantId: 2, facilityId: 4},
        ack: {...ackInitial, acks: [anAcknowledgement({id: 1, messageId: 'MSG-9', msa_2: 'AA'})], callState: 'loaded'},
      },
      providers: [{provide: FeedbackService, useValue: feedbackService}],
    });
  }

  it('reads a pasted ACK locally, with HL7v2 segment ends, and shows it', async () => {
    const read = anAcknowledgement({messageId: 'ACK-1', msa_2: 'AE'});
    feedbackService.convertAck.and.returnValue(of(read));
    const h = await render();

    h.component.ack.set('MSH|^~\\&|IIS\nMSA|AE|MSG-1');
    h.component.read();
    h.detectChanges();

    expect(feedbackService.convertAck).toHaveBeenCalledWith('MSH|^~\\&|IIS\rMSA|AE|MSG-1', jasmine.objectContaining({tenantId: 2, facilityId: 4}));
    expect(h.component.result()?.messageId).toBe('ACK-1');
    expect(h.query('app-ack-display')).not.toBeNull();
  });

  it('says so when the backend cannot read it', async () => {
    feedbackService.convertAck.and.returnValue(throwError(() => new HttpErrorResponse({status: 500, error: {message: 'bad ACK'}})));
    const h = await render();

    h.component.ack.set('nonsense');
    h.component.read();
    h.detectChanges();

    expect(h.component.result()).toBeUndefined();
    expect(h.text('p-message')).toContain('bad ACK');
  });

  it('lists the stored acknowledgements, and reloads them on refresh', async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);

    expect(h.text('tbody')).toContain('MSG-9');
    h.component.refresh();

    expect(dispatches.actions).toEqual([
      AckActions.loadFacilityAcks({tenantId: 2, facilityId: 4}),
      PatientActions.loadPatients({tenantId: 2, facilityId: 4}),
    ]);
  });
});
