import {facilitySwitchCommands, groupSwitchCommands, isGroupsPage, patientSwitchCommands, tenantSwitchCommands} from './context-url';

describe('context-url', () => {
  describe('tenantSwitchCommands', () => {
    const cases: [string, unknown[]][] = [
      // Tenant pages follow, down to the page itself.
      ['/t/1/facilities', ['/t', 7, 'facilities']],
      ['/t/1/clinicians', ['/t', 7, 'clinicians']],
      ['/t/1/clinicians/12/edit', ['/t', 7, 'clinicians']],
      // Context-free pages follow from any depth.
      ['/t/1/f/2/home', ['/t', 7, 'home']],
      ['/t/1/settings', ['/t', 7, 'settings']],
      ['/tenants', ['/t', 7, 'tenants']],
      // A facility page cannot: the facility belongs to the old tenant.
      ['/t/1/f/2/patients/9', ['/t', 7, 'facilities']],
      ['/t/1/f/2/dashboard', ['/t', 7, 'facilities']],
      // Pages with no tenant meaning, or no page at all.
      ['/first-steps', ['/t', 7, 'facilities']],
      ['/', ['/t', 7, 'facilities']],
      ['/t/1', ['/t', 7, 'facilities']],
    ];

    for (const [url, expected] of cases) {
      it(`goes from ${url} to ${expected.join('/')}`, () => {
        expect(tenantSwitchCommands(url, 7)).toEqual(expected);
      });
    }

    it('drops query parameters and fragments', () => {
      expect(tenantSwitchCommands('/t/1/clinicians?page=2#top', 7)).toEqual(['/t', 7, 'clinicians']);
    });

    describe('with a last used facility in the new tenant', () => {
      const cases: [string, unknown[]][] = [
        // A facility page follows into that facility.
        ['/t/1/f/2/patients/9', ['/t', 7, 'f', 5, 'patients']],
        ['/t/1/f/2/home', ['/t', 7, 'f', 5, 'home']],
        // A patient picked on the dashboard stays behind: dashboard/patients has no route.
        ['/t/1/f/2/dashboard/patients/9', ['/t', 7, 'f', 5, 'dashboard']],
        // From outside a tenant, or a bare tenant url, its dashboard opens.
        ['/tenants', ['/t', 7, 'f', 5, 'dashboard']],
        ['/', ['/t', 7, 'f', 5, 'dashboard']],
        ['/t/1', ['/t', 7, 'f', 5, 'dashboard']],
        // A tenant page stays a tenant page.
        ['/t/1/clinicians/12', ['/t', 7, 'clinicians']],
        ['/t/1/facilities', ['/t', 7, 'facilities']],
      ];

      for (const [url, expected] of cases) {
        it(`goes from ${url} to ${expected.join('/')}`, () => {
          expect(tenantSwitchCommands(url, 7, 5)).toEqual(expected);
        });
      }
    });
  });

  describe('facilitySwitchCommands', () => {
    const cases: [string, unknown[]][] = [
      // The facility page is kept, minus what belongs to the old facility.
      ['/t/1/f/2/patients', ['/t', 1, 'f', 5, 'patients']],
      ['/t/1/f/2/patients/9/vaccinations', ['/t', 1, 'f', 5, 'patients']],
      // The bug: a patient picked on the dashboard gave dashboard/patients, which has no route,
      // so the router's catch-all sent the user home.
      ['/t/1/f/2/dashboard/patients/9', ['/t', 1, 'f', 5, 'dashboard']],
      ['/t/1/f/2/dashboard/patients/9?tab=history', ['/t', 1, 'f', 5, 'dashboard']],
      ['/t/1/f/2/groups/4/details', ['/t', 1, 'f', 5, 'groups']],
      ['/t/1/f/2/fhir/client', ['/t', 1, 'f', 5, 'fhir']],
      ['/t/1/f/2/home', ['/t', 1, 'f', 5, 'home']],
      ['/t/1/f/2', ['/t', 1, 'f', 5, 'dashboard']],
      // From a tenant or global page, the new facility's dashboard opens.
      ['/t/1/facilities', ['/t', 1, 'f', 5, 'dashboard']],
      ['/t/1/clinicians', ['/t', 1, 'f', 5, 'dashboard']],
      ['/home', ['/t', 1, 'f', 5, 'dashboard']],
    ];

    for (const [url, expected] of cases) {
      it(`goes from ${url} to ${expected.join('/')}`, () => {
        expect(facilitySwitchCommands(url, 1, 5)).toEqual(expected);
      });
    }
  });

  describe('patientSwitchCommands', () => {
    const cases: [string, unknown[]][] = [
      // The patient page is kept, minus what belongs to the old patient.
      ['/t/1/f/2/patients/9', ['/t', 1, 'f', 2, 'patients', 12]],
      ['/t/1/f/2/patients/9/vaccinations/3', ['/t', 1, 'f', 2, 'patients', 12]],
      ['/t/1/f/2/dashboard/patients/9', ['/t', 1, 'f', 2, 'dashboard', 'patients', 12]],
      ['/t/1/f/2/dashboard/patients/9?tab=history', ['/t', 1, 'f', 2, 'dashboard', 'patients', 12]],
      // Without a patient in the url, the patient's own page opens.
      ['/t/1/f/2/dashboard', ['/t', 1, 'f', 2, 'patients', 12]],
      ['/home', ['/t', 1, 'f', 2, 'patients', 12]],
    ];

    for (const [url, expected] of cases) {
      it(`goes from ${url} to ${expected.join('/')}`, () => {
        expect(patientSwitchCommands(url, 1, 2, 12)).toEqual(expected);
      });
    }
  });

  describe('isGroupsPage', () => {
    it("is true on a facility's groups pages only", () => {
      expect(isGroupsPage('/t/1/f/2/groups')).toBeTrue();
      expect(isGroupsPage('/t/1/f/2/groups/5?tab=x')).toBeTrue();
      expect(isGroupsPage('/t/1/f/2/patients/5')).toBeFalse();
      expect(isGroupsPage('/t/1/groups')).toBeFalse();
      expect(isGroupsPage('/groups')).toBeFalse();
    });
  });

  describe('groupSwitchCommands', () => {
    it("opens the facility's groups dashboard with the group picked", () => {
      expect(groupSwitchCommands(1, 2, 5)).toEqual(['/t', 1, 'f', 2, 'groups', 5]);
    });

    it("stays on a group's own page", () => {
      expect(groupSwitchCommands(1, 2, 5, '/t/1/f/2/groups/4/details')).toEqual(['/t', 1, 'f', 2, 'groups', 5, 'details']);
      expect(groupSwitchCommands(1, 2, 5, '/t/1/f/2/groups/4')).toEqual(['/t', 1, 'f', 2, 'groups', 5]);
    });
  });
});
