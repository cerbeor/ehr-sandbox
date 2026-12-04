import {HttpClient, HttpHeaders, HttpParams} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {Observable} from 'rxjs';
import {EhrSubscription} from '../../models';
import {ApiBase, JSON_HEADERS, TEXT_OPTIONS} from '../api.base';
import {toFhirRestResponse} from './fhir-client.service';

/** The topics an IIS Sandbox offers, as the old UI listed them. */
export const SUBSCRIPTION_TOPICS = [
  '/SubscriptionTopic/data-quality-issues',
  '/SubscriptionTopic/group',
  '/SubscriptionTopic/patients',
] as const;

/**
 * A facility's FHIR Subscription to an IIS: the one stored locally, a sample
 * the backend generates, and the requests that send one to the IIS (the
 * backend stores what the IIS answers).
 */
@Injectable({providedIn: 'root'})
export class SubscriptionService extends ApiBase {
  private readonly http = inject(HttpClient);

  /** The facility's subscription; null when it has none. */
  readSubscription(tenantId: number, facilityId: number): Observable<EhrSubscription | null> {
    return this.http.get<EhrSubscription | null>(this.facilityUrl(tenantId, facilityId, '/subscription'), JSON_HEADERS);
  }

  /** A rest-hook Subscription for this facility, as FHIR JSON, for the IIS. Nothing is sent. */
  readSample(tenantId: number, facilityId: number, registryId: number, topic?: string): Observable<string> {
    let params = new HttpParams().set('registryId', registryId);
    if (topic) params = params.set('topic', topic);
    return this.http.get(this.facilityUrl(tenantId, facilityId, '/subscription/sample'), {...TEXT_OPTIONS, params});
  }

  /** Sends the IIS a Subscription the backend generates for this topic (POST, no body). */
  subscribe(tenantId: number, facilityId: number, registryId: number, topic: string): Observable<FhirRestResponse> {
    return this.send('POST', tenantId, facilityId, registryId, null, new HttpParams().set('topic', topic));
  }

  /** Sends the IIS this Subscription as typed: created (POST), or updated or created by its identifier (PUT). */
  sendSubscription(
    method: 'POST' | 'PUT',
    tenantId: number,
    facilityId: number,
    registryId: number,
    subscription: string,
  ): Observable<FhirRestResponse> {
    return this.send(method, tenantId, facilityId, registryId, subscription);
  }

  /** The request line shown before sending. */
  route(method: 'POST' | 'PUT', tenantId: number, facilityId: number): string {
    return `${method} /tenants/${tenantId}/facilities/${facilityId}/fhir-client/subscription`;
  }

  private send(
    method: 'POST' | 'PUT',
    tenantId: number,
    facilityId: number,
    registryId: number,
    body: string | null,
    params: HttpParams = new HttpParams(),
  ): Observable<FhirRestResponse> {
    const url = this.facilityUrl(tenantId, facilityId, '/fhir-client/subscription');
    const options = {
      headers: new HttpHeaders({'Content-Type': 'application/json'}),
      observe: 'response' as const,
      responseType: 'text' as const,
      params: params.set('registryId', registryId),
    };
    return toFhirRestResponse(
      method === 'PUT' ? this.http.put(url, body, options) : this.http.post(url, body, options),
    );
  }
}
