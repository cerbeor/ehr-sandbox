import {aGroup, aHumanName, aPatient, aRegistry, aVaccinationEvent} from '../../../../testing';
import {clockTime, exchangeSource, exchangeTag, failedStep, fileName, importBlocker, importPhase, MAX_ATTEMPTS, readManifest, recordLabel, relativeTime, urlPath} from './bulk-import-state';

describe('bulk import state', () => {
  it('tells where an import is from the backend status', () => {
    expect(importPhase(null)).toBe('idle');
    expect(importPhase({})).toBe('idle');
    expect(importPhase({status: 'Started', lastAttemptCount: 0})).toBe('running');
    expect(importPhase({status: 'In Progress', lastAttemptCount: 4})).toBe('running');
    expect(importPhase({status: 'In Progress', lastAttemptCount: MAX_ATTEMPTS})).toBe('running');
    expect(importPhase({status: 'failed', lastAttemptCount: 3, error: 'The IIS answered 500'})).toBe('failed');
    expect(importPhase({status: 'Failed', result: '{}'})).toBe('failed');
    expect(importPhase({status: 'cancelled', lastAttemptCount: 2})).toBe('cancelled');
    expect(importPhase({status: 'done', result: '{}'})).toBe('ready');
    expect(importPhase({status: 'whatever', result: '{}'})).toBe('ready');
  });

  it('says where a failed import stopped: at the request when the IIS gave no status url', () => {
    expect(failedStep({status: 'failed'})).toBe(1);
    expect(failedStep(null)).toBe(1);
    expect(failedStep({status: 'failed', checkUrl: 'http://iis/status/1'})).toBe(2);
  });

  it("describes an exchange: who, the IIS's code, the url's path, the time", () => {
    expect(exchangeSource({summary: 'Stopped asking'})).toBe('EHR');
    expect(exchangeSource({method: 'GET'})).toBe('EHR thread');
    expect(exchangeSource({method: 'GET', asked: true})).toBe('You');

    expect(exchangeTag({summary: 'note'})).toEqual({value: 'Note', severity: 'secondary'});
    expect(exchangeTag({method: 'GET', status: 0})).toEqual({value: 'No answer', severity: 'danger'});
    expect(exchangeTag({method: 'GET'})).toEqual({value: 'No answer', severity: 'danger'});
    expect(exchangeTag({method: 'GET', status: 202})).toEqual({value: '202', severity: 'info'});
    expect(exchangeTag({method: 'GET', status: 200})).toEqual({value: '200', severity: 'success'});
    expect(exchangeTag({method: 'GET', status: 404})).toEqual({value: '404', severity: 'danger'});
    expect(exchangeTag({method: 'GET', status: 301})).toEqual({value: '301', severity: 'danger'});

    expect(urlPath('http://iis/fhir/Group/g1/$export?_type=Patient%2CImmunization')).toBe('/fhir/Group/g1/$export?_type=Patient,Immunization');
    expect(urlPath('not a url')).toBe('not a url');
    expect(urlPath(undefined)).toBe('');

    expect(clockTime(new Date(2026, 11, 9, 14, 3, 7).getTime())).toMatch(/03:07/);
    expect(clockTime(undefined)).toBe('');
  });

  it('reads a manifest without trusting it: files, error files, export time', () => {
    const manifest = JSON.stringify({
      transactionTime: '2026-12-09T10:00:00Z',
      output: [{type: 'Patient', url: 'http://iis/bulk/Patient.ndjson', count: 2}, {type: 'Immunization'}, 'junk', null],
      error: [{type: 'OperationOutcome', url: 'http://iis/bulk/errors.ndjson'}],
    });

    expect(readManifest(manifest)).toEqual({
      transactionTime: '2026-12-09T10:00:00Z',
      files: [{type: 'Patient', url: 'http://iis/bulk/Patient.ndjson', count: 2}],
      errors: [{type: 'OperationOutcome', url: 'http://iis/bulk/errors.ndjson', count: undefined}],
    });
    expect(readManifest('{"output": "nope", "transactionTime": 3}')).toEqual({transactionTime: undefined, files: [], errors: []});
    expect(readManifest('not json')).toBeNull();
    expect(readManifest('42')).toBeNull();
    expect(readManifest(undefined)).toBeNull();
  });

  it("names a file after its url's end", () => {
    expect(fileName('http://iis/bulk/Patient.ndjson?x=1')).toBe('Patient.ndjson');
    expect(fileName('http://iis/bulk/123/')).toBe('123');
    expect(fileName('')).toBe('');
  });

  it('says how long ago, coarser as time goes', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    expect(relativeTime(now - 2000, now)).toBe('just now');
    expect(relativeTime(now - 12_000, now)).toBe('12 s ago');
    expect(relativeTime(now - 3 * 60_000, now)).toBe('3 min ago');
    expect(relativeTime('2026-12-09T10:00:00Z', now)).toBe('2 h ago');
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe(new Date(now - 3 * 86_400_000).toLocaleDateString());
    expect(relativeTime(now + 10_000, now)).toBe('just now');
    expect(relativeTime(undefined, now)).toBe('');
    expect(relativeTime('not a date', now)).toBe('');
  });

  it('blocks an import for a group without IIS, or that its IIS gave no identifier', () => {
    expect(importBlocker(undefined)).toBeNull();
    expect(importBlocker(aGroup({immunizationRegistry: undefined}))).toContain('not linked to an IIS');
    expect(importBlocker(aGroup({immunizationRegistry: aRegistry(), identifiers: []}))).toContain('no identifier');
    expect(importBlocker(aGroup({immunizationRegistry: aRegistry(), identifiers: [{system: 's', value: 'g1'}]}))).toBeNull();
  });

  it('labels a previewed patient or immunization', () => {
    expect(recordLabel(aPatient({names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], birthDate: '2015-01-01T12:00:00Z' as never}))).toBe(
      'Ada Lovelace · 2015-01-01',
    );
    expect(recordLabel(aPatient({names: [], birthDate: undefined}))).toBe('Patient');
    const shot = aVaccinationEvent();
    shot.vaccine = {...shot.vaccine, vaccineCvxCode: '08', administeredDate: '2024-06-01T00:00:00Z' as never};
    expect(recordLabel(shot)).toBe('CVX 08 · 2024-06-01');
    shot.vaccine = {...shot.vaccine, vaccineCvxCode: '', administeredDate: undefined};
    expect(recordLabel(shot)).toBe('Immunization');
  });
});
