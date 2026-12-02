import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {renderComponent} from '../../../testing';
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
