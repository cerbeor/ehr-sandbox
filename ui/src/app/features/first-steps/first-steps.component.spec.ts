import {HttpResponse} from '@angular/common/http';
import {Router} from '@angular/router';
import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aFacility, aRegistry, aTenant, ComponentHarness, recordDispatches, renderComponent} from '../../../testing';
import {Facility, Tenant} from '../../core/models';
import {FacilityService, TenantService} from '../../core/services';
import {FacilityActions} from '../../core/store/facility/facility.actions';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {TenantActions} from '../../core/store/tenant/tenant.actions';
import {FirstStepsComponent} from './first-steps.component';

describe('FirstStepsComponent', () => {
  let tenants: jasmine.SpyObj<TenantService>;
  let facilities: jasmine.SpyObj<FacilityService>;
  let h: ComponentHarness<FirstStepsComponent>;
  let navigate: jasmine.Spy;
  let toast: jasmine.Spy;

  beforeEach(async () => {
    tenants = jasmine.createSpyObj<TenantService>('TenantService', ['getRandom', 'postTenant']);
    facilities = jasmine.createSpyObj<FacilityService>('FacilityService', ['getRandom', 'postFacility']);
    h = await renderComponent(FirstStepsComponent, {
      providers: [
        {provide: TenantService, useValue: tenants},
        {provide: FacilityService, useValue: facilities},
      ],
    });
    navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  });

  function button(label: string): HTMLButtonElement {
    const found = h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label);
    if (!found) throw new Error(`no "${label}" button`);
    return found;
  }

  it('walks through five steps, starting with the choice of how to configure', () => {
    // PrimeNG puts each step's number before its title.
    expect(h.queryAll<HTMLElement>('p-step').map((step) => step.textContent?.trim().replace(/^\d+/, ''))).toEqual([
      'Initial configuration',
      'Create environment',
      'Create facility',
      'Configure remote IIS',
      'Ready',
    ]);
    for (const label of ['Skip configuration', 'Step by step configuration', 'Random configuration']) {
      expect(button(label)).toBeTruthy();
    }
  });

  it('opens the tenant form for a step by step configuration', async () => {
    button('Step by step configuration').click();
    h.detectChanges();
    await h.fixture.whenStable();

    expect(h.query('app-tenant-form')).not.toBeNull();
  });

  describe('leaving the tutorial', () => {
    it('goes home with nothing created', () => {
      button('Skip configuration').click();
      expect(navigate).toHaveBeenCalledWith(['/home']);
    });

    it("goes to the tenant's facilities with only a tenant", () => {
      h.component.onTenantCreated(aTenant({id: 3}));
      h.component.goToDashboard();
      expect(navigate).toHaveBeenCalledWith(['/t', 3, 'facilities']);
    });

    it("goes to the facility's dashboard once both exist", () => {
      const dispatched = recordDispatches(h.store);
      h.component.onTenantCreated(aTenant({id: 3}));
      h.component.onFacilityCreated(aFacility({id: 5}));

      h.component.goToDashboard();

      expect(navigate).toHaveBeenCalledWith(['/t', 3, 'f', 5, 'dashboard']);
      expect(dispatched.actions).toContain(FacilityActions.loadFacilities({tenantId: 3}));
    });
  });

  it('makes the picked registry the current one, ignoring one not saved yet', () => {
    const dispatched = recordDispatches(h.store);

    h.component.selectRegistry(aRegistry({id: 4}));
    h.component.selectRegistry({...aRegistry(), id: undefined});

    expect(dispatched.actions).toEqual([RegistryActions.selectRegistry({registryId: 4})]);
  });

  describe('random configuration', () => {
    const tenant = aTenant({id: undefined, nameDisplay: 'Random_Owl'});
    const savedTenant = aTenant({id: 7, nameDisplay: 'Random_Owl', alias: 'Owl'});
    const facility = aFacility({id: undefined, nameDisplay: 'Valley Hospital'});

    beforeEach(() => {
      tenants.getRandom.and.returnValue(of(tenant));
      tenants.postTenant.and.returnValue(of(new HttpResponse<Tenant>({body: savedTenant})));
      facilities.getRandom.and.returnValue(of(facility));
      facilities.postFacility.and.returnValue(of(new HttpResponse<Facility>({body: aFacility({id: 8})})));
    });

    it('creates a tenant and a populated facility, then opens its dashboard', () => {
      const dispatched = recordDispatches(h.store);

      button('Random configuration').click();

      expect(tenants.postTenant).toHaveBeenCalledWith(tenant);
      expect(dispatched.actions).toContain(TenantActions.refresh());
      expect(facilities.getRandom).toHaveBeenCalledWith(7);
      expect(facilities.postFacility).toHaveBeenCalledWith(7, facility, true);
      expect(navigate).toHaveBeenCalledWith(['/t', 7, 'f', 8, 'dashboard']);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'success', detail: 'Owl is ready.'}));
      expect(h.component.randomLoading()).toBeFalse();
    });

    it("opens the tenant's facilities when the facility comes back without an id", () => {
      facilities.postFacility.and.returnValue(of(new HttpResponse<Facility>({body: null})));

      h.component.random();

      expect(navigate).toHaveBeenCalledWith(['/t', 7, 'facilities']);
    });

    it("says why the facility was not created, and opens the tenant's facilities", () => {
      facilities.postFacility.and.returnValue(throwError(() => ({error: {message: 'Name taken'}})));

      h.component.random();

      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'error', summary: 'Could not create facility', detail: 'Name taken'}));
      expect(navigate).toHaveBeenCalledWith(['/t', 7, 'facilities']);
      expect(h.component.randomLoading()).toBeFalse();
    });

    it('says why the tenant was not created, and stays', () => {
      tenants.postTenant.and.returnValue(throwError(() => ({message: 'Offline'})));

      h.component.random();

      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'error', summary: 'Could not create tenant', detail: 'Offline'}));
      expect(facilities.getRandom).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(h.component.randomLoading()).toBeFalse();
    });

    it('stops without a saved tenant, or when a random record cannot be had', () => {
      tenants.postTenant.and.returnValue(of(new HttpResponse<Tenant>({body: null})));
      h.component.random();
      expect(facilities.getRandom).not.toHaveBeenCalled();
      expect(h.component.randomLoading()).toBeFalse();

      tenants.postTenant.and.returnValue(of(new HttpResponse<Tenant>({body: savedTenant})));
      facilities.getRandom.and.returnValue(throwError(() => new Error('down')));
      h.component.random();
      expect(facilities.postFacility).not.toHaveBeenCalled();
      expect(h.component.randomLoading()).toBeFalse();

      tenants.getRandom.and.returnValue(throwError(() => new Error('down')));
      h.component.random();
      expect(h.component.randomLoading()).toBeFalse();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
