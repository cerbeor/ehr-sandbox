import {aVaccinationEvent} from '../../../../testing';
import {differenceNotes, vaccinationDifferences} from './vaccination-compare';

describe('vaccinationDifferences', () => {
  const local = aVaccinationEvent({
    id: 7,
    primarySource: true,
    administeringClinician: {id: 1, nameFirst: 'Ann', nameLast: 'Lee'},
    vaccine: {
      id: 70,
      administeredDate: '2025-10-01' as never,
      vaccineCvxCode: '140',
      lotNumber: 'LOT-1',
      createdDate: '2025-10-02T10:00:00Z' as never,
      administeredAmount: '',
    },
  });

  it('finds none in the same immunization: ids, record nature, update dates and empty values left out', () => {
    const received = aVaccinationEvent({
      primarySource: false,
      administeringClinician: {nameFirst: 'Ann', nameLast: 'Lee'},
      vaccine: {administeredDate: '2025-10-01T00:00:00' as never, vaccineCvxCode: '140', lotNumber: ' LOT-1 '},
    });
    // The fixture's other vaccine fields are the same on both sides.
    received.vaccine = {...local.vaccine, ...received.vaccine, id: undefined, createdDate: undefined};

    expect(vaccinationDifferences(local, received)).toEqual([]);
  });

  it('does not count the information source: an EHR and an IIS report the same immunization differently', () => {
    const received = {...local, vaccine: {...local.vaccine, informationSource: '01'}};
    const own = {...local, vaccine: {...local.vaccine, informationSource: '00'}};

    expect(vaccinationDifferences(own, received)).toEqual([]);
  });

  it('lists the fields that differ, as the form names them', () => {
    const received = {
      ...local,
      administeringClinician: {nameFirst: 'Bob', nameLast: 'Ray'},
      vaccine: {...local.vaccine, administeredDate: '2025-10-03' as never, lotNumber: 'LOT-2', administeredAmount: '0.5'},
    };
    const differences = vaccinationDifferences(local, received);

    expect(differences.map((d) => [d.label, d.local, d.received])).toEqual([
      ['Administered', '2025-10-01', '2025-10-03'],
      ['Amount administered (mL)', '', '0.5'],
      ['Lot number', 'LOT-1', 'LOT-2'],
      ['Administering', 'Ann Lee', 'Bob Ray'],
    ]);
    expect(differenceNotes(differences)['lotNumber']).toEqual(['Local record: LOT-1']);
    expect(differenceNotes(differences)['administeredAmount']).toEqual(['Local record: (empty)']);
  });

  it('reads a missing vaccine as empty', () => {
    const differences = vaccinationDifferences(local, {vaccine: undefined} as never);
    expect(differences.find((d) => d.field === 'vaccineCvxCode')).toEqual(
      jasmine.objectContaining({local: '140', received: ''}),
    );
  });

  it('shows an unreadable date as typed', () => {
    const differences = vaccinationDifferences(local, {...local, vaccine: {...local.vaccine, administeredDate: 'soon' as never}});
    expect(differences[0]).toEqual(jasmine.objectContaining({field: 'administeredDate', received: 'soon'}));
  });
});
