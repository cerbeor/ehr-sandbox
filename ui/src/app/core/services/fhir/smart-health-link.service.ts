import {HttpClient, HttpHeaders, HttpParams} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {ReceivedHistoryDTO} from '../../models';
import {ApiBase} from '../api.base';

/**
 * Reads SMART Health Links through the backend, which fetches the link's
 * manifest or file from wherever the link points, decrypts it and checks
 * its cards' signatures against the keys it knows. The link is the request
 * body (it can be long), the passcode and issuer key are parameters.
 */
@Injectable({providedIn: 'root'})
export class SmartHealthLinkService extends ApiBase {
  private readonly http = inject(HttpClient);

  /** What the link holds: one JSON document per file or card (a verifiable credential, a FHIR resource). */
  shlinkRead(tenantId: number, url: string, password?: string, jwk?: string): Observable<string[]> {
    return this.http.post<string[]>(this.tenantUrl(tenantId, '/$read-sh-link'), url, this.options(password, jwk));
  }

  /** The patient and immunizations the link holds, as EHR records (nothing is saved). */
  importShlink(tenantId: number, url: string, password?: string, jwk?: string): Observable<ReceivedHistoryDTO> {
    return this.http.post<ReceivedHistoryDTO>(this.tenantUrl(tenantId, '/$import-sh-link'), url, this.options(password, jwk));
  }

  /** As importShlink, from a patient's page (nothing is saved either). */
  importShlinkForPatient(
    tenantId: number,
    facilityId: number,
    patientId: number,
    url: string,
    password?: string,
    jwk?: string,
  ): Observable<ReceivedHistoryDTO> {
    return this.http.post<ReceivedHistoryDTO>(
      this.patientUrl(tenantId, facilityId, patientId, '/$import-sh-link'),
      url,
      this.options(password, jwk),
    );
  }

  /**
   * Reads a SMART Health Card QR code's text (`shc:/` and digits, every part
   * joined): the verifiable credential, as JSON. The backend checks the
   * card's signature against the user's own key, so it reads only cards
   * this EHR issued.
   */
  qrCodeRead(tenantId: number, facilityId: number, card: string): Observable<string> {
    return this.http.post(this.facilityUrl(tenantId, facilityId, '/$qrCodeRead'), card, {
      headers: new HttpHeaders({'Content-Type': 'text/plain'}),
      responseType: 'text',
    });
  }

  private options(password?: string, jwk?: string) {
    let params = new HttpParams();
    if (password) params = params.set('password', password);
    if (jwk?.trim()) params = params.set('jwk', jwk.trim());
    return {headers: new HttpHeaders({'Content-Type': 'application/json'}), params};
  }
}
