import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {renderComponent} from '../../../testing';
import {FhirGetComponent} from './fhir-get.component';

describe('FhirGetComponent', () => {
  it('puts the request on the left and Get at the right edge of its own row', async () => {
    const h = await renderComponent(FhirGetComponent, {inputs: {tenantId: 1, registryId: 9, resourceType: 'Patient', resourceId: '12'}});

    const row = h.query<HTMLElement>('.actions')!;
    expect(row.firstElementChild?.classList).toContain('url');
    expect(row.querySelector('.url')?.textContent).toContain('Patient');
    expect(row.lastElementChild?.textContent?.trim()).toBe('Get');
    expect(h.query('.fields p-button')).toBeNull();
  });

  it('cannot get without a target IIS', async () => {
    const h = await renderComponent(FhirGetComponent, {inputs: {tenantId: 1}});

    expect(h.query<HTMLButtonElement>('.actions button')!.disabled).toBeTrue();
    h.component.get();
    TestBed.inject(HttpTestingController).expectNone(() => true);
  });

  it("gets the resource from the IIS and shows the answer", async () => {
    const h = await renderComponent(FhirGetComponent, {inputs: {tenantId: 1, registryId: 9, resourceType: 'Patient', resourceId: '12'}});

    h.click('.actions button');
    expect(h.component.loading()).toBeTrue();
    const req = TestBed.inject(HttpTestingController).expectOne(() => true);
    expect(req.request.method).toBe('GET');
    expect(req.request.url).toContain('Patient');
    req.flush('{"resourceType":"Patient","id":"12"}');
    h.detectChanges();

    expect(h.component.loading()).toBeFalse();
    expect(h.query('app-fhir-response')).not.toBeNull();
  });
});
