import {Router} from '@angular/router';
import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aGroup, aHumanName, anIdentifier, aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds, setSelector} from '../../../../testing';
import {SCHOOL_CLASS_CODE} from '../../../core/models';
import {FhirResourceService} from '../../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../../core/services/group.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {adapter as groupAdapter, initialState as groupInitial} from '../../../core/store/group/group.reducer';
import {selectGroupsLoading} from '../../../core/store/group/group.selectors';
import {selectRouteFacilityId} from '../../../core/store/router.selectors';
import {GroupDashboardComponent} from './group-dashboard.component';

type Harness = ComponentHarness<GroupDashboardComponent>;

describe('GroupDashboardComponent', () => {
  const ada = aPatient({
    id: 31,
    names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})],
    identifiers: [anIdentifier({type: 'SS', value: '123'}), anIdentifier({type: 'MR', value: 'MRN-31'})],
  });
  const groups = [
    aGroup({id: 11, name: 'Asthma cohort', patientList: [ada], immunizationRegistry: {id: 2, name: 'IIS A'} as never}),
    aGroup({id: 12, name: 'Flu cohort', patientList: []}),
  ];

  let groupService: jasmine.SpyObj<GroupService>;
  let fhirResources: jasmine.SpyObj<FhirResourceService>;

  async function render(groupId?: number, facilityGroups = groups): Promise<Harness> {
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
    return renderComponent(GroupDashboardComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: FhirResourceService, useValue: fhirResources},
      ],
      state: {
        route: {tenantId: 1, facilityId: 2, groupId},
        group: groupAdapter.setAll(facilityGroups, groupInitial),
      },
    });
  }

  function navigateSpy(h: Harness): jasmine.Spy {
    return spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
  }

  function panelTitles(h: Harness): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  function toasts(h: Harness): jasmine.Spy {
    return spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  }

  it('lays the groups out as a dashboard, as in the old UI', async () => {
    const h = await render();
    expect(panelTitles(h)).toEqual(['Groups', 'Group members', 'Group details', 'Bulk import']);
    expect(h.component.rows().map((r) => [r.name, r.members, r.iis])).toEqual([
      ['Asthma cohort', 1, 'IIS A'],
      ['Flu cohort', 0, ''],
    ]);
  });

  it('leaves the school classes to their own page', async () => {
    const h = await render(undefined, [...groups, aGroup({id: 14, name: '5th grade A', code: SCHOOL_CLASS_CODE})]);
    expect(h.component.rows().map((r) => r.name)).toEqual(['Asthma cohort', 'Flu cohort']);
  });

  it("loads the facility's groups, again when the facility changes", async () => {
    const h = await render();
    const dispatches = recordDispatches(h.store);
    setSelector(h.store, selectRouteFacilityId, 3);
    h.detectChanges();
    expect(dispatches.actions).toEqual([GroupActions.loadGroups({tenantId: 1, facilityId: 3})]);
  });

  describe('with no group picked', () => {
    it('asks for a pick in the group panels and shows no group tools', async () => {
      const h = await render();
      expect(h.component.group()).toBeUndefined();
      expect(h.queryAll<HTMLElement>('.placeholder').map((e) => e.textContent?.trim())).toEqual([
        'Pick a group in the table.',
        'Pick a group in the table.',
        'Pick a group in the table.',
      ]);
      expect(h.query('sui-record-tools')).toBeNull();
      expect(h.query('app-bulk-importer')).toBeNull();
    });

    it('picks a group from the table through the url', async () => {
      const h = await render();
      const navigate = navigateSpy(h);
      h.component.select(h.component.rows()[1]);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 12]);
    });
  });

  describe('with a group picked', () => {
    it("shows its members, details and bulk import", async () => {
      const h = await render(11);
      expect(h.component.group()?.name).toBe('Asthma cohort');
      expect(h.component.members().map((m) => [m.mrn, m.name])).toEqual([['MRN-31', 'Ada Lovelace']]);
      expect(h.component.iisName()).toBe('IIS A');
      expect(h.query('app-bulk-importer')).not.toBeNull();
    });

    it("opens its row in the groups table on the group's tools", async () => {
      const h = await render(11);
      const tools = h.queryAll<HTMLButtonElement>('.panel--groups sui-record-tools button');
      expect(tools.map((b) => b.getAttribute('aria-label'))).toEqual(['Open', 'Edit', 'Add patient', 'FHIR', 'IIS refresh', 'JSON']);
      expect(tools.some((b) => b.disabled)).toBeFalse();
    });

    it('runs each tool on the picked group', async () => {
      const h = await render(11);
      fhirResources.getGroupResource.and.returnValue(of('{"resourceType":"Group"}'));
      groupService.refreshGroup.and.returnValue(of(groups[0]));

      h.component.onTool('edit');
      expect(h.component.editingGroup()?.id).toBe(11);
      h.component.onTool('addPatient');
      expect(h.component.pickerOpen()).toBeTrue();
      h.component.onTool('fhir');
      expect(fhirResources.getGroupResource).toHaveBeenCalledWith(1, 2, 11);
      h.component.onTool('refresh');
      expect(groupService.refreshGroup).toHaveBeenCalledWith(1, 2, 11);
      h.component.onTool('json');
      expect(h.component.jsonTitle()).toBe('JSON');
      const navigate = navigateSpy(h);
      h.component.onTool('open');
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 11, 'details']);
    });

    it('clicks through from a row tool button', async () => {
      const h = await render(11);
      h.queryAll<HTMLButtonElement>('.panel--groups sui-record-tools button').find((b) => b.getAttribute('aria-label') === 'Edit')!.click();
      expect(h.component.formOpen()).toBeTrue();
    });

    it('un-picks it when its row is clicked again', async () => {
      const h = await render(11);
      const navigate = navigateSpy(h);
      h.component.select(h.component.rows()[0]);
      expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups']);
    });

    it('says when the picked group is not in this facility', async () => {
      const h = await render(99);
      expect(h.component.pickHint()).toBe('This group is not in this facility.');
    });

    it('says the group is loading while the groups load', async () => {
      const h = await render(11);
      setSelector(h.store, selectGroupsLoading, true);
      expect(h.component.pickHint()).toBe('Loading group…');
    });

    it('removes a member and stores the updated group', async () => {
      const h = await render(11);
      const updated = {...groups[0], patientList: []};
      groupService.removeMember.and.returnValue(of(updated));
      const dispatches = recordDispatches(h.store);
      const toast = toasts(h);

      h.component.removeMember(h.component.members()[0]);

      expect(groupService.removeMember).toHaveBeenCalledWith(1, 2, 11, 31);
      expect(dispatches.actions).toEqual([GroupActions.loadGroupSuccess({group: updated})]);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Member removed'}));
    });

    it('reports a failed IIS refresh', async () => {
      const h = await render(11);
      groupService.refreshGroup.and.returnValue(throwError(() => new Error('IIS down')));
      const toast = toasts(h);

      h.component.refreshGroup();

      expect(groupService.refreshGroup).toHaveBeenCalledWith(1, 2, 11);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Refresh failed', detail: 'IIS down'}));
    });

    it('stores a refreshed group', async () => {
      const h = await render(11);
      groupService.refreshGroup.and.returnValue(of(groups[0]));
      const dispatches = recordDispatches(h.store);
      h.component.refreshGroup();
      expect(dispatches.actions).toEqual([GroupActions.loadGroupSuccess({group: groups[0]})]);
    });

    it('shows its FHIR resource and its JSON under their own titles', async () => {
      const h = await render(11);
      fhirResources.getGroupResource.and.returnValue(of('{"resourceType":"Group"}'));

      h.component.viewFhirResource();
      expect(fhirResources.getGroupResource).toHaveBeenCalledWith(1, 2, 11);
      expect([h.component.jsonTitle(), h.component.jsonText(), h.component.jsonViewer()?.visible()]).toEqual([
        'FHIR resource',
        '{"resourceType":"Group"}',
        true,
      ]);

      h.component.viewJson();
      expect(h.component.jsonTitle()).toBe('JSON');
      expect(JSON.parse(h.component.jsonText()).name).toBe('Asthma cohort');
    });

    it('edits it and adds patients to it', async () => {
      const h = await render(11);
      h.component.openEdit();
      expect([h.component.formOpen(), h.component.editingGroup()?.id]).toEqual([true, 11]);

      const dispatches = recordDispatches(h.store);
      const navigate = navigateSpy(h);
      h.component.onSaved(groups[0]);
      expect(h.component.formOpen()).toBeFalse();
      expect(dispatches.actions).toEqual([GroupActions.refresh()]);
      expect(navigate).not.toHaveBeenCalled();

    });

    it("adds patients from the members panel's header (the table's toolbar), until the picker says Done", async () => {
      const h = await render(11);
      const button = h
        .queryAll<HTMLButtonElement>('.panel--members .panel-header p-button button')
        .find((b) => b.textContent?.includes('Add patient'));
      button!.click();
      h.detectChanges();
      expect(h.component.pickerOpen()).toBeTrue();

      const picker = h.fixture.debugElement.query((d) => d.name === 'app-group-picker');
      (picker.componentInstance as {closed: {emit(): void}}).closed.emit();
      expect(h.component.pickerOpen()).toBeFalse();
    });
  });

  it("offers New group in the groups panel's header (the table's toolbar)", async () => {
    const h = await render();
    const button = h.queryAll<HTMLButtonElement>('.panel--groups .panel-header p-button button').find((b) => b.textContent?.includes('New group'));
    expect(button).toBeDefined();
    expect(h.queryAll('.page-header p-button').length).toBe(0);
    button!.click();
    expect(h.component.formOpen()).toBeTrue();
  });

  it('picks a group it just created', async () => {
    const h = await render();
    const navigate = navigateSpy(h);
    h.component.create();
    expect([h.component.formOpen(), h.component.editingGroup()]).toEqual([true, undefined]);

    h.component.onSaved(13);

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'groups', 13]);
  });

  it('does nothing without a picked group', async () => {
    const h = await render();
    h.component.openEdit();
    h.component.addPatient();
    h.component.refreshGroup();
    h.component.viewFhirResource();
    h.component.viewJson();
    expect([h.component.formOpen(), h.component.pickerOpen(), h.component.jsonViewer()?.visible()]).toEqual([false, false, false]);
    expect(groupService.refreshGroup).not.toHaveBeenCalled();
    expect(fhirResources.getGroupResource).not.toHaveBeenCalled();
  });
});
