import {formatDate} from '@angular/common';
import {aFeedback, renderComponent} from '../../../../testing';
import {Hl7Location} from '../../../core/models';
import {FeedbackTableComponent} from './feedback-table.component';

describe('FeedbackTableComponent', () => {
  it('searches the whole record, its HL7 location and its date as shown', async () => {
    const feedback = aFeedback({
      id: 3,
      content: 'Lot number is missing',
      hl7Locations: [{segmentId: 'RXA', fieldPosition: 15} as Hl7Location],
    });
    const h = await renderComponent(FeedbackTableComponent, {inputs: {feedbacks: [feedback]}});

    const text = h.component.rows()[0].searchText;
    expect(text).toContain('Lot number is missing');
    expect(text).toContain('W001');
    expect(text).toContain('RXA-15');
    expect(text).toContain(formatDate(feedback.timestamp!, 'short', 'en-US'));
  });
});
