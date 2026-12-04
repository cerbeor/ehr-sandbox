import {dateSearchText, recordSearchText} from './search-text';

describe('recordSearchText', () => {
  it('gathers every value of the record, nested ones included, without the keys', () => {
    const text = recordSearchText({
      id: 4,
      vaccine: {vaccineCvxCode: '140', lotNumber: 'LOT-A', informationSource: '00', deleted: false},
      enteringClinician: {nameFirst: 'Grace', nameLast: 'Hopper'},
      list: [{value: 'x1'}, ' ', null],
    });
    expect(text).toBe('4 140 LOT-A 00 Grace Hopper x1');
    expect(text).not.toContain('lotNumber');
  });

  it('adds what the row shows beside the record', () => {
    expect(recordSearchText({a: 'b'}, 'Influenza, seasonal', undefined, 'Aug 9, 2026')).toBe('b Influenza, seasonal Aug 9, 2026');
  });

  it('survives a record that points back to itself', () => {
    const record: Record<string, unknown> = {name: 'loop'};
    record['self'] = record;
    expect(recordSearchText(record)).toBe('loop');
  });
});

describe('dateSearchText', () => {
  it('gives the date as the table shows it and as ISO', () => {
    expect(dateSearchText(new Date(2026, 7, 9), 'mediumDate', 'en-US')).toBe('Aug 9, 2026 2026-08-09');
  });

  it('gives nothing without a date', () => {
    expect(dateSearchText(undefined, 'mediumDate', 'en-US')).toBeUndefined();
  });
});
