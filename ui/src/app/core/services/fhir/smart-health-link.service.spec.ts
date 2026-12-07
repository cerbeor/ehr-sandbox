import {firstValueFrom} from 'rxjs';
import {createHttpHarness, HttpHarness} from '../../../../testing';
import {SmartHealthLinkService} from './smart-health-link.service';

const LINK = 'https://viewer.example/#shlink:/eyJ1cmwiOiJ4In0';

describe('SmartHealthLinkService', () => {
  let h: HttpHarness<SmartHealthLinkService>;

  beforeEach(() => (h = createHttpHarness(SmartHealthLinkService)));
  afterEach(() => h.verify());

  it('reads a link: POST with the link as the body, passcode and key as parameters', async () => {
    const result = firstValueFrom(h.service.shlinkRead(1, LINK, 'secret', ' {"kty":"EC"} '));
    const request = h.expectOne('POST', '/ehr/tenants/1/$read-sh-link?password=secret&jwk=%7B%22kty%22:%22EC%22%7D');
    expect(request.request.body).toBe(LINK);
    request.flush(['{"credentialSubject":{}}']);

    expect(await result).toEqual(['{"credentialSubject":{}}']);
  });

  it('leaves out an empty passcode and key', async () => {
    const result = firstValueFrom(h.service.importShlink(1, LINK, '', '  '));
    h.expectOne('POST', '/ehr/tenants/1/$import-sh-link').flush({vaccinationEvents: []});

    expect((await result).vaccinationEvents).toEqual([]);
  });

  it("reads a QR code's card under the facility, the card as a text body", async () => {
    const result = firstValueFrom(h.service.qrCodeRead(1, 2, 'shc:/5676'));
    const request = h.expectOne('POST', '/ehr/tenants/1/facilities/2/$qrCodeRead');
    expect(request.request.body).toBe('shc:/5676');
    expect(request.request.headers.get('Content-Type')).toBe('text/plain');
    request.flush('{"credentialSubject":{}}');

    expect(await result).toBe('{"credentialSubject":{}}');
  });

  it("imports for a patient under the patient's path", async () => {
    const result = firstValueFrom(h.service.importShlinkForPatient(1, 2, 3, LINK));
    const request = h.expectOne('POST', '/ehr/tenants/1/facilities/2/patients/3/$import-sh-link');
    expect(request.request.body).toBe(LINK);
    request.flush({patient: {id: -1, names: []}, vaccinationEvents: []});

    expect((await result).patient?.names).toEqual([]);
  });
});
