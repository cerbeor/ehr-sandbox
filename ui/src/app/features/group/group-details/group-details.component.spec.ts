import {Router} from '@angular/router';
import {of} from 'rxjs';
import {aGroup, aHumanName, anIdentifier, aPatient, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {FhirResourceService} from '../../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../../core/services/group.service';
import {adapter as groupAdapter, initialState as groupInitial} from '../../../core/store/group/group.reducer';
import {GroupDetailsComponent} from './group-details.component';

type Harness = ComponentHarness<GroupDetailsComponent>;

describe('GroupDetailsComponent', () => {
  const ada = aPatient({
    id: 31,
    names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})],
    identifiers: [anIdentifier({type: 'MR', value: 'MRN-31'})],
  });
  const asthma = aGroup({
    id: 11,
    name: 'Asthma cohort',
    type: 'person',
    patientList: [ada],
    immunizationRegistry: {id: 2, name: 'IIS A'} as never,
  });

  let groupService: jasmine.SpyObj<GroupService>;
  let fhirResources: jasmine.SpyObj<FhirResourceService>;

  async function render(groupId: number): Promise<Harness> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', [
      'refreshGroup',
      'removeMember',
      'groupBulkImportKickoff',
      'getGroupBulkImportStatus',
      'groupBulkImportStatusForceRefresh',
    ]);
    // The bulk importer reads the group's import when it shows: none.
    groupService.getGroupBulkImportStatus.and.returnValue(of(null) as never);
    fhirResources = jasmine.createSpyObj<FhirResourceService>('FhirResourceService', ['getGroupResource']);
    return renderComponent(GroupDetailsComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: FhirResourceService, useValue: fhirResources},
      ],
      state: {
        route: {tenantId: 1, facilityId: 2, groupId},
        group: groupAdapter.setAll([asthma, aGroup({id: 12, name: 'Flu cohort'})], groupInitial),
      },
    });
  }

  function panelTitles(h: Harness): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  it('shows the group like the facility details page: actions, details, members, bulk import', async () => {
    const h = await render(11);

    expect(h.text('h1')).toBe('Asthma cohort');
    expect(panelTitles(h)).toEqual(['Actions', 'Group details', 'Group members', 'Bulk import']);
    expect(h.query('.page.scope-group')).not.toBeNull();
    expect(h.component.facts()).toEqual([
      {label: 'Members', value: 1},
      {label: 'Remote IIS', value: 'IIS A'},
      {label: 'Characteristics', value: 0},
    ]);
    expect(h.text('app-group-members tbody')).toContain('Ada Lovelace');
    expect(h.text('app-group-info')).toContain('IIS A');
  });

  it("offers the group's actions, without Open, and runs them", async () => {
    const h = await render(11);
    const labels = h.queryAll<HTMLButtonElement>('.panel--tools button').map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Edit group', 'Add patient', 'FHIR', 'IIS refresh', 'JSON']);

    fhirResources.getGroupResource.and.returnValue(of('{"resourceType":"Group"}'));
    h.queryAll<HTMLButtonElement>('.panel--tools button').find((b) => b.textContent?.includes('FHIR'))!.click();
    expect(fhirResources.getGroupResource).toHaveBeenCalledWith(1, 2, 11);
    expect(h.component.jsonTitle()).toBe('FHIR resource');

    h.queryAll<HTMLButtonElement>('.panel--tools button').find((b) => b.textContent?.includes('Edit group'))!.click();
    expect(h.component.editingGroup()?.id).toBe(11);
  });

  it('opens the add-patient picker from the members table', async () => {
    const h = await render(11);
    h.queryAll<HTMLButtonElement>('.panel--members button').find((b) => b.textContent?.includes('Add patient'))!.click();
    expect(h.component.pickerOpen()).toBeTrue();
  });

  it('goes back to the groups dashboard with this group picked', async () => {
    const h = await render(11);
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
    h.queryAll<HTMLButtonElement>('.header-actions button').find((b) => b.textContent?.includes('All groups'))!.click();
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 11]);
  });

  it("opens a member's patient dashboard from the member's row", async () => {
    const h = await render(11);
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);

    h.queryAll<HTMLTableRowElement>('app-group-members tbody tr').find((tr) => tr.textContent?.includes('Ada Lovelace'))!.click();
    h.detectChanges();
    h.query<HTMLButtonElement>('app-group-members sui-record-tools button[aria-label="Open patient"]')!.click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'patients', h.component.members()[0].id]);
  });

  it('says when the group is not in this facility', async () => {
    const h = await render(99);
    expect(h.text('.placeholder')).toBe('This group is not in this facility.');
    expect(h.query('app-dashboard-panel')).toBeNull();
  });
});
