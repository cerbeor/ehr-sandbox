import {aHumanName, aPatient} from '../../../testing';
import {EhrPatient} from '../../core/models';
import {patientMatch} from './patient-match';

describe('patientMatch', () => {
  const received: EhrPatient = aPatient({
    id: undefined,
    birthDate: '2022-11-26T12:00:00.000+00:00' as never,
    names: [aHumanName({nameFirst: 'TegwenAIRA', nameLast: 'FremontAIRA'})],
    identifiers: [{system: 'AIRA-TEST', value: 'C28N1', type: 'MR'}],
  });

  it('matches on an identifier with the same value and system', () => {
    const local = aPatient({names: [aHumanName({nameFirst: 'Other', nameLast: 'Person'})], identifiers: [{system: 'aira-test', value: ' c28n1 ', type: 'MR'}]});

    expect(patientMatch(received, local)).toBe('identifier');
  });

  it('matches an identifier when one side names no system, not when the systems differ', () => {
    const unnamed = aPatient({names: [], identifiers: [{value: 'C28N1'}]});
    const elsewhere = aPatient({names: [], identifiers: [{system: 'OTHER', value: 'C28N1'}]});

    expect(patientMatch(received, unnamed)).toBe('identifier');
    expect(patientMatch(received, elsewhere)).toBeNull();
  });

  it('matches on the same first name, last name and birth day, whatever the time of day', () => {
    const local = aPatient({
      birthDate: '2022-11-26' as never,
      names: [aHumanName({nameFirst: 'tegwenaira', nameLast: 'FREMONTAIRA'})],
      identifiers: [],
    });

    expect(patientMatch(received, local)).toBe('demographics');
  });

  it('does not match on a name alone, a birth date alone, or empty values', () => {
    const sameName = aPatient({birthDate: '2020-01-01' as never, names: received.names, identifiers: []});
    const sameBirth = aPatient({birthDate: '2022-11-26' as never, names: [aHumanName({nameFirst: 'Ann', nameLast: 'Lee'})], identifiers: []});
    const blank = aPatient({birthDate: undefined, names: [aHumanName({nameFirst: '', nameLast: ''})], identifiers: [{value: ' '}]});

    expect(patientMatch(received, sameName)).toBeNull();
    expect(patientMatch(received, sameBirth)).toBeNull();
    expect(patientMatch({...received, identifiers: [{value: ''}], birthDate: undefined}, blank)).toBeNull();
  });
});
