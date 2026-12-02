import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {
  PATIENT_RESOURCE,
  QR_CODE_BROKEN_BODY_ERROR,
  QR_CODE_DECOMPRESSION_ERROR,
  renderComponent,
} from '../../../testing';
import {FhirPostComponent} from './fhir-post.component';
import {FhirQrCodeComponent, readQrChunks} from './fhir-qr-code.component';

const QR = '/ehr/tenants/1/facilities/2/$qrCode';

async function render() {
  const h = await renderComponent(FhirQrCodeComponent, {
    inputs: {target: {tenantId: 1, facilityId: 2, patientId: 3, mode: 'resource'}, resource: PATIENT_RESOURCE},
  });
  const http = TestBed.inject(HttpTestingController);
  const post = h.fixture.debugElement.query(By.directive(FhirPostComponent)).componentInstance as FhirPostComponent;
  return {...h, http, post};
}

describe('readQrChunks', () => {
  it('keeps the string chunks of a JSON array', () => {
    expect(readQrChunks('["shc:/1/2/00", "shc:/2/2/11"]')).toEqual(['shc:/1/2/00', 'shc:/2/2/11']);
  });

  it('gives no chunks for anything else, without throwing', () => {
    expect(readQrChunks(QR_CODE_DECOMPRESSION_ERROR)).toEqual([]);
    expect(readQrChunks('')).toEqual([]);
    expect(readQrChunks('null')).toEqual([]);
    expect(readQrChunks('{"0":"shc:/0"}')).toEqual([]);
    expect(readQrChunks('["shc:/0", 4, null, ""]')).toEqual(['shc:/0']);
  });
});

describe('FhirQrCodeComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('makes QR codes without a target IIS and shows one card per chunk', async () => {
    const h = await render();

    expect(h.text('.url')).toContain('POST /tenants/1/facilities/2/$qrCode');
    expect(h.text('.empty')).toContain('The QR codes appear here once made.');
    const make = h.query<HTMLButtonElement>('p-button.action button');
    expect(make?.disabled).toBeFalse();

    make?.click();
    const req = h.http.expectOne(QR);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(PATIENT_RESOURCE);
    expect(req.request.params.has('registryId')).toBeFalse();
    req.flush('["shc:/1/2/5676","shc:/2/2/2900"]');
    h.detectChanges();

    expect(h.queryAll('sui-qr-code-card').length).toBe(2);
    expect(h.text('sui-qr-code-card')).toContain('QR code 1 of 2');
  });

  it('sends the resource as typed, even broken, and shows the error with no codes', async () => {
    const h = await render();
    h.post.body.set('{ "broken": ');
    h.post.send();
    const req = h.http.expectOne(QR);
    expect(req.request.body).toBe('{ "broken": ');
    req.flush(QR_CODE_BROKEN_BODY_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(h.queryAll('sui-qr-code-card').length).toBe(0);
    expect(h.post.response()?.body).toContain('java.io.EOFException');
  });

  it('clears earlier codes when the next attempt fails', async () => {
    const h = await render();
    h.post.send();
    h.http.expectOne(QR).flush('["shc:/567629"]');
    h.detectChanges();
    expect(h.queryAll('sui-qr-code-card').length).toBe(1);

    h.post.send();
    h.http.expectOne(QR).flush(QR_CODE_DECOMPRESSION_ERROR, {status: 500, statusText: 'Internal Server Error'});
    h.detectChanges();

    expect(h.queryAll('sui-qr-code-card').length).toBe(0);
  });
});
