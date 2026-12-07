import {Router} from '@angular/router';
import {aTenant, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {LastFacilityService} from '../../../core/services';
import {adapter, initialState} from '../../../core/store/tenant/tenant.reducer';
import {TenantListComponent} from './tenant-list.component';

describe('TenantListComponent', () => {
  const tenants = [
    aTenant({id: 1, nameDisplay: 'Demo Tenant R45 PAINPERDUS', alias: 'demo'}),
    aTenant({id: 2, nameDisplay: 'PAINPERDU Lab'}),
  ];

  async function render(route: Record<string, number> = {}) {
    return renderComponent(TenantListComponent, {
      state: {
        route,
        tenant: {
          ...adapter.setAll(tenants, initialState),
          flavors: [
            {key: 'PAINPERDU', description: 'Keeps deprecated codes', hidden: false},
            {key: 'R4', description: 'FHIR R4', hidden: false},
            {key: 'R5', description: 'Hidden', hidden: true},
          ],
        },
      },
    });
  }

  function rowText(h: ComponentHarness<TenantListComponent>): string[] {
    return h.queryAll<HTMLElement>('tbody tr').map((tr) => (tr.textContent ?? '').trim());
  }

  beforeEach(() => {
    resetFixtureIds();
    // Selection depends on the remembered facility: start without one.
    spyOn(LastFacilityService.prototype, 'get').and.returnValue(undefined);
  });

  it('lists the available tenants', async () => {
    const h = await render();

    expect(rowText(h).length).toBe(2);
    expect(rowText(h)[0]).toContain('Demo Tenant');
  });

  it('derives flavor tags from the tenant name, as the backend does', async () => {
    const h = await render();

    // Whole words only: R45 is not R4, PAINPERDUS is not PAINPERDU.
    expect(h.component.rows()[0].flavors).toEqual([]);
    expect(h.component.rows()[1].flavors).toEqual(['PAINPERDU']);
  });

  it('marks the tenant currently in the url as active', async () => {
    const h = await render({tenantId: 2});

    const active = h.queryAll<HTMLElement>('tbody tr.data-row--active');

    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain('PAINPERDU Lab');
  });

  it('selects a tenant by navigating, so the choice lives in the url', async () => {
    const h = await render();
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.component.select(tenants[1]);

    expect(navigate).toHaveBeenCalledWith(['/t', 2, 'facilities']);
  });

  it("opens the tenant's last used facility when there is one", async () => {
    const h = await render();
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate');
    (LastFacilityService.prototype.get as jasmine.Spy).withArgs(2).and.returnValue(5);

    h.component.select(tenants[1]);

    expect(navigate).toHaveBeenCalledWith(['/t', 2, 'f', 5, 'dashboard']);
  });

  it('selects a tenant when its row is clicked', async () => {
    const h = await render();
    const router = h.fixture.debugElement.injector.get(Router);
    const navigate = spyOn(router, 'navigate');

    h.queryAll<HTMLElement>('tbody tr')[0]?.click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'facilities']);
  });

  it('sorts every column except flavors, which holds a list', async () => {
    const h = await render();

    const sortable = h.queryAll<HTMLElement>('thead th.p-datatable-sortable-column');
    const expected = h.component.columns.filter((column) => !column.noSort);

    expect(sortable.length).toBe(expected.length);
    expect(h.component.columns.find((c) => c.field === 'flavors')?.noSort).toBeTrue();
  });
});
