import {aRegistry} from '../../../testing';
import {
  authMethodTag,
  formatHeaders,
  parseHeaders,
  registryAuthMethod,
  registryHost,
  registryProtocols,
} from './registry-summary';

describe('registry summary', () => {
  describe('registryAuthMethod', () => {
    it('is Basic when a username is saved, whatever the password', () => {
      expect(registryAuthMethod({iisUsername: 'ehr', iisPassword: 'secret'})).toBe('basic');
      expect(registryAuthMethod({iisUsername: 'ehr', iisPassword: ''})).toBe('basic');
    });

    it('is a token when only a password is saved', () => {
      expect(registryAuthMethod({iisUsername: '', iisPassword: 'a.jwt'})).toBe('token');
      expect(registryAuthMethod({iisPassword: 'a.jwt'})).toBe('token');
    });

    it('is None when neither is saved, blanks included', () => {
      expect(registryAuthMethod({})).toBe('none');
      expect(registryAuthMethod({iisUsername: '  ', iisPassword: ' '})).toBe('none');
    });

    it('has a short tag per method', () => {
      expect(authMethodTag('basic').tag).toBe('Basic');
      expect(authMethodTag('token').tag).toBe('Token');
      expect(authMethodTag('none').tag).toBe('No auth');
    });
  });

  describe('registryProtocols', () => {
    it('lists a protocol per url filled in', () => {
      expect(registryProtocols(aRegistry({iisFhirMessagingUrl: 'http://iis/msg'}))).toEqual(['FHIR', 'Messaging', 'HL7v2']);
    });

    it('lists nothing without urls', () => {
      expect(registryProtocols({iisFhirUrl: ' ', iisHl7Url: ''})).toEqual([]);
    });
  });

  describe('registryHost', () => {
    it('keeps the host and port of the first url', () => {
      expect(registryHost({iisFhirUrl: 'https://iis.example.org:8443/fhir', iisHl7Url: 'http://other/soap'})).toBe('iis.example.org:8443');
      expect(registryHost({iisHl7Url: 'http://localhost:8082/iis/soap'})).toBe('localhost:8082');
    });

    it('shows a url that does not parse as typed', () => {
      expect(registryHost({iisFhirUrl: 'not a url'})).toBe('not a url');
    });

    it('is empty without urls', () => {
      expect(registryHost({})).toBe('');
    });
  });

  describe('headers', () => {
    it('reads one header per line, keeping colons in the value', () => {
      expect(parseHeaders('X-Api-Key: abc\r\n\n Referer : http://ehr:8080/x\nNoValue')).toEqual([
        {name: 'X-Api-Key', value: 'abc'},
        {name: 'Referer', value: 'http://ehr:8080/x'},
        {name: 'NoValue', value: ''},
      ]);
    });

    it('skips lines without a name, as the backend does', () => {
      expect(parseHeaders(': orphan')).toEqual([]);
      expect(parseHeaders(null)).toEqual([]);
    });

    it('writes rows back, dropping the unnamed ones', () => {
      expect(formatHeaders([{name: ' A ', value: ' 1 '}, {name: '', value: 'lost'}, {name: 'B', value: 'x:y'}])).toBe('A: 1\nB: x:y');
    });

    it('round-trips', () => {
      const text = 'A: 1\nB: http://x:1/y';
      expect(formatHeaders(parseHeaders(text))).toBe(text);
    });
  });
});
