import {formatDate} from '@angular/common';
import {aFeedback, aPatient, aRegistry, renderComponent} from '../../../../testing';
import {Hl7Location} from '../../../core/models';
import {FEEDBACK_CODE_DOCUMENTATION, FeedbackTableComponent, hl7LocationDisplay} from './feedback-table.component';
import {severityCounts, severityLabel} from './feedback-severity';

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

describe('FeedbackTableComponent, as a facility page', () => {
  const stored = aFeedback({
    id: 4,
    severity: 'E',
    content: 'Birth date is required',
    raw: 'ERR||PID^1^7|101|E',
    patient: 7,
    vaccinationEvent: 12,
    iis: '3',
    // As stored: an empty padding location, then the one the registry wrote.
    hl7Locations: [
      {segmentId: '', fieldPosition: 0, componentNumber: 0, subComponentNumber: 0, abbreviated: ''} as unknown as Hl7Location,
      {segmentId: 'PID', segmentSequence: 1, fieldPosition: 7, componentNumber: 0, subComponentNumber: 0, abbreviated: 'PID-7'} as Hl7Location,
    ],
  });

  async function render() {
    return renderComponent(FeedbackTableComponent, {
      inputs: {
        feedbacks: [stored],
        references: true,
        details: true,
        tenantId: 1,
        facilityId: 2,
        patients: [aPatient({id: 7, names: [{nameFirst: 'Ada', nameLast: 'Lovelace'}]})],
        registries: [aRegistry({id: 3, name: 'State IIS'})],
      },
    });
  }

  it('names the severity, the patient and the IIS, and shows the location the registry wrote', async () => {
    const h = await render();
    const row = h.component.rows()[0];

    expect([row.severityText, row.severity, row.location, row.patient, row.vaccination, row.iis]).toEqual([
      'Error',
      'danger',
      'PID-7',
      'Ada Lovelace',
      'Immunization #12',
      'State IIS',
    ]);
    expect(h.queryAll('thead th').map((th) => th.textContent?.trim())).toContain('IIS');
    expect(h.query('a.code-doc')?.getAttribute('href')).toBe(FEEDBACK_CODE_DOCUMENTATION);
  });

  it('opens the whole issue with its raw form on a row click', async () => {
    const h = await render();

    h.queryAll<HTMLElement>('tbody tr')[0].click();
    h.detectChanges();

    expect(h.component.selected()).toBe(stored);
    expect(document.body.textContent).toContain('Birth date is required');
    expect(document.querySelector('.p-dialog sui-code-editor')).not.toBeNull();
  });
});

describe('severity', () => {
  it('reads HL7v2 letters and FHIR words alike', () => {
    expect(['E', 'fatal', 'W', 'warning', 'N', 'I', 'information', 'X'].map(severityLabel)).toEqual([
      'Error', 'Error', 'Warning', 'Warning', 'Notice', 'Info', 'Info', 'X',
    ]);
    expect(severityCounts([aFeedback({severity: 'E'}), aFeedback({severity: 'W'}), aFeedback({severity: '?'})])).toEqual({
      error: 1, warning: 1, notice: 0, info: 0, other: 1,
    });
  });

  it('leaves out the empty padding of a stored location', () => {
    expect(hl7LocationDisplay({segmentId: '', fieldPosition: 0} as unknown as Hl7Location)).toBe('');
    expect(hl7LocationDisplay({segmentId: 'RXA', fieldPosition: 5, componentNumber: 0} as Hl7Location)).toBe('RXA-5');
  });
});
