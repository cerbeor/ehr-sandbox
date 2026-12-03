import {Injectable} from '@angular/core';

/** localStorage key: a JSON object mapping tenant ids to their last facility id. */
export const LAST_FACILITY_KEY = 'ehr-last-facility';

/**
 * Remembers, per tenant, the last facility the user worked in, so switching
 * tenant can go back to it instead of the tenant's facility list.
 *
 * ContextEffects records a facility once it has loaded and forgets it when it
 * fails to load (deleted, or a restarted in-memory database reusing ids).
 * Kept in localStorage; without storage the app simply forgets.
 */
@Injectable({providedIn: 'root'})
export class LastFacilityService {
  get(tenantId: number): number | undefined {
    const facilityId = this.read()[tenantId];
    return typeof facilityId === 'number' && facilityId > 0 ? facilityId : undefined;
  }

  remember(tenantId: number, facilityId: number): void {
    if (tenantId <= 0 || facilityId <= 0 || this.get(tenantId) === facilityId) return;
    this.write({...this.read(), [tenantId]: facilityId});
  }

  /** Forgets `facilityId` for `tenantId`, if it is the one remembered. */
  forget(tenantId: number, facilityId: number): void {
    if (this.get(tenantId) !== facilityId) return;
    const {[tenantId]: _forgotten, ...rest} = this.read();
    this.write(rest);
  }

  private read(): Record<number, unknown> {
    try {
      const stored: unknown = JSON.parse(this.storage?.getItem(LAST_FACILITY_KEY) ?? '{}');
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<number, unknown>) : {};
    } catch {
      // Corrupt entry: start again.
      return {};
    }
  }

  private write(value: Record<number, unknown>): void {
    try {
      this.storage?.setItem(LAST_FACILITY_KEY, JSON.stringify(value));
    } catch {
      // Quota or blocked storage: the choice just isn't kept.
    }
  }

  /** localStorage throws when access is blocked (private mode, disabled site data). */
  private get storage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }
}
