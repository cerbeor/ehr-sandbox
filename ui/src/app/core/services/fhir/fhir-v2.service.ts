import {HttpHeaders, HttpParams} from '@angular/common/http';
import {Injectable} from '@angular/core';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {Observable} from 'rxjs';
import {toFhirRestResponse} from './fhir-client.service';
import {MessagingBase} from './messaging.base';
import {MessagingContext} from './messaging.service';

/**
 * HL7v2 messages converted to FHIR messaging bundles by the v2-to-FHIR
 * project (`…/vxu/fhir`, `…/qbp/fhir`), sent over SOAP to the registry's
 * FHIR messaging URL.
 */
@Injectable({providedIn: 'root'})
export class FhirV2Service extends MessagingBase {
  protected readonly suffix = '/fhir';

  /** Where `sendMessage` posts, under the API root. */
  messagePath(context: MessagingContext, kind: 'vxu' | 'qbp', vaccinationId?: number): string {
    const patient = `/tenants/${context.tenantId}/facilities/${context.facilityId}/patients/${context.patientId}`;
    if (kind === 'qbp') {
      return `${patient}/qbp/fhir`;
    }
    return vaccinationId ? `${patient}/vaccinations/${vaccinationId}/vxu/fhir` : `${patient}/vxu/fhir`;
  }

  /**
   * Sends the bundle text as typed. Never errors: the VXU answer is JSON
   * (`rawSource`, `rawResult`), the QBP one plain text, a SOAP failure a
   * 500 with its message; all come back as the raw body.
   */
  sendMessage(
    context: MessagingContext,
    kind: 'vxu' | 'qbp',
    vaccinationId: number | undefined,
    message: string,
    registryId: number,
  ): Observable<FhirRestResponse> {
    return toFhirRestResponse(
      this.http.post(this.url(this.messagePath(context, kind, vaccinationId)), message, {
        headers: new HttpHeaders({'Content-Type': 'application/json'}),
        observe: 'response',
        responseType: 'text',
        params: new HttpParams().set('registryId', registryId),
      }),
    );
  }
}
