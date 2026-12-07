import {tenantLabel} from './tenant-label';

describe('tenantLabel', () => {
  it('shows the alias when there is one', () => {
    expect(tenantLabel({id: 1, nameDisplay: 'North_Clinic_SINGLENAME', alias: 'North'})).toBe('North');
    expect(tenantLabel({id: 1, nameDisplay: 'North_Clinic', alias: '  North  '})).toBe('North');
  });

  it('falls back to the name when the alias is blank, then to the id', () => {
    expect(tenantLabel({id: 1, nameDisplay: 'North_Clinic', alias: '   '})).toBe('North_Clinic');
    expect(tenantLabel({id: 1, nameDisplay: 'North_Clinic'})).toBe('North_Clinic');
    expect(tenantLabel({id: 7, nameDisplay: '', alias: ''})).toBe('Tenant 7');
    expect(tenantLabel(undefined)).toBe('');
  });
});
