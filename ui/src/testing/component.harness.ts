/**
 * Component testing harness for EHR: the shared @cerbeor/sandbox-ui harness
 * plus a MockStore holding a full AppState.
 *
 *   const h = await renderComponent(PatientListComponent, {
 *     state: { route: { tenantId: 1, facilityId: 2 } },
 *   });
 *   expect(h.text('h2')).toBe('Patients');
 *
 * Call it at most ONCE per spec: TestBed cannot be reconfigured after it is
 * instantiated. To compare two states, write two specs (or re-render via the
 * component's inputs with `fixture.componentRef.setInput`).
 */
import {Type} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {
  ComponentHarness as SharedHarness,
  renderComponent as renderShared,
  RenderConfig as SharedConfig,
} from '@cerbeor/sandbox-ui/testing';
import {MockStore} from '@ngrx/store/testing';
import {AppStateOverrides, provideTestStore, RouteContext} from './store.harness';

export interface RenderConfig extends Omit<SharedConfig, 'route' | 'primary'> {
  state?: AppStateOverrides;
  /** Route params exposed through ActivatedRoute (for withComponentInputBinding). */
  route?: RouteContext;
}

export interface ComponentHarness<T> extends SharedHarness<T> {
  store: MockStore;
}

export async function renderComponent<T>(
  componentType: Type<T>,
  config: RenderConfig = {},
): Promise<ComponentHarness<T>> {
  // The url and route data are router-store state, not ActivatedRoute params.
  const {url: _url, data: _data, ...params} = config.route ?? {};
  const harness = await renderShared(componentType, {
    ...config,
    route: params,
    primary: 'indigo',
    providers: [...provideTestStore(config.state ?? {}), ...(config.providers ?? [])],
  });
  return {...harness, store: TestBed.inject(MockStore)};
}
