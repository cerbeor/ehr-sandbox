import {provideSandboxCore} from '@cerbeor/sandbox-ui/core';
import {provideSandboxLayout} from '@cerbeor/sandbox-ui/layout';
import {EhrAuthAdapter} from '../../../core/auth';
import {AuthActions} from '../../../core/store/auth/auth.actions';
import {selectUsername} from '../../../core/store/auth/auth.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {ComponentHarness, recordDispatches, renderComponent, RouteContext, setSelector} from '../../../../testing';
import {EhrShellContext} from '../ehr-shell-context';
import {MainLayoutComponent} from './main-layout.component';

function render(route: RouteContext = {}) {
  return renderComponent(MainLayoutComponent, {
    state: {route},
    providers: [
      provideSandboxCore({auth: EhrAuthAdapter}),
      provideSandboxLayout({context: EhrShellContext}),
    ],
  });
}

function labels(h: ComponentHarness<MainLayoutComponent>): string[] {
  return h.queryAll<HTMLElement>('.nav-label').map((el) => (el.textContent ?? '').trim());
}

function hrefs(h: ComponentHarness<MainLayoutComponent>): (string | null)[] {
  return h.queryAll<HTMLAnchorElement>('a.nav-link').map((a) => a.getAttribute('href'));
}

describe('MainLayoutComponent sidebar', () => {
  it('shows only global items when no tenant is selected', async () => {
    const h = await render();

    expect(labels(h)).toEqual(['Home', 'Tenants', 'IIS Settings', 'First steps', 'VXU Step by step']);
  });

  it('adds tenant-scoped items once a tenant is in the url', async () => {
    const h = await render({tenantId: 3});

    expect(labels(h)).toContain('Facilities');
    // Facility scope is still out of reach.
    expect(labels(h)).not.toContain('Dashboard');
  });

  it('adds facility-scoped items once a facility is in the url', async () => {
    const h = await render({tenantId: 3, facilityId: 8});

    expect(labels(h)).toContain('Dashboard');
    expect(labels(h)).toContain('Data Quality Issues');
  });

  it('builds scoped links against the current tenant and facility', async () => {
    const h = await render({tenantId: 3, facilityId: 8});

    expect(hrefs(h)).toContain('/t/3/f/8/dashboard');
    expect(hrefs(h)).toContain('/t/3/facilities');
  });

  it('keeps the selected context on context-free pages', async () => {
    const h = await render({tenantId: 3, facilityId: 8});

    // Home and Tenants carry the deepest prefix, so visiting them does not
    // drop the tenant or the facility.
    expect(hrefs(h)).toContain('/t/3/f/8/home');
    expect(hrefs(h)).toContain('/t/3/f/8/tenants');
    expect(hrefs(h)).not.toContain('/home');
  });

  it('prefixes context-free pages with the tenant alone when no facility is selected', async () => {
    const h = await render({tenantId: 3});

    expect(hrefs(h)).toContain('/t/3/home');
    expect(hrefs(h)).toContain('/t/3/tenants');
  });

  it('uses bare links when nothing is selected', async () => {
    const h = await render();

    expect(hrefs(h)).toContain('/home');
    expect(hrefs(h)).toContain('/tenants');
    expect(hrefs(h)).toContain('/vxu-steps');
  });

  it('offers Clinicians as a live tenant destination', async () => {
    const h = await render({tenantId: 3});

    const link = h.queryAll<HTMLAnchorElement>('a.nav-link').find((a) => a.textContent?.includes('Clinicians'));

    expect(link?.getAttribute('href')).toBe('/t/3/clinicians');
    // No "soon" badge: the page is implemented.
    expect(link?.querySelector('.nav-badge')).toBeNull();
  });

  it('hides labels when collapsed from the menu button', async () => {
    const h = await render({tenantId: 3});

    h.click('button[aria-label="Toggle navigation"]');
    h.detectChanges();

    expect(labels(h)).toEqual([]);
    expect(h.query('.sidebar--collapsed')).not.toBeNull();
  });
});

describe('MainLayoutComponent top bar', () => {
  it('shows the breadcrumb for the tenant and facility in the url', async () => {
    const h = await render({tenantId: 1, facilityId: 2});

    const crumbs = h.queryAll<HTMLElement>('.crumb').map((el) => (el.textContent ?? '').trim());
    expect(crumbs).toEqual(['Tenants', 'Tenant 1', 'Facility 2']);
    expect(h.queryAll<HTMLAnchorElement>('a.crumb').map((a) => a.getAttribute('href'))).toEqual([
      '/tenants',
      '/t/1/facilities',
      '/t/1/f/2/dashboard',
    ]);
  });

  it('shows the signed-in username', async () => {
    const h = await render({tenantId: 1, facilityId: 2});

    setSelector(h.store, selectUsername, 'tester');
    h.detectChanges();

    expect(h.text('.username')).toContain('tester');
  });

  it('dispatches a refresh of the current patient list', async () => {
    const h = await render({tenantId: 1, facilityId: 2});
    const dispatches = recordDispatches(h.store);

    h.click('button[aria-label="Refresh"]');

    expect(dispatches.actions).toEqual([PatientActions.refresh()]);
  });

  it('dispatches logout', async () => {
    const h = await render({tenantId: 1, facilityId: 2});
    const dispatches = recordDispatches(h.store);

    const logout = h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.includes('Logout'));
    logout!.click();

    expect(dispatches.actions).toEqual([AuthActions.logout()]);
  });

  it('warns that the data is for testing only', async () => {
    const h = await render();

    expect(h.text('.topbar-right p-tag')).toContain('Test data only');
  });
});
