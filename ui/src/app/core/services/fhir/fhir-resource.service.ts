import {HttpClient, HttpHeaders} from '@angular/common/http';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {inject, Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {ApiBase, TEXT_OPTIONS} from '../api.base';
import {toFhirRestResponse} from './fhir-client.service';

/** Reads the FHIR representation of local EHR resources. */
@Injectable({providedIn: 'root'})
export class FhirResourceService extends ApiBase {
  private readonly http = inject(HttpClient);

  getPatientResource(tenantId: number, facilityId: number, patientId: number): Observable<string> {
    return this.http.get(this.patientUrl(tenantId, facilityId, patientId, '/resource'), TEXT_OPTIONS);
  }

  getImmunizationResource(
    tenantId: number,
    facilityId: number,
    patientId: number,
    vaccinationId: number,
  ): Observable<string> {
    return this.http.get(
      this.patientUrl(tenantId, facilityId, patientId, `/vaccinations/${vaccinationId}/resource`),
      TEXT_OPTIONS,
    );
  }

  getPatientIps(tenantId: number, facilityId: number, patientId: number): Observable<string> {
    return this.http.get(this.patientUrl(tenantId, facilityId, patientId, '/ips'), TEXT_OPTIONS);
  }

  getGroupResource(tenantId: number, facilityId: number, groupId: number): Observable<string> {
    return this.http.get(
      this.facilityUrl(tenantId, facilityId, `/groups/${groupId}/resource`),
      TEXT_OPTIONS,
    );
  }

  getOrganizationResource(tenantId: number, facilityId: number): Observable<string> {
    return this.http.get(this.facilityUrl(tenantId, facilityId, '/resource'), TEXT_OPTIONS);
  }

  getClinicianResource(tenantId: number, clinicianId: number): Observable<string> {
    return this.http.get(
      this.tenantUrl(tenantId, `/clinicians/${clinicianId}/resource`),
      TEXT_OPTIONS,
    );
  }

  /** Where `qrCode` posts, under the API root. */
  qrCodePath(tenantId: number, facilityId: number): string {
    return `/tenants/${tenantId}/facilities/${facilityId}/$qrCode`;
  }

  /**
   * Signs the resource text as a SMART Health Card; the body is then a JSON
   * array of `shc:/` QR code chunks. Never errors: a failure is a response
   * with the backend's message.
   */
  qrCode(tenantId: number, facilityId: number, resource: string): Observable<FhirRestResponse> {
    return toFhirRestResponse(
      this.http.post(this.url(this.qrCodePath(tenantId, facilityId)), resource, {
        headers: new HttpHeaders({'Content-Type': 'application/json'}),
        observe: 'response',
        responseType: 'text',
      }),
    );
  }

  getPatientExportBundle(
    tenantId: number,
    facilityId: number,
    patientId: number,
  ): Observable<string> {
    return this.http.get(this.patientUrl(tenantId, facilityId, patientId, '/bundle'), TEXT_OPTIONS);
  }

  getVaccinationExportBundle(
    tenantId: number,
    facilityId: number,
    patientId: number,
    vaccinationId: number,
  ): Observable<string> {
    return this.http.get(
      this.patientUrl(tenantId, facilityId, patientId, `/vaccinations/${vaccinationId}/bundle`),
      TEXT_OPTIONS,
    );
  }

  getFacilityExportBundle(tenantId: number, facilityId: number): Observable<string> {
    return this.http.get(this.facilityUrl(tenantId, facilityId, '/bundle'), TEXT_OPTIONS);
  }
}
