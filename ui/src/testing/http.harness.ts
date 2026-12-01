/**
 * HTTP service testing harness for EHR: the shared @cerbeor/sandbox-ui
 * harness with the API root stubbed to a fixed '/ehr'.
 *
 *   const h = createHttpHarness(PatientService);
 *   const result = firstValueFrom(h.service.readPatients(1, 2));
 *   h.expectOne('GET', '/ehr/tenants/1/facilities/2/patients').flush([patient]);
 *
 * Expected urls are written in full, so the tenant/facility path shape is
 * asserted exactly.
 */
import {Provider, Type} from '@angular/core';
import {createHttpHarness as createShared, HttpHarness} from '@cerbeor/sandbox-ui/testing';
import {SettingsService} from '../app/core/services';

export type {HttpHarness} from '@cerbeor/sandbox-ui/testing';

export const TEST_API_URL = '/ehr';

export function createHttpHarness<T>(serviceType: Type<T>, providers: Provider[] = []): HttpHarness<T> {
  return createShared(serviceType, [
    {
      provide: SettingsService,
      useValue: {
        getApiUrl: () => TEST_API_URL,
        getEnvConfig: () => ({apiUrl: TEST_API_URL}),
      },
    },
    ...providers,
  ]);
}
