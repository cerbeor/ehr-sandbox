import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {
  EXPORT_BUNDLE_ERROR,
  FHIR_MESSAGING_SOAP_ERROR,
  QBP_MESSAGE,
  renderComponent,
} from '../../../testing';
import {MessageComposerComponent} from '../messaging/message-composer.component';
import {FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import {FhirSendTarget} from './fhir-send-dialog.component';
import {FhirV2CompareComponent} from './fhir-v2-compare.component';

const PATIENT = '/ehr/tenants/1/facilities/2/patients/3';
const MESSAGING_BUNDLE = '{"resourceType":"Bundle","type":"message"}';

async function render(target: Partial<FhirSendTarget> = {}) {
  const h = await renderComponent(FhirV2CompareComponent, {
    inputs: {target: {tenantId: 1, facilityId: 2, patientId: 3, mode: 'resource', ...target}, registryId: 9},
  });
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/ehr/registry').flush([]);
  const posts = () =>
    h.fixture.debugElement.queryAll(By.directive(FhirPostComponent)).map((d) => d.componentInstance as FhirPostComponent);
  return {...h, http, posts};
}

describe('FhirV2CompareComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("shows a patient's QBP, its FHIR conversion and the transaction bundle side by side", async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/qbp`).flush(QBP_MESSAGE);
    h.http.expectOne(`${PATIENT}/qbp/fhir`).flush(MESSAGING_BUNDLE);
    h.http.expectOne(`${PATIENT}/bundle`).flush(EXPORT_BUNDLE_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(h.queryAll<HTMLElement>('h3').map((e) => e.textContent?.trim())).toEqual([
      'HL7v2 QBP',
      'FHIR messaging bundle',
      'FHIR transaction',
    ]);
    const composer = h.fixture.debugElement.query(By.directive(MessageComposerComponent))
      .componentInstance as MessageComposerComponent;
    expect(composer.hl7()).toBe(QBP_MESSAGE);
    const [messaging, transaction] = h.posts();
    expect(messaging.body()).toBe(MESSAGING_BUNDLE);
    expect(transaction.body()).toBe('');
    expect(h.text('app-fhir-post p-message')).toContain('HAPI-2330: null');
    expect(transaction.operation()).toBe('$transaction');
  });

  it('sends the FHIR messaging bundle, as edited, over the messaging endpoint and shows the SOAP error', async () => {
    const h = await render();
    h.http.expectOne(`${PATIENT}/qbp`).flush(QBP_MESSAGE);
    h.http.expectOne(`${PATIENT}/qbp/fhir`).flush(MESSAGING_BUNDLE);
    h.http.expectOne(`${PATIENT}/bundle`).flush('{"resourceType":"Bundle","type":"transaction"}');
    h.detectChanges();
    const sent: FhirSentEvent[] = [];
    h.component.sent.subscribe((event) => sent.push(event));
    const [messaging] = h.posts();

    expect(h.text('.url')).toContain('POST /tenants/1/facilities/2/patients/3/qbp/fhir');
    expect(h.queryAll<HTMLElement>('app-fhir-post')[0].querySelector('.fields'))
      .withContext('no resource type or operation for the messaging bundle')
      .toBeNull();
    messaging.body.set('not even json');
    messaging.send();
    const req = h.http.expectOne(`${PATIENT}/qbp/fhir?registryId=9`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe('not even json');
    req.flush(FHIR_MESSAGING_SOAP_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(messaging.response()?.body).toContain('SOAP Error: Connect to localhost:8080');
    expect(sent.length).toBe(1);
  });

  it("uses an immunization's VXU and shows the IIS answer from the ack", async () => {
    const h = await render({vaccinationId: 4});
    const vaccination = `${PATIENT}/vaccinations/4`;
    h.http.expectOne(`${vaccination}/vxu`).flush('MSH|^~\\&|VXU');
    h.http.expectOne(`${vaccination}/vxu/fhir`).flush(MESSAGING_BUNDLE);
    h.http.expectOne(`${vaccination}/bundle`).flush('{"resourceType":"Bundle"}');
    h.detectChanges();
    const [messaging] = h.posts();

    expect(h.text('h3')).toBe('HL7v2 VXU');
    messaging.send();
    h.http
      .expectOne(`${vaccination}/vxu/fhir?registryId=9`)
      .flush(JSON.stringify({rawSource: MESSAGING_BUNDLE, rawResult: '{"resourceType":"Bundle","type":"message"}'}));
    h.detectChanges();

    expect(h.queryAll<HTMLElement>('app-fhir-response .label').map((e) => e.textContent?.trim())).toEqual([
      'IIS answer',
      'Response body',
    ]);
  });
});
