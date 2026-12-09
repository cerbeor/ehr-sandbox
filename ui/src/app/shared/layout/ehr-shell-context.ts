import {computed, inject, Injectable, signal} from '@angular/core';
import {BreadcrumbItem, NavSection, ShellContext} from '@cerbeor/sandbox-ui/layout';
import {Store} from '@ngrx/store';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {EhrNavItem, EhrNavSection, NAV_SECTIONS} from './nav-items';

/**
 * The shell's navigation for EHR. Context is read from the url
 * (/t/:tenantId/f/:facilityId) and changed by navigating: the top bar's
 * dropdowns (ContextSwitcherComponent) navigate too.
 */
@Injectable()
export class EhrShellContext implements ShellContext {
  private readonly store = inject(Store);
  private readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  /**
   * Resolves each item's link against the current context and hides sections
   * whose scope is not reachable yet (no tenant, or no facility), nested
   * sections included: without a facility, the Facility group inside Tenant
   * goes, and School, Messaging and Quality inside it with it.
   */
  readonly navSections = computed<NavSection[]>(() => {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const hasTenant = tenantId > 0;
    const hasFacility = hasTenant && facilityId > 0;

    const resolve = (sections: EhrNavSection[]): NavSection[] =>
      sections
        .filter((section) => {
          if (section.scope === 'tenant') return hasTenant;
          if (section.scope === 'facility') return hasFacility;
          return true;
        })
        .map((section) => ({
          title: section.title,
          placement: section.placement,
          items: section.items.map((item) => ({
            label: item.label,
            icon: item.icon,
            tooltip: item.tooltip,
            pending: item.pending,
            link: resolveLink(item, tenantId, facilityId),
          })),
          ...(section.sections ? {sections: resolve(section.sections)} : {}),
        }));

    return resolve(NAV_SECTIONS);
  });

  /** Empty: the context is shown by the top bar's switcher (ContextSwitcherComponent) instead. */
  readonly breadcrumbs = signal<BreadcrumbItem[]>([]).asReadonly();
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
