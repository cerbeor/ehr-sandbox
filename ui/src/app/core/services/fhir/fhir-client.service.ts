import {HttpClient, HttpErrorResponse, HttpHeaders, HttpParams, HttpResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {catchError, map, Observable, of} from 'rxjs';
import {EhrFhirOutcome} from '../../models';
import {ApiBase, TEXT_OPTIONS} from '../api.base';

/*
 * Sends local resources to an immunization registry through the backend's
 * `fhir-client` proxy, and reads resources back from it.
 *
 * The sandboxes test how registries react to wrong data, so nothing here
 * validates or rewrites what is sent: the resource text, resource type and
 * id go out as typed. (The backend proxy still parses the resource with
 * HAPI before forwarding it, so a body it cannot parse stops there.)
 */

/** The old UI's operations; the backend picks the FHIR interaction. */
export type FhirSendOperation = 'UpdateOrCreate' | 'Create' | '$match' | '$transaction';

export const FHIR_SEND_OPERATIONS: {label: string; value: FhirSendOperation}[] = [
  {label: 'Update or create', value: 'UpdateOrCreate'},
  {label: 'Create', value: 'Create'},
  {label: '$match', value: '$match'},
  {label: '$transaction', value: '$transaction'},
];

/** Local records a send relates to; the backend stores the registry's ids against them. */
export interface FhirSendContext {
  tenantId: number;
  facilityId: number;
  patientId?: number;
  vaccinationId?: number;
}

export interface FhirSendRequest extends FhirSendContext {
  resourceType: string;
  operation: FhirSendOperation;
  /** Sent exactly as given. */
  resource: string;
  registryId: number;
}

export type FhirSendRoute = {method: 'POST' | 'PUT'; path: string} | {error: string};

/**
 * Where a send goes, as a path under the API root. A Patient or Immunization
 * with a local record goes to that record's endpoint (so the registry's id
 * is remembered); any other type is created through the facility endpoint,
 * as the old UI did.
 */
export function fhirSendRoute(request: Omit<FhirSendRequest, 'resource' | 'registryId'>): FhirSendRoute {
  const facility = `/tenants/${request.tenantId}/facilities/${request.facilityId}`;
  const patient = request.patientId ? `${facility}/patients/${request.patientId}` : undefined;
  let local: string | undefined;
  if (request.resourceType === 'Patient') {
    local = patient;
  } else if (request.resourceType === 'Immunization' && patient && request.vaccinationId) {
    local = `${patient}/vaccinations/${request.vaccinationId}`;
  }

  switch (request.operation) {
    case '$transaction':
      return {method: 'POST', path: `${facility}/fhir-client/$transaction`};
    case '$match':
      return local
        ? {method: 'POST', path: `${local}/fhir-client/$match`}
        : {error: '$match is for this patient or immunization: set the resource type to Patient or Immunization.'};
    case 'Create':
      return {method: 'POST', path: `${local ?? facility}/fhir-client`};
    default:
      return local ? {method: 'PUT', path: `${local}/fhir-client`} : {method: 'POST', path: `${facility}/fhir-client`};
  }
}

export interface FhirReadRequest {
  tenantId: number;
  registryId: number;
  resourceType: string;
  /** A registry id, or `system|value` to search by identifier. */
  id: string;
}

/** Where a read from the registry goes; `metadata` reads its CapabilityStatement. */
export interface FhirReadRoute {
  method: 'GET' | 'POST';
  path: string;
  /** Identifier searched for. */
  body?: {system: string; value: string};
}

export function fhirReadRoute(request: FhirReadRequest): FhirReadRoute {
  if (request.resourceType === 'metadata') {
    return {method: 'GET', path: `/registry/${request.registryId}/metadata`};
  }
  const base = `/tenants/${request.tenantId}/fhir-client/${request.resourceType}`;
  const bar = request.id.indexOf('|');
  if (bar >= 0) {
    return {
      method: 'POST',
      path: `${base}/search`,
      body: {system: request.id.slice(0, bar), value: request.id.slice(bar + 1)},
    };
  }
  return {method: 'GET', path: `${base}/${request.id}`};
}

/**
 * The backend's summary of a send, when the body is one. Never throws:
 * anything else (a Spring error page, an OperationOutcome) gives `undefined`.
 */
export function readEhrFhirOutcome(body: string): EhrFhirOutcome | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const value = parsed as Record<string, unknown>;
  const outcome: EhrFhirOutcome = {};
  if (typeof value['created'] === 'boolean') outcome.created = value['created'];
  for (const key of ['id', 'operationOutcome', 'errorMessage'] as const) {
    if (typeof value[key] === 'string') outcome[key] = value[key];
  }
  return Object.keys(outcome).length ? outcome : undefined;
}

@Injectable({providedIn: 'root'})
export class FhirClientService extends ApiBase {
  private readonly http = inject(HttpClient);

  /** Never errors: a failure is a response with `ok: false` and the body the backend sent. */
  send(request: FhirSendRequest): Observable<FhirRestResponse> {
    const route = fhirSendRoute(request);
    if ('error' in route) {
      return of(notSent(route.error));
    }
    const options = {
      headers: new HttpHeaders({'Content-Type': 'application/json'}),
      observe: 'response' as const,
      responseType: 'text' as const,
      params: new HttpParams().set('registryId', request.registryId),
    };
    const url = this.url(route.path);
    return toFhirRestResponse(
      route.method === 'PUT'
        ? this.http.put(url, request.resource, options)
        : this.http.post(url, request.resource, options),
    );
  }

  /** Reads a resource, or searches by `system|value`, from the registry. Never errors. */
  read(request: FhirReadRequest): Observable<FhirRestResponse> {
    const route = fhirReadRoute(request);
    const options = {
      observe: 'response' as const,
      responseType: 'text' as const,
      params: new HttpParams().set('registryId', request.registryId),
    };
    const url = this.url(route.path);
    return toFhirRestResponse(
      route.method === 'POST' ? this.http.post(url, route.body, options) : this.http.get(url, options),
    );
  }

  immdsForecast(
    tenantId: number,
    facilityId: number,
    patientId: number,
    registryId?: number,
  ): Observable<string> {
    let params = new HttpParams();
    if (registryId && registryId > 0) {
      params = params.set('registryId', registryId);
    }
    return this.http.post(
      this.patientUrl(tenantId, facilityId, patientId, '/fhir-client/$immds-forecast'),
      null,
      {...TEXT_OPTIONS, params},
    );
  }
}

/** Maps a text call to a response that never errors: a failure carries the body the backend sent. */
export function toFhirRestResponse(call: Observable<HttpResponse<string>>): Observable<FhirRestResponse> {
  return call.pipe(
    map(
      (response): FhirRestResponse => ({
        ok: true,
        status: response.status,
        statusText: response.statusText,
        contentType: response.headers.get('Content-Type'),
        location: response.headers.get('Location'),
        body: response.body ?? '',
      }),
    ),
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        return of({
          ok: false,
          status: error.status,
          statusText: error.statusText,
          contentType: error.headers?.get('Content-Type') ?? null,
          location: null,
          body: typeof error.error === 'string' ? error.error : error.status === 0 ? error.message : '',
        });
      }
      return of(notSent(String(error)));
    }),
  );
}

/** A response for a request that was never sent. */
export function notSent(message: string): FhirRestResponse {
  return {ok: false, status: 0, statusText: 'Not sent', contentType: null, location: null, body: message};
}
