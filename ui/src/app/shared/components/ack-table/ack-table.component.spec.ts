import {anAcknowledgement, aPatient, aVaccinationEvent, renderComponent} from '../../../../testing';
import {AckDisplayComponent} from '../../messaging/ack-display.component';
import {By} from '@angular/platform-browser';
import {Component} from '@angular/core';
import {DashboardPanelComponent} from '../../../features/dashboard/dashboard-panel/dashboard-panel.component';
import {AckTableComponent} from './ack-table.component';

describe('AckTableComponent', () => {
  const patient = aPatient({id: 8, names: [{nameFirst: 'Ada', nameLast: 'Lovelace'}]});
  const acks = [
    anAcknowledgement({
      id: 1,
      messageId: 'MSG-7',
      msa_2: 'AE',
      sender: 'IIS-SANDBOX',
      patient,
      vaccinations: [aVaccinationEvent({vaccine: {vaccineCvxCode: '140', administeredDate: new Date(2026, 7, 9)}})],
      timestamp: new Date(2026, 7, 10, 9, 30),
    }),
    // As the API sends them: the patient and immunizations as ids.
    anAcknowledgement({id: 2, messageId: 'MSG-8', msa_2: 'AA', patient: 12, vaccinations: [31, 32]}),
  ];
  const facilityPatients = [aPatient({id: 12, names: [{nameFirst: 'Grace', nameLast: 'Hopper'}]})];

  async function render() {
    return renderComponent(AckTableComponent, {inputs: {acks, tenantId: 1, facilityId: 2, patients: facilityPatients}});
  }

  it('shows status, message, patient with a link to their page, vaccination and time', async () => {
    const h = await render();
    const [first, second] = h.component.rows();

    expect([first.status, first.messageId, first.patient, first.vaccination]).toEqual([
      'Error — not accepted',
      'MSG-7',
      'Ada Lovelace',
      '140 · Aug 9, 2026',
    ]);
    expect(h.query('a.patient-link')?.getAttribute('href')).toBe('/t/1/f/2/patients/8');
    // A patient sent as an id is named from the facility's patients; immunization ids are counted.
    expect([second.patientId, second.patient, second.vaccination]).toEqual([12, 'Grace Hopper', '2 immunizations']);
    expect(h.queryAll('a.patient-link')[1]?.getAttribute('href')).toBe('/t/1/f/2/patients/12');
  });

  it('searches the whole acknowledgement and what the row shows', async () => {
    const h = await render();
    const text = h.component.rows()[0].searchText;

    expect(text).toContain('IIS-SANDBOX');
    expect(text).toContain('Error — not accepted');
    expect(text).toContain('Aug 9, 2026');
    expect(text).toContain('2026-08-10');
  });

  it('opens the acknowledgement in a dialog on a row click', async () => {
    const h = await render();
    h.queryAll<HTMLElement>('tbody tr')[0].click();
    h.detectChanges();

    expect(h.component.selected()).toBe(acks[0]);
    expect(h.fixture.debugElement.query(By.directive(AckDisplayComponent))).not.toBeNull();
  });

  it("keeps the ACK's issue tables out of a dashboard card's header when the dialog opens", async () => {
    const h = await renderComponent(CardWithAcks);
    h.detectChanges();
    expect(h.queryAll('.panel-header input[type="search"]').length).toBe(1);

    h.queryAll<HTMLElement>('tbody tr')[0].click();
    h.detectChanges();
    await h.fixture.whenStable();
    h.detectChanges();

    expect(h.queryAll('.panel-header input[type="search"]').length).toBe(1);
  });

  it('shows the summary only once there are acknowledgements', async () => {
    const h = await renderComponent(AckTableComponent, {inputs: {acks: [], tenantId: 1, facilityId: 2}});

    expect(h.query('app-summary-bars')).toBeNull();
    expect(h.text('td.empty')).toContain('No acknowledgements yet');
  });
});

@Component({
  imports: [DashboardPanelComponent, AckTableComponent],
  template: `
    <app-dashboard-panel title="Data quality">
      <app-ack-table [acks]="acks" [tenantId]="1" [facilityId]="2" />
    </app-dashboard-panel>
  `,
})
class CardWithAcks {
  readonly acks = [
    anAcknowledgement({
      id: 5,
      msa_2: 'AE',
      sortedResult: {errors: [{id: 1, content: 'Birth date is required'}], warnings: [], notices: [], infos: []},
    }),
  ];
}
