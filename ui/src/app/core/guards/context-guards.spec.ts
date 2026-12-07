import {TestBed} from '@angular/core/testing';
import {ActivatedRouteSnapshot, convertToParamMap, provideRouter, Router, RouterStateSnapshot, UrlTree} from '@angular/router';
import {MockStore} from '@ngrx/store/testing';
import {provideTestStore, recordDispatches} from '../../../testing';
import {FacilityActions} from '../store/facility/facility.actions';
import {TenantActions} from '../store/tenant/tenant.actions';
import {facilityGuard} from './facility.guard';
import {tenantGuard} from './tenant.guard';

function snapshot(params: Record<string, string>): ActivatedRouteSnapshot {
  return {paramMap: convertToParamMap(params)} as ActivatedRouteSnapshot;
}

describe('context guards', () => {
  let dispatched: {actions: unknown[]};

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideRouter([]), ...provideTestStore()]});
    dispatched = recordDispatches(TestBed.inject(MockStore));
  });

  function run(guard: typeof tenantGuard, params: Record<string, string>): unknown {
    return TestBed.runInInjectionContext(() => guard(snapshot(params), {} as RouterStateSnapshot));
  }

  function url(result: unknown): string {
    expect(result instanceof UrlTree).withContext('a redirect').toBeTrue();
    return TestBed.inject(Router).serializeUrl(result as UrlTree);
  }

  describe('tenantGuard', () => {
    it('lets a tenant id through and loads the tenant', () => {
      expect(run(tenantGuard, {tenantId: '3'})).toBeTrue();
      expect(dispatched.actions).toEqual([TenantActions.loadTenant({tenantId: 3})]);
    });

    for (const tenantId of ['0', '-2', 'abc']) {
      it(`sends tenant id "${tenantId}" to the tenant list, loading nothing`, () => {
        expect(url(run(tenantGuard, {tenantId}))).toBe('/tenants');
        expect(dispatched.actions).toEqual([]);
      });
    }
  });

  describe('facilityGuard', () => {
    it('lets a facility id through and loads the facility', () => {
      expect(run(facilityGuard, {tenantId: '3', facilityId: '5'})).toBeTrue();
      expect(dispatched.actions).toEqual([FacilityActions.loadFacility({tenantId: 3, facilityId: 5})]);
    });

    for (const facilityId of ['0', 'abc']) {
      it(`sends facility id "${facilityId}" to the tenant's facility list, loading nothing`, () => {
        expect(url(run(facilityGuard, {tenantId: '3', facilityId}))).toBe('/t/3/facilities');
        expect(dispatched.actions).toEqual([]);
      });
    }
  });
});
