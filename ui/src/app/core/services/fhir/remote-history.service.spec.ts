import {firstValueFrom} from 'rxjs';
import {createHttpHarness, HttpHarness} from '../../../../testing';
import {RemoteHistoryService} from './remote-history.service';

describe('RemoteHistoryService', () => {
  let h: HttpHarness<RemoteHistoryService>;

  beforeEach(() => (h = createHttpHarness(RemoteHistoryService)));
  afterEach(() => h.verify());

  it("fetches a patient's history from an IIS, as the old UI did", async () => {
    const result = firstValueFrom(h.service.fetchFromIis(1, 2, 3, 4));
    h.expectOne('GET', '/ehr/tenants/1/facilities/2/patients/3/fhir-client/$fetchAndLoad?registryId=4').flush([
      {vaccine: {vaccineCvxCode: '140'}},
    ]);

    expect((await result)[0].vaccine.vaccineCvxCode).toBe('140');
  });
});
