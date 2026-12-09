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
  // Pinned top links are plain links; every other link is a group item.
  return h
    .queryAll<HTMLElement>('.nav-links-label, .p-panelmenu-item-label')
    .map((el) => (el.textContent ?? '').trim());
}

function hrefs(h: ComponentHarness<MainLayoutComponent>): (string | null)[] {
  return h
    .queryAll<HTMLAnchorElement>('a.nav-links-link, a.p-panelmenu-item-link')
    .map((a) => a.getAttribute('href'));
}

describe('MainLayoutComponent sidebar', () => {
  it('shows only global items when no tenant is selected', async () => {
    const h = await render();

    expect(labels(h)).toEqual(['Home', 'All Tenants', 'IIS Settings', 'First steps', 'VXU Step by step', 'Group Step by step']);
  });

  it('pins the global pages at the top and the tutorials at the bottom', async () => {
    const h = await render({tenantId: 3, facilityId: 8});
    const texts = (selector: string) => h.queryAll<HTMLElement>(selector).map((el) => (el.textContent ?? '').trim());

    expect(texts('.sidebar-main .nav-links-label')).toEqual(['Home', 'All Tenants', 'IIS Settings']);
    // Facility inside Tenant; School, Messaging and Quality inside Facility.
    expect(texts('.sidebar-main .p-panelmenu-header.nav-group .p-panelmenu-header-label')).toEqual(['Tenant']);
    expect(texts('.sidebar-main .nav-group--nested > .p-panelmenu-item-content .p-panelmenu-item-label')).toEqual([
      'Facility',
      'School',
      'Messaging',
      'Quality',
    ]);
    const nestedIn = (title: string) =>
      h.queryAll<HTMLElement>('.nav-group--nested').find((g) =>
        g.querySelector(':scope > .p-panelmenu-item-content')?.textContent?.trim() === title,
      )?.parentElement?.closest('.nav-group--nested, .p-panelmenu-panel');
    expect(nestedIn('School')?.querySelector(':scope > .p-panelmenu-item-content')?.textContent?.trim()).toBe('Facility');
    expect(nestedIn('Messaging')?.querySelector(':scope > .p-panelmenu-item-content')?.textContent?.trim()).toBe('Facility');
    expect(nestedIn('Quality')?.querySelector(':scope > .p-panelmenu-item-content')?.textContent?.trim()).toBe('Facility');
    expect(texts('.sidebar-bottom .nav-group .p-panelmenu-header-label')).toEqual(['Tutorials']);
    expect(texts('.sidebar-bottom .p-panelmenu-item-label')).toEqual(['First steps', 'VXU Step by step', 'Group Step by step']);
  });

  it('shows the Tenant group without its Facility group until a facility is in the url', async () => {
    const h = await render({tenantId: 3});
    const texts = (selector: string) => h.queryAll<HTMLElement>(selector).map((el) => (el.textContent ?? '').trim());

    expect(texts('.sidebar-main .p-panelmenu-header.nav-group .p-panelmenu-header-label')).toEqual(['Tenant']);
    expect(h.queryAll('.nav-group--nested').length).toBe(0);
    expect(labels(h)).not.toContain('Data Quality Issues');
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

    const link = h.queryAll<HTMLAnchorElement>('a.p-panelmenu-item-link').find((a) => a.textContent?.includes('Clinicians'));

    expect(link?.getAttribute('href')).toBe('/t/3/clinicians');
    // Not marked pending ("soon"): the page is implemented.
    expect(link?.closest('.nav-item--pending')).toBeNull();
  });

  it("offers the facility's school classes and students in its School group", async () => {
    const h = await render({tenantId: 3, facilityId: 5});
    const school = h.queryAll<HTMLElement>('.nav-group--nested').find((g) =>
      g.querySelector(':scope > .p-panelmenu-item-content')?.textContent?.trim() === 'School',
    )!;

    for (const [label, href] of [['Classes', '/t/3/f/5/school-classes'], ['Students', '/t/3/f/5/school-students']]) {
      const link = [...school.querySelectorAll<HTMLAnchorElement>('a.p-panelmenu-item-link')].find((a) => a.textContent?.trim() === label);
      expect(link?.getAttribute('href')).withContext(label).toBe(href);
    }
  });

  it('offers the Data Quality Issues and Acknowledgments pages for the facility', async () => {
    const h = await render({tenantId: 3, facilityId: 5});

    for (const [label, href] of [['Data Quality Issues', '/t/3/f/5/feedback'], ['Acknowledgments', '/t/3/f/5/ack']]) {
      const link = h.queryAll<HTMLAnchorElement>('a.p-panelmenu-item-link').find((a) => a.textContent?.includes(label));
      expect(link?.getAttribute('href')).withContext(label).toBe(href);
      expect(link?.closest('.nav-item--pending')).withContext(label).toBeNull();
    }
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
  it('shows the tenant and facility switcher instead of a breadcrumb', async () => {
    const h = await render({tenantId: 1, facilityId: 2});

    expect(h.query('.topbar-left app-context-switcher')).not.toBeNull();
    expect(h.query('.breadcrumb')).toBeNull();
    expect(h.queryAll<HTMLAnchorElement>('a.context-open').map((a) => a.getAttribute('href'))).toEqual([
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

  it("reloads the facility's patients", async () => {
    const h = await render({tenantId: 1, facilityId: 2});
    const dispatches = recordDispatches(h.store);

    // Still projected into the top bar's end slot from inside its @if.
    expect(h.query('.topbar-right button[aria-label="Reload the patients"]')).not.toBeNull();
    h.click('button[aria-label="Reload the patients"]');

    expect(dispatches.actions).toEqual([PatientActions.refresh()]);
  });

  // It reloads the facility's patients: with no facility in the url it would do nothing.
  it('hides the refresh button with no facility in the url', async () => {
    const h = await render({tenantId: 1});

    expect(h.query('button[aria-label="Reload the patients"]')).toBeNull();
    expect(h.text('sui-shell')).toContain('Test data only');
  });

  it('hides the refresh button outside any tenant', async () => {
    const h = await render();

    expect(h.query('button[aria-label="Reload the patients"]')).toBeNull();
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
