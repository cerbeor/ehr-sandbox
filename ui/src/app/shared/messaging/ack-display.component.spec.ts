import {anAcknowledgement, renderComponent} from '../../../testing';
import {AckDisplayComponent} from './ack-display.component';

const RAW_ACK = 'MSH|^~\\&|IIS|IIS|EHR|EHR|20260101||ACK^V04|1|P|2.5.1\rMSA|AE|MSG-1\rERR||PID^1^7|101^Required field missing';

/** Lines shown by the raw panel's editor: 0 = raw ACK, 1 = raw source (all panels stay in the DOM). */
function rawLines(h: {queryAll: (s: string) => HTMLElement[]}, panel: number): (string | null)[] {
  return [...h.queryAll('.ack-raw')[panel].querySelectorAll('.cm-line')].map((l) => l.textContent);
}

describe('AckDisplayComponent', () => {
  async function renderOnTab(tab: string, overrides = {}) {
    const h = await renderComponent(AckDisplayComponent, {
      inputs: {ack: anAcknowledgement({msa_2: 'AE', rawResult: RAW_ACK, rawSource: 'MSH|^~\\&|EHR|EHR\rPID|1', ...overrides})},
    });
    h.queryAll<HTMLElement>('p-tab').find((t) => t.textContent?.trim() === tab)!.click();
    h.detectChanges();
    await h.fixture.whenStable();
    return h;
  }

  it('tags the acknowledgement code', async () => {
    const h = await renderOnTab('Plain text');

    expect(h.text('p-tag')).toBe('Error — not accepted');
  });

  it('shows the raw ACK as highlighted HL7, one segment per line', async () => {
    const h = await renderOnTab('Raw ACK');

    expect(rawLines(h, 0)).toEqual([
      'MSH|^~\\&|IIS|IIS|EHR|EHR|20260101||ACK^V04|1|P|2.5.1',
      'MSA|AE|MSG-1',
      'ERR||PID^1^7|101^Required field missing',
    ]);
    // Segment names are styled by the HL7v2 highlighter.
    expect(h.queryAll('.ack-raw')[0].querySelector('.cm-line span')).not.toBeNull();
  });

  it('shows the raw source the same way', async () => {
    const h = await renderOnTab('Raw source');

    expect(rawLines(h, 1)).toEqual(['MSH|^~\\&|EHR|EHR', 'PID|1']);
  });

  it('says when there is no raw ACK', async () => {
    const h = await renderOnTab('Raw ACK', {rawResult: undefined});

    expect(h.text('.ack-empty')).toBe('No raw ACK.');
  });
});
