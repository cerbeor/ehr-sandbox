import {firstValueFrom} from 'rxjs';
import {
  createHttpHarness,
  HttpHarness,
  PATIENT_RESOURCE,
  READ_IIS_DOWN_ERROR,
  SEND_BROKEN_BODY_ERROR,
} from '../../../../testing';
import {
  FhirClientService,
  fhirReadRoute,
  FhirSendOperation,
  fhirSendRoute,
  readEhrFhirOutcome,
} from './fhir-client.service';

const IDS = {tenantId: 1, facilityId: 2, patientId: 3, vaccinationId: 4};
const FACILITY = '/tenants/1/facilities/2';
const PATIENT = `${FACILITY}/patients/3`;
const VACCINATION = `${PATIENT}/vaccinations/4`;

describe('fhirSendRoute', () => {
  const route = (resourceType: string, operation: FhirSendOperation, ids: object = IDS) =>
    fhirSendRoute({...IDS, ...ids, resourceType, operation});

  it("sends a Patient or Immunization to its local record's endpoint", () => {
    expect(route('Patient', 'UpdateOrCreate')).toEqual({method: 'PUT', path: `${PATIENT}/fhir-client`});
    expect(route('Patient', 'Create')).toEqual({method: 'POST', path: `${PATIENT}/fhir-client`});
    expect(route('Immunization', 'UpdateOrCreate')).toEqual({method: 'PUT', path: `${VACCINATION}/fhir-client`});
    expect(route('Immunization', 'Create')).toEqual({method: 'POST', path: `${VACCINATION}/fhir-client`});
    expect(route('Patient', '$match')).toEqual({method: 'POST', path: `${PATIENT}/fhir-client/$match`});
    expect(route('Immunization', '$match')).toEqual({method: 'POST', path: `${VACCINATION}/fhir-client/$match`});
  });

  it('creates any other type through the facility, and posts transactions there', () => {
    for (const operation of ['UpdateOrCreate', 'Create'] as const) {
      expect(route('Bundle', operation)).toEqual({method: 'POST', path: `${FACILITY}/fhir-client`});
      expect(route('NotAType', operation)).toEqual({method: 'POST', path: `${FACILITY}/fhir-client`});
    }
    expect(route('Immunization', 'Create', {vaccinationId: undefined})).toEqual({
      method: 'POST',
      path: `${FACILITY}/fhir-client`,
    });
    expect(route('Patient', '$transaction')).toEqual({method: 'POST', path: `${FACILITY}/fhir-client/$transaction`});
  });

  it('cannot $match without a local record', () => {
    expect('error' in route('Bundle', '$match')).toBeTrue();
    expect('error' in route('Patient', '$match', {patientId: undefined})).toBeTrue();
  });
});

describe('fhirReadRoute', () => {
  const read = (resourceType: string, id: string) => fhirReadRoute({tenantId: 1, registryId: 9, resourceType, id});

  it('reads by id, searches by system|value, and reads metadata from the registry', () => {
    expect(read('Patient', '12')).toEqual({method: 'GET', path: '/tenants/1/fhir-client/Patient/12'});
    expect(read('Patient', 'urn:mrn|A|B')).toEqual({
      method: 'POST',
      path: '/tenants/1/fhir-client/Patient/search',
      body: {system: 'urn:mrn', value: 'A|B'},
    });
    expect(read('metadata', '')).toEqual({method: 'GET', path: '/registry/9/metadata'});
  });

  it('keeps whatever was typed', () => {
    expect(read('NotAType', '1/$everything')).toEqual({method: 'GET', path: '/tenants/1/fhir-client/NotAType/1/$everything'});
    expect(read('Patient', '')).toEqual({method: 'GET', path: '/tenants/1/fhir-client/Patient/'});
  });
});

describe('readEhrFhirOutcome', () => {
  it("reads the backend's summary", () => {
    expect(readEhrFhirOutcome('{"created":true,"id":"55","operationOutcome":"","errorMessage":""}')).toEqual({
      created: true,
      id: '55',
      operationOutcome: '',
      errorMessage: '',
    });
  });

  it('gives undefined for anything else, without throwing', () => {
    for (const body of ['', 'HAPI-2330: null', '[]', 'null', '{"resourceType":"OperationOutcome"}', '{"id":5}']) {
      expect(readEhrFhirOutcome(body)).withContext(body).toBeUndefined();
    }
  });
});

describe('FhirClientService', () => {
  let h: HttpHarness<FhirClientService>;

  beforeEach(() => {
    h = createHttpHarness(FhirClientService);
  });

  afterEach(() => h.verify());

  it('sends the resource text unchanged to the registry, and returns the raw answer', async () => {
    const result = firstValueFrom(
      h.service.send({...IDS, resourceType: 'Patient', operation: 'UpdateOrCreate', resource: PATIENT_RESOURCE, registryId: 3}),
    );

    const req = h.expectOne('PUT', `/ehr${PATIENT}/fhir-client?registryId=3`);
    expect(req.request.body).toBe(PATIENT_RESOURCE);
    req.flush('{"created":false,"id":"88"}', {status: 200, statusText: 'OK'});

    expect(await result).toEqual({
      ok: true,
      status: 200,
      statusText: 'OK',
      contentType: null,
      location: null,
      body: '{"created":false,"id":"88"}',
    });
  });

  it('sends a malformed body and gives the backend error as a response', async () => {
    const result = firstValueFrom(
      h.service.send({...IDS, resourceType: 'Patient', operation: 'Create', resource: '{ "broken": ', registryId: 3}),
    );

    const req = h.expectOne('POST', `/ehr${PATIENT}/fhir-client?registryId=3`);
    expect(req.request.body).toBe('{ "broken": ');
    req.flush(SEND_BROKEN_BODY_ERROR, {status: 500, statusText: 'Internal Server Error'});

    const response = await result;
    expect(response.ok).toBeFalse();
    expect(response.status).toBe(500);
    expect(response.body).toContain('HAPI-1861');
  });

  it('answers a route it cannot build without calling the backend', async () => {
    const response = await firstValueFrom(
      h.service.send({...IDS, resourceType: 'Bundle', operation: '$match', resource: '{}', registryId: 3}),
    );

    expect(response.ok).toBeFalse();
    expect(response.statusText).toBe('Not sent');
    expect(response.body).toContain('$match');
  });

  it('reads by id and searches by identifier', async () => {
    const read = firstValueFrom(h.service.read({tenantId: 1, registryId: 3, resourceType: 'Patient', id: '1'}));
    h.expectOne('GET', '/ehr/tenants/1/fhir-client/Patient/1?registryId=3').flush(READ_IIS_DOWN_ERROR, {
      status: 500,
      statusText: 'Internal Server Error',
    });
    expect((await read).body).toContain('HttpHostConnectException');

    const search = firstValueFrom(h.service.read({tenantId: 1, registryId: 3, resourceType: 'Patient', id: 'urn:mrn|M1'}));
    const req = h.expectOne('POST', '/ehr/tenants/1/fhir-client/Patient/search?registryId=3');
    expect(req.request.body).toEqual({system: 'urn:mrn', value: 'M1'});
    req.flush('{"resourceType":"Bundle"}');
    expect((await search).ok).toBeTrue();
  });
});
