import {HttpClient, HttpParams} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {VaccinationEvent} from '../../models';
import {ApiBase, JSON_HEADERS} from '../api.base';

/**
 * A patient's immunization history as an IIS holds it. The backend finds the
 * patient on the IIS (Patient/$match, keeping the golden record), then reads
 * its Immunizations (Patient/$everything); it stores the IIS's
 * recommendations but no immunization.
 */
@Injectable({providedIn: 'root'})
export class RemoteHistoryService extends ApiBase {
  private readonly http = inject(HttpClient);

  fetchFromIis(tenantId: number, facilityId: number, patientId: number, registryId: number): Observable<VaccinationEvent[]> {
    return this.http.get<VaccinationEvent[]>(this.patientUrl(tenantId, facilityId, patientId, '/fhir-client/$fetchAndLoad'), {
      ...JSON_HEADERS,
      params: new HttpParams().set('registryId', registryId),
    });
  }
}
