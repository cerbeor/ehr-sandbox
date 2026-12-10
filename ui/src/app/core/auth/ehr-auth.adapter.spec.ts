import {HttpRequest} from '@angular/common/http';
import {isSilentError} from './ehr-auth.adapter';

describe('isSilentError', () => {
  const get = (url: string) => new HttpRequest('GET', url);

  for (const url of [
    '/ehr/registry/1/$auth',
    '/ehr/registry/12/$connectivity',
    '/ehr/registry/3/metadata?x=1',
    '/ehr/tenants/1/facilities/2/groups/3/$add?patientId=4',
    '/ehr/tenants/1/$read-sh-link?password=x',
    '/ehr/tenants/1/$import-sh-link',
    '/ehr/tenants/1/facilities/2/patients/3/$import-sh-link',
    '/ehr/tenants/1/facilities/2/patients/3/fhir-client/$fetchAndLoad?registryId=4',
    '/ehr/tenants/1/facilities/2/$qrCodeRead',
  ]) {
    it(`leaves ${url} to the page that called it`, () => {
      expect(isSilentError(get(url))).toBeTrue();
    });
  }

  it('leaves deleting a registry to the settings page, but not reading one', () => {
    expect(isSilentError(new HttpRequest('DELETE', '/ehr/registry/3'))).toBeTrue();
    expect(isSilentError(get('/ehr/registry/3'))).toBeFalse();
    expect(isSilentError(new HttpRequest('DELETE', '/ehr/tenants/1/facilities/2/patients/3/acks'))).toBeFalse();
  });

  it('reports every other failure', () => {
    expect(isSilentError(get('/ehr/tenants/1/facilities'))).toBeFalse();
    expect(isSilentError(get('/ehr/tenants/1/fhir-client'))).toBeFalse();
    expect(isSilentError(get('/ehr/tenants/1/facilities/2/groups/3/$remove'))).toBeFalse();
  });
});
