/**
 * Where to go when the user picks another tenant or facility in the top bar.
 *
 * The page the user is on is kept, minus anything that belongs to the old
 * context: the path is cut at its first id (a patient, a group…), and query
 * parameters are dropped. Switching from /t/1/f/2/patients/9/vaccinations to
 * facility 5 gives /t/1/f/5/patients.
 */

/** Pages mounted at the root, under a tenant and under a facility (see app.routes.ts). */
const CONTEXT_FREE = new Set(['home', 'tenants', 'settings']);

interface ParsedUrl {
  /** Segments after /t/:tenantId[/f/:facilityId], or the whole path outside a tenant. */
  tail: string[];
  inTenant: boolean;
  inFacility: boolean;
}

function parse(url: string): ParsedUrl {
  const segments = url.split(/[?#]/)[0].split('/').filter((s) => s.length > 0);
  const inTenant = segments[0] === 't' && segments.length > 1;
  const inFacility = inTenant && segments[2] === 'f' && segments.length > 3;
  const tail = segments.slice(inFacility ? 4 : inTenant ? 2 : 0);
  return {tail, inTenant, inFacility};
}

/** The tail up to (not including) its first id: ids belong to the old context. */
function upToFirstId(tail: string[]): string[] {
  const firstId = tail.findIndex((segment) => /^\d+$/.test(segment));
  return firstId < 0 ? tail : tail.slice(0, firstId);
}

/**
 * Router commands for switching to `tenantId`. Tenant pages are kept. A
 * facility page goes to the new tenant's `lastFacilityId` when there is one
 * (keeping the page), else to its facility list; so do pages outside a
 * tenant. Context-free pages are kept when no facility applies.
 */
export function tenantSwitchCommands(url: string, tenantId: number, lastFacilityId?: number): unknown[] {
  const {tail, inTenant, inFacility} = parse(url);
  const kept = upToFirstId(tail);
  const tenantPage = inTenant && !inFacility && kept.length > 0;
  if (lastFacilityId !== undefined && !tenantPage) {
    return facilitySwitchCommands(url, tenantId, lastFacilityId);
  }
  const keepable = inFacility || !inTenant ? CONTEXT_FREE.has(kept[0]) : kept.length > 0;
  return keepable ? ['/t', tenantId, ...kept] : ['/t', tenantId, 'facilities'];
}

/**
 * Router commands for switching to `patientId` of the current facility. The
 * patient page is kept, minus what belongs to the old patient:
 * /t/1/f/2/dashboard/patients/9 gives …/dashboard/patients/12, and
 * /t/1/f/2/patients/9/vaccinations/3 gives …/patients/12.
 */
export function patientSwitchCommands(url: string, tenantId: number, facilityId: number, patientId: number): unknown[] {
  const {tail, inFacility} = parse(url);
  const at = tail.findIndex((segment, i) => segment === 'patients' && /^\d+$/.test(tail[i + 1] ?? ''));
  const base = inFacility && at >= 0 ? tail.slice(0, at + 1) : ['patients'];
  return ['/t', tenantId, 'f', facilityId, ...base, patientId];
}

/**
 * Router commands for switching to `facilityId` of `tenantId`. A facility page
 * is kept; from anywhere else the new facility's dashboard opens.
 */
export function facilitySwitchCommands(url: string, tenantId: number, facilityId: number): unknown[] {
  const {tail, inFacility} = parse(url);
  const kept = inFacility ? upToFirstId(tail) : [];
  return ['/t', tenantId, 'f', facilityId, ...(kept.length > 0 ? kept : ['dashboard'])];
}

/** Whether `url` is a facility's groups page (`/t/:t/f/:f/groups[/:groupId]`). */
export function isGroupsPage(url: string): boolean {
  const {tail, inFacility} = parse(url);
  return inFacility && tail[0] === 'groups';
}

/**
 * Router commands for picking `groupId` of the current facility: its groups
 * dashboard with it picked, or its own page when `url` is a group's page.
 */
export function groupSwitchCommands(tenantId: number, facilityId: number, groupId: number, url = ''): unknown[] {
  const commands = ['/t', tenantId, 'f', facilityId, 'groups', groupId];
  return isGroupDetailsPage(url) ? [...commands, 'details'] : commands;
}

/** A group's own page: `/t/:t/f/:f/groups/:groupId/details`. */
export function isGroupDetailsPage(url: string): boolean {
  const {tail, inFacility} = parse(url);
  return inFacility && tail[0] === 'groups' && tail[2] === 'details';
}
