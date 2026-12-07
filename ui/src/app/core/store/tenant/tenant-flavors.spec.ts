import {flavorInName, flavorsInName, nameWithFlavors} from './tenant-flavors';

const KEYS = ['SINGLENAME', 'R4', 'PAINPERDU'];

describe('flavorInName', () => {
  it('finds the key as the whole name or a whole word, in any case, as the backend does', () => {
    for (const name of ['SINGLENAME', 'singlename', 'SingleName Clinic', 'Clinic SINGLENAME', 'A SINGLENAME B', 'SINGLENAME_A', 'a_singlename', 'A_SINGLENAME_B']) {
      expect(flavorInName(name, 'SINGLENAME')).withContext(name).toBeTrue();
    }
  });

  it('does not find it inside a word, nor between mixed separators', () => {
    for (const name of ['SINGLENAMES', 'xsinglename', 'Clinic R45', 'A SINGLENAME_B', 'A_SINGLENAME B', '   ', '', null, undefined]) {
      expect(flavorInName(name, 'SINGLENAME') || flavorInName(name, 'R4')).withContext(String(name)).toBeFalse();
    }
    expect(flavorInName('Clinic', '')).toBeFalse();
  });

  it('lists the keys a name holds, in the order given', () => {
    expect(flavorsInName('r4_Clinic_SINGLENAME', KEYS)).toEqual(['SINGLENAME', 'R4']);
  });
});

describe('nameWithFlavors', () => {
  const check = (name: string, wanted: string[]) => {
    const result = nameWithFlavors(name, wanted, KEYS);
    expect(flavorsInName(result, KEYS).sort()).withContext(`${name} → ${result}`).toEqual([...wanted].sort());
    expect(result).not.toMatch(/\s/);
    return result;
  };

  it('appends a picked flavor, every word joined by underscores', () => {
    expect(check('North Clinic', ['SINGLENAME'])).toBe('North_Clinic_SINGLENAME');
    expect(check('North_Clinic', ['SINGLENAME', 'R4'])).toBe('North_Clinic_SINGLENAME_R4');
    expect(check('  North \t Clinic  ', [])).toBe('North_Clinic');
    expect(check('', ['R4'])).toBe('R4');
  });

  it('takes out an unpicked flavor wherever it is, in any case', () => {
    expect(check('Hospital SINGLENAME', [])).toBe('Hospital');
    expect(check('singlename Hospital', [])).toBe('Hospital');
    expect(check('A_SINGLENAME_B R4', ['R4'])).toBe('A_B_R4');
    expect(check('SINGLENAME', [])).toBe('');
  });

  it('keeps a picked flavor where it is, in its case', () => {
    expect(check('north singlename clinic', ['SINGLENAME', 'R4'])).toBe('north_singlename_clinic_R4');
  });

  it("leaves other words alone, flavors outside the list's keys included", () => {
    expect(check('Clinic R45 Z44 SINGLENAME', [])).toBe('Clinic_R45_Z44');
  });

  it('makes a flavor between mixed separators active', () => {
    // "A SINGLENAME_B": SINGLENAME is not active (space before, underscore after); with underscores only, it is.
    expect(check('A SINGLENAME_B', ['SINGLENAME'])).toBe('A_SINGLENAME_B');
  });
});
