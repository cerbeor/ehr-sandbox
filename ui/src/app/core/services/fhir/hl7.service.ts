import {Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {AcknowledgementObject, Feedback} from '../../models';
import {JSON_HEADERS} from '../api.base';
import {MessagingBase} from './messaging.base';

/** Raw HL7v2 messaging. */
@Injectable({providedIn: 'root'})
export class Hl7Service extends MessagingBase {
  protected readonly suffix = '';

  /**
   * Sends a message about no patient of the EHR (typed or pasted): the IIS's
   * answer is read and returned, but not stored.
   */
  postTenantMessage(
    tenantId: number,
    type: 'vxu' | 'qbp',
    message: string,
    registryId?: number,
  ): Observable<AcknowledgementObject<Feedback>> {
    return this.http.post<AcknowledgementObject<Feedback>>(this.tenantUrl(tenantId, `/${type}`), message, {
      ...JSON_HEADERS,
      params: this.registryParams(registryId),
    });
  }
}
