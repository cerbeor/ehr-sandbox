import {Tenant} from '../../models';

/**
 * How a tenant is shown in menus, choosers and headers: its alias when it
 * has one (not blank), else its name, else "Tenant <id>". Flavors are still
 * read from the name (tenant-flavors.ts), never from the alias.
 */
export function tenantLabel(tenant: Pick<Tenant, 'id' | 'nameDisplay' | 'alias'> | null | undefined): string {
  if (!tenant) return '';
  return tenant.alias?.trim() || tenant.nameDisplay?.trim() || `Tenant ${tenant.id ?? ''}`.trim();
}
