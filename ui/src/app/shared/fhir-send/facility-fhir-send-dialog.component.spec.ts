import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {aRegistry, renderComponent} from '../../../testing';
import {adapter as registryAdapter, initialState as registryInitial} from '../../core/store/registry/registry.reducer';
import {
  FacilityFhirSendDialogComponent,
  FacilityFhirSendTarget,
  facilityFhirSendTitle,
} from './facility-fhir-send-dialog.component';
import {FhirGetComponent} from './fhir-get.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';

const FACILITY = '/ehr/tenants/1/facilities/2';
// Recorded from the backend (GET …/facilities/{id}/resource).
const ORGANIZATION =
  '{\n  "resourceType": "Organization",\n  "identifier": [ {\n    "system": "ehr-sandbox/facility",\n    "value": "2"\n  } ],\n  "name": "North Clinic"\n}';
const BUNDLE = '{"resourceType":"Bundle","type":"transaction","entry":[]}';

async function render(mode: FacilityFhirSendTarget['mode']) {
  const h = await renderComponent(FacilityFhirSendDialogComponent, {
    inputs: {target: {tenantId: 1, facilityId: 2, mode}},
    state: {registry: {...registryAdapter.setAll([aRegistry({id: 9, name: 'Local IIS'})], registryInitial), selectedId: 9}},
  });
  const http = TestBed.inject(HttpTestingController);
  const posts = () =>
    h.fixture.debugElement.queryAll(By.directive(FhirPostComponent)).map((d) => d.componentInstance as FhirPostComponent);
  const gets = () =>
    h.fixture.debugElement.queryAll(By.directive(FhirGetComponent)).map((d) => d.componentInstance as FhirGetComponent);
  return {...h, http, posts, gets};
}

describe('facilityFhirSendTitle', () => {
  it('titles each mode', () => {
    expect(facilityFhirSendTitle({tenantId: 1, facilityId: 2, mode: 'organization'})).toContain('Organization');
    expect(facilityFhirSendTitle({tenantId: 1, facilityId: 2, mode: 'bundle'})).toContain('bundle');
  });
});

describe('FacilityFhirSendDialogComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sends the facility as an Organization, as edited, then reads it back by the id the IIS gave', async () => {
    const h = await render('organization');
    const sent: FhirSentEvent[] = [];
    h.component.sent.subscribe((event) => sent.push(event));
    h.http.expectOne(`${FACILITY}/resource`).flush(ORGANIZATION);
    h.detectChanges();

    const [post] = h.posts();
    expect(h.posts().length).toBe(1);
    expect(post.body()).toBe(ORGANIZATION);
    expect(h.text('.url')).toBe('POST /tenants/1/facilities/2/fhir-client');

    // Sent as typed, even when it is not valid FHIR.
    post.body.set('{"resourceType":"Organization","name":42');
    post.send();
    const req = h.http.expectOne(`${FACILITY}/fhir-client?registryId=9`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe('{"resourceType":"Organization","name":42');
    req.flush(JSON.stringify({id: 'org-77'}));
    h.detectChanges();

    expect(sent.length).toBe(1);
    expect(h.gets().length).toBe(1);
    expect(h.gets()[0].resourceId()).toBe('org-77');
  });

  it("sends the facility's export bundle as a transaction", async () => {
    const h = await render('bundle');
    h.http.expectOne(`${FACILITY}/bundle`).flush(BUNDLE);
    h.detectChanges();

    const [post] = h.posts();
    expect(post.body()).toBe(BUNDLE);
    expect(h.text('.url')).toBe('POST /tenants/1/facilities/2/fhir-client/$transaction');
    expect(h.gets().length).toBe(0);

    post.send();
    const req = h.http.expectOne(`${FACILITY}/fhir-client/$transaction?registryId=9`);
    expect(req.request.body).toBe(BUNDLE);
    req.flush('{}');
  });

  it('shows why the resource could not be loaded', async () => {
    const h = await render('bundle');
    h.http.expectOne(`${FACILITY}/bundle`).flush('HAPI-2330: null', {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(h.posts()[0].loadError()).toBeTruthy();
  });
});
