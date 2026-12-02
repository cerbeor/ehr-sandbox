import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {FhirRestClientComponent} from '@cerbeor/sandbox-ui/fhir';
import {
  R4_BROKEN_BODY_OUTCOME,
  R4_CAPABILITY_STATEMENT,
  R4_UNKNOWN_TYPE_OUTCOME,
  R5_TRUNCATED_READ,
  renderComponent,
} from '../../../testing';
import {FhirServerComponent} from './fhir-server.component';

describe('FhirServerComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("points the client at the facility's R5 server, then R4", async () => {
    const h = await renderComponent(FhirServerComponent, {state: {route: {tenantId: 1, facilityId: 2}}});
    const http = TestBed.inject(HttpTestingController);

    http.expectOne('/ehr/fhir/R5/2/metadata').flush('{}');
    expect(h.query('sui-fhir-rest-client')).not.toBeNull();

    h.component.version.set('R4');
    h.detectChanges();
    http.expectOne('/ehr/fhir/R4/2/metadata').flush('{}');
    expect(h.component.baseUrl()).toBe('/ehr/fhir/R4/2');
  });

  it('waits for a facility', async () => {
    const h = await renderComponent(FhirServerComponent, {state: {route: {tenantId: 1}}});

    expect(h.query('sui-fhir-rest-client')).toBeNull();
  });
});

/** Replays answers recorded from the real EHR FHIR server (see testing/fhir-server-samples.ts). */
describe('FhirServerComponent against recorded server answers', () => {
  const BASE = '/ehr/fhir/R4/3';

  async function render() {
    const h = await renderComponent(FhirServerComponent, {state: {route: {tenantId: 3, facilityId: 3}}});
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/ehr/fhir/R5/3/metadata').flush('{}');
    h.component.version.set('R4');
    h.detectChanges();
    http.expectOne(`${BASE}/metadata`).flush(JSON.stringify(R4_CAPABILITY_STATEMENT));
    h.detectChanges();
    const client = h.fixture.debugElement.query(By.directive(FhirRestClientComponent))
      .componentInstance as FhirRestClientComponent;
    return {...h, http, client};
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("suggests the R4 server's resource types", async () => {
    const h = await render();

    expect(h.client.resourceTypes()).toEqual([
      'Group',
      'Immunization',
      'ImmunizationRecommendation',
      'OperationDefinition',
      'OperationOutcome',
      'Patient',
    ]);
  });

  it('sends a malformed body unchanged and shows the server rejecting it', async () => {
    const h = await render();
    h.client.operation.set('create');
    h.client.body.set('{ "broken": ');

    h.client.send();
    const req = h.http.expectOne(`${BASE}/Patient`);
    expect(req.request.body).toBe('{ "broken": ');
    req.flush(R4_BROKEN_BODY_OUTCOME, {status: 400, statusText: 'Bad Request'});
    h.detectChanges();

    expect(h.text('p-tag')).toBe('400 Bad Request');
    expect(h.client.response()?.body).toContain('HAPI-1861: Failed to parse JSON encoded FHIR content');
  });

  it('sends an unknown resource type to the server', async () => {
    const h = await render();
    h.client.resourceType.set('NotAType');
    h.client.resourceId.set('1');

    h.client.send();
    h.http.expectOne(`${BASE}/NotAType/1`).flush(R4_UNKNOWN_TYPE_OUTCOME, {status: 404, statusText: 'Not Found'});
    h.detectChanges();

    expect(h.text('p-tag')).toBe('404 Not Found');
    expect(h.client.response()?.body).toContain("Unknown resource type 'NotAType'");
  });

  it('shows a create answer with its Location and no body', async () => {
    const h = await render();
    h.client.operation.set('create');
    h.client.body.set('{"resourceType":"Patient","name":[{"family":"Check"}]}');

    h.client.send();
    h.http.expectOne(`${BASE}/Patient`).flush('', {
      status: 201,
      statusText: 'Created',
      headers: {Location: 'http://localhost:8081/ehr/fhir/R4/3/Patient/7'},
    });
    h.detectChanges();

    expect(h.text('p-tag')).toBe('201 Created');
    expect(h.text('.location')).toBe('http://localhost:8081/ehr/fhir/R4/3/Patient/7');
    expect(h.text('.empty')).toBe('No body.');
  });

  it('shows a truncated R5 body as served, not as an error', async () => {
    const h = await render();
    h.client.resourceId.set('8');

    h.client.send();
    h.http.expectOne(`${BASE}/Patient/8`).flush(R5_TRUNCATED_READ, {status: 200, statusText: 'OK'});
    h.detectChanges();

    expect(h.text('p-tag')).toBe('200 OK');
    expect(h.client.response()?.body).toBe('{"resourceType":"Patient"{"resourceType":"OperationOutcome"');
  });
});
