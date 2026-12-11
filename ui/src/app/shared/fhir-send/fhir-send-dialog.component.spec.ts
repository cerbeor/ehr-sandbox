import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {
  aRegistry,
  IPS_WITHOUT_MRN_ERROR,
  PATIENT_RESOURCE,
  renderComponent,
  SEND_IIS_DOWN_ERROR,
} from '../../../testing';
import {adapter as registryAdapter, initialState as registryInitial} from '../../core/store/registry/registry.reducer';
import {FhirGetComponent} from './fhir-get.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import {FhirQrCodeComponent} from './fhir-qr-code.component';
import {FhirSendDialogComponent, FhirSendTarget} from './fhir-send-dialog.component';

const PATIENT = '/ehr/tenants/1/facilities/2/patients/3';

async function render(target: Partial<FhirSendTarget> = {}, selectedId: number | null = 9) {
  const h = await renderComponent(FhirSendDialogComponent, {
    inputs: {target: {tenantId: 1, facilityId: 2, patientId: 3, mode: 'resource', ...target}},
    state: {
      registry: {
        ...registryAdapter.setAll([aRegistry({id: 9, name: 'Local IIS'})], registryInitial),
        selectedId,
      },
    },
  });
  const http = TestBed.inject(HttpTestingController);
  const posts = () =>
    h.fixture.debugElement.queryAll(By.directive(FhirPostComponent)).map((d) => d.componentInstance as FhirPostComponent);
  const gets = () =>
    h.fixture.debugElement.queryAll(By.directive(FhirGetComponent)).map((d) => d.componentInstance as FhirGetComponent);
  return {...h, http, posts, gets};
}

describe('FhirSendDialogComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("loads the patient's resource and sends it, as edited, to the current IIS", async () => {
    const h = await render();
    const sent: FhirSentEvent[] = [];
    h.component.sent.subscribe((event) => sent.push(event));
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.detectChanges();

    const [patient] = h.posts();
    expect(h.posts().length).toBe(1);
    expect(patient.body()).toBe(PATIENT_RESOURCE);
    expect(h.text('.url')).toBe('PUT /tenants/1/facilities/2/patients/3/fhir-client');

    patient.body.set('{ "resourceType": "Patient", "birthDate": "not-a-date" ');
    patient.send();
    const req = h.http.expectOne(`${PATIENT}/fhir-client?registryId=9`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toBe('{ "resourceType": "Patient", "birthDate": "not-a-date" ');
    req.flush(SEND_IIS_DOWN_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(h.text('app-fhir-response p-tag')).toBe('500 Internal Server Error');
    expect(patient.response()?.body).toBe('HAPI-2330: null');
    expect(sent.map((e) => [e.resourceType, e.response.status])).toEqual([['Patient', 500]]);
  });

  it('sends the patient and the immunization side by side, then reads them back by their registry ids', async () => {
    const h = await render({vaccinationId: 4});
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.http.expectOne(`${PATIENT}/vaccinations/4/resource`).flush('{"resourceType":"Immunization"}');
    h.detectChanges();

    const [, immunization] = h.posts();
    expect(h.posts().map((p) => p.resourceType())).toEqual(['Patient', 'Immunization']);
    expect(immunization.body()).toBe('{"resourceType":"Immunization"}');

    immunization.send();
    h.http
      .expectOne(`${PATIENT}/vaccinations/4/fhir-client?registryId=9`)
      .flush('{"created":true,"id":"55","operationOutcome":"","errorMessage":""}');
    h.detectChanges();

    expect(h.text('.stored')).toBe('Created as 55');
    expect(h.component.registryIds()).toEqual({Immunization: '55'});
    expect(h.gets().map((g) => [g.resourceType(), g.resourceId()])).toEqual([
      ['Patient', ''],
      ['Immunization', '55'],
    ]);
  });

  it("shows why the IPS bundle could not be built, and still lets one be typed and sent", async () => {
    const h = await render({mode: 'ips'});
    h.http.expectOne(`${PATIENT}/ips`).flush(IPS_WITHOUT_MRN_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    const [bundle] = h.posts();
    expect(h.text('app-fhir-post p-message')).toContain('getMrnEhrIdentifier()" is null');
    expect([bundle.resourceType(), bundle.operation()]).toEqual(['Bundle', 'Create']);
    expect(h.text('.url')).toBe('POST /tenants/1/facilities/2/fhir-client');

    bundle.body.set('{"resourceType":"Bundle","type":"document"}');
    bundle.send();
    const req = h.http.expectOne('/ehr/tenants/1/facilities/2/fhir-client?registryId=9');
    expect(req.request.method).toBe('POST');
    req.flush('{"created":true,"id":"b1"}');
  });

  it('resets an edited resource to the one the backend built', async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.detectChanges();
    const [patient] = h.posts();
    const resetButton = () =>
      h.queryAll<HTMLButtonElement>('app-fhir-post .actions button').find((b) => b.textContent?.trim() === 'Reset');
    expect(resetButton()?.disabled).withContext('nothing to reset yet').toBeTrue();

    patient.body.set('{ "broken": ');
    h.detectChanges();
    expect(resetButton()?.disabled).toBeFalse();

    resetButton()?.click();
    h.detectChanges();
    expect(patient.body()).toBe(PATIENT_RESOURCE);
    expect(resetButton()?.disabled).toBeTrue();
  });

  it('puts the request on the left and Reset then Send at the right edge, the toolbar keeping only Copy', async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.detectChanges();
    const post = h.query<HTMLElement>('app-fhir-post')!;

    const row = post.querySelector('.actions')!;
    expect(row.firstElementChild?.classList).toContain('info');
    expect(row.querySelector('.info .url')?.textContent).toContain('/patients/3/fhir-client');
    expect(Array.from(row.querySelectorAll(':scope > p-button')).map((b) => b.textContent?.trim())).toEqual(['Reset', h.posts()[0].actionLabel()]);
    expect(Array.from(post.querySelectorAll('.toolbar p-button')).map((b) => b.getAttribute('ariaLabel'))).toEqual(['Copy the resource']);
  });

  it('offers the HL7v2 comparison for a record, built only once its tab is opened', async () => {
    const h = await render({vaccinationId: 4});
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.http.expectOne(`${PATIENT}/vaccinations/4/resource`).flush('{}');
    h.detectChanges();

    expect(h.queryAll<HTMLElement>('p-tab').map((e) => e.textContent?.trim())).toEqual([
      'Send to IIS',
      'Compare to HL7v2',
      'Get from IIS',
      'QR code',
    ]);
    expect(h.query('app-fhir-v2-compare')).toBeNull();

    h.component.onTab('compare');
    h.detectChanges();
    expect(h.query('app-fhir-v2-compare')).not.toBeNull();
    h.http.expectOne('/ehr/registry').flush([]);
    h.http.expectOne(`${PATIENT}/vaccinations/4/vxu`).flush('MSH|');
    h.http.expectOne(`${PATIENT}/vaccinations/4/vxu/fhir`).flush('{}');
    h.http.expectOne(`${PATIENT}/vaccinations/4/bundle`).flush('{}');
  });

  it('has no HL7v2 comparison for an IPS bundle', async () => {
    const h = await render({mode: 'ips'});
    h.http.expectOne(`${PATIENT}/ips`).flush('{"resourceType":"Bundle"}');
    h.detectChanges();

    expect(h.queryAll<HTMLElement>('p-tab').map((e) => e.textContent?.trim())).toEqual(['Send to IIS', 'Get from IIS', 'QR code']);
    expect(h.query('app-fhir-qr-code')).toBeNull();
    h.component.onTab('qr');
    h.detectChanges();
    const qr = h.fixture.debugElement.query(By.directive(FhirQrCodeComponent)).componentInstance as FhirQrCodeComponent;
    expect(qr.resource()).withContext('the QR code signs the IPS bundle').toBe('{"resourceType":"Bundle"}');
    expect(qr.resourceType()).toBe('Bundle');
  });

  it('shows the error the backend gives for a send', async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    const [patient] = h.posts();

    patient.send();
    h.http
      .expectOne(`${PATIENT}/fhir-client?registryId=9`)
      .flush('{"errorMessage":"HTTP 400 Bad Request: invalid birthDate"}', {status: 400, statusText: 'Bad Request'});
    h.detectChanges();

    expect(h.text('app-fhir-response p-message')).toBe('HTTP 400 Bad Request: invalid birthDate');
  });

  it("starts on a given IIS instead of the current one (a group's IIS)", async () => {
    const h = await renderComponent(FhirSendDialogComponent, {
      inputs: {target: {tenantId: 1, facilityId: 2, patientId: 3, mode: 'resource'}, registryId: 4},
      state: {
        registry: {
          ...registryAdapter.setAll([aRegistry({id: 9}), aRegistry({id: 4, name: 'Group IIS'})], registryInitial),
          selectedId: 9,
        },
      },
    });
    TestBed.inject(HttpTestingController).expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    expect(h.component.selectedRegistryId()).toBe(4);
  });

  it('waits for a target IIS before sending or reading', async () => {
    const h = await render({}, null);
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.detectChanges();

    expect(h.component.selectedRegistryId()).toBeUndefined();
    expect(h.query<HTMLButtonElement>('p-button.action button')?.disabled).toBeTrue();
    expect(h.text('.hint')).toBe('Pick a target IIS first.');

    h.component.selectedRegistryId.set(9);
    h.detectChanges();
    expect(h.query<HTMLButtonElement>('p-button.action button')?.disabled).toBeFalse();
  });

  it('reads from the IIS by id or identifier', async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/resource`).flush(PATIENT_RESOURCE);
    h.detectChanges();
    const [patient] = h.gets();

    patient.resourceId.set('urn:mrn|M1');
    patient.get();
    const req = h.http.expectOne('/ehr/tenants/1/fhir-client/Patient/search?registryId=9');
    expect(req.request.body).toEqual({system: 'urn:mrn', value: 'M1'});
    req.flush('{"resourceType":"Bundle","total":0}');
    h.detectChanges();

    expect(patient.response()?.ok).toBeTrue();
  });
});
