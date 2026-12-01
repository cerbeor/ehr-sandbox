import {computed, inject, Injectable} from '@angular/core';
import {BreadcrumbItem, NavSection, ShellContext} from '@cerbeor/sandbox-ui/layout';
import {Store} from '@ngrx/store';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {selectCurrentTenant} from '../../core/store/tenant/tenant.selectors';
import {EhrNavItem, NAV_SECTIONS} from './nav-items';

/**
 * The shell's navigation and breadcrumb for EHR. Context is read from the url
 * (/t/:tenantId/f/:facilityId) and changed by navigating, never by a dropdown.
 */
@Injectable()
export class EhrShellContext implements ShellContext {
  private readonly store = inject(Store);
  private readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  private readonly tenant = this.store.selectSignal(selectCurrentTenant);
  private readonly facility = this.store.selectSignal(selectCurrentFacility);

  /**
   * Resolves each item's link against the current context and hides sections
   * whose scope is not reachable yet (no tenant, or no facility).
   */
  readonly navSections = computed<NavSection[]>(() => {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const hasTenant = tenantId > 0;
    const hasFacility = hasTenant && facilityId > 0;

    return NAV_SECTIONS.filter((section) => {
      if (section.scope === 'tenant') return hasTenant;
      if (section.scope === 'facility') return hasFacility;
      return true;
    }).map((section) => ({
      title: section.title,
      items: section.items.map((item) => ({
        label: item.label,
        icon: item.icon,
        tooltip: item.tooltip,
        pending: item.pending,
        link: resolveLink(item, tenantId, facilityId),
      })),
    }));
  });

  readonly breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const crumbs: BreadcrumbItem[] = [{label: 'Tenants', link: '/tenants'}];
    if (tenantId > 0) {
      crumbs.push({
        label: this.tenant()?.nameDisplay ?? `Tenant ${tenantId}`,
        icon: 'pi pi-building',
        link: ['/t', tenantId, 'facilities'],
        current: true,
      });
    }
    if (tenantId > 0 && facilityId > 0) {
      crumbs.push({
        label: this.facility()?.nameDisplay ?? `Facility ${facilityId}`,
        icon: 'pi pi-sitemap',
        link: ['/t', tenantId, 'f', facilityId, 'dashboard'],
        current: true,
      });
    }
    return crumbs;
  });
}

function resolveLink(item: EhrNavItem, tenantId: number, facilityId: number): unknown[] {
  switch (item.scope) {
    case 'tenant':
      return ['/t', tenantId, ...item.path];
    case 'facility':
      // Facility sections are hidden without a facility; a non-navigating
      // link avoids a surprising redirect if one is ever shown.
      if (facilityId <= 0) return [];
      return ['/t', tenantId, 'f', facilityId, ...item.path];
    default: {
      // Context-free pages keep the deepest prefix currently selected, so
      // visiting Home or Tenants never drops the tenant or facility.
      if (!item.tenantScopable || tenantId <= 0) {
        return item.path;
      }
      const tail = item.path.map((segment) => segment.replace(/^\//, ''));
      return facilityId > 0 ? ['/t', tenantId, 'f', facilityId, ...tail] : ['/t', tenantId, ...tail];
    }
  }
}
