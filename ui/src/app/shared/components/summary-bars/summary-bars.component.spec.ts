import {anAcknowledgement, aFeedback, renderComponent} from '../../../../testing';
import {ackSummary} from '../ack-table/ack-summary';
import {SummaryBarsComponent} from './summary-bars.component';

const ACKS = [
  anAcknowledgement({msa_2: 'AA', sortedResult: {errors: [], warnings: [aFeedback()], notices: [], infos: [aFeedback()]}}),
  anAcknowledgement({msa_2: 'AA', sortedResult: {errors: [], warnings: [], notices: [], infos: []}}),
  anAcknowledgement({msa_2: 'AE', sortedResult: {errors: [aFeedback(), aFeedback()], warnings: [], notices: [], infos: []}}),
  anAcknowledgement({msa_2: 'XX', sortedResult: {errors: [], warnings: [], notices: [aFeedback()], infos: []}}),
];

describe('ackSummary', () => {
  it('counts the messages by status and their issues by severity, leaving out empty parts', () => {
    const [messages, issues] = ackSummary(ACKS);

    expect(messages.total).toBe(4);
    expect(messages.segments.map((s) => [s.label, s.count])).toEqual([
      ['Accepted', 2],
      ['Errors', 1],
      ['Other', 1],
    ]);
    expect(issues.total).toBe(5);
    expect(issues.segments.map((s) => [s.label, s.count])).toEqual([
      ['Errors', 2],
      ['Warnings', 1],
      ['Notices', 1],
      ['Informational', 1],
    ]);
  });
});

describe('SummaryBarsComponent', () => {
  it('draws a bar per summary, a block per part, and names each part in a legend with its icon', async () => {
    const h = await renderComponent(SummaryBarsComponent, {inputs: {bars: ackSummary(ACKS)}});

    expect(h.queryAll('.summary-bar').length).toBe(2);
    expect(h.queryAll('.summary-bar:first-child .segment').length).toBe(3);
    expect(h.query('.segments')?.getAttribute('aria-label')).toBe('Messages: 2 accepted, 1 errors, 1 other');
    const legend = h.queryAll<HTMLElement>('.summary-bar:first-child .legend li').map((li) => li.textContent?.replace(/\s+/g, ' ').trim());
    expect(legend).toEqual(['Accepted 2', 'Errors 1', 'Other 1']);
    expect(h.queryAll('.summary-bar:first-child .legend i.pi').length).toBe(3);
  });

  it('leaves out a bar with nothing to count (no issues)', async () => {
    const h = await renderComponent(SummaryBarsComponent, {inputs: {bars: ackSummary([anAcknowledgement({msa_2: 'AA'})])}});

    expect(h.queryAll('.bar-title').map((t) => t.textContent)).toEqual(['Messages']);
  });
});
