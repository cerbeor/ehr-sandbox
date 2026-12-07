import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aGroup, ComponentHarness, renderComponent, resetFixtureIds, setSelector} from '../../../../testing';
import {GroupService} from '../../../core/services/group.service';
import {selectGroupEntities} from '../../../core/store/group/group.selectors';
import {BulkImporterComponent} from './bulk-importer.component';

describe('BulkImporterComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;
  let h: ComponentHarness<BulkImporterComponent>;
  let toast: jasmine.Spy;

  beforeEach(async () => {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', [
      'groupBulkImportKickoff',
      'getGroupBulkImportStatus',
      'groupBulkImportStatusForceRefresh',
    ]);
    h = await renderComponent(BulkImporterComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {groupId: 3},
    });
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  });

  function buttons(): HTMLButtonElement[] {
    return h.queryAll<HTMLButtonElement>('.bulk-actions p-button button');
  }

  it('starts with no status and no result to view', () => {
    expect(h.text('.placeholder')).toBe('No import has been started for this group.');
    expect(buttons().map((b) => [b.textContent?.trim(), b.disabled])).toEqual([
      ['Initiate import', false],
      ['Check status', false],
      ['Force refresh', false],
      ['View result', true],
      ['Compare and merge', true],
    ]);
  });

  it('kicks an import off and shows its status', () => {
    groupService.groupBulkImportKickoff.and.returnValue(of({status: 'in-progress', lastAttemptCount: 1}));
    h.component.kickoff();
    h.detectChanges();
    expect(groupService.groupBulkImportKickoff).toHaveBeenCalledWith(1, 2, 3);
    expect(h.text('.bulk-status')).toContain('in-progress');
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Import kicked off'}));
  });

  it('reports a failed kickoff', () => {
    groupService.groupBulkImportKickoff.and.returnValue(throwError(() => new Error('No IIS')));
    h.component.kickoff();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Kickoff failed', detail: 'No IIS'}));
  });

  it('checks the status, forced or not, and opens a finished result', () => {
    groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'in-progress'}));
    groupService.groupBulkImportStatusForceRefresh.and.returnValue(of({status: 'completed', result: '{"output":[]}'}));

    h.component.checkStatus(false);
    expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledWith(1, 2, 3);
    h.component.viewResult();
    expect(h.component.resultOpen()).toBeFalse();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'No result available'}));

    h.component.checkStatus(true);
    expect(groupService.groupBulkImportStatusForceRefresh).toHaveBeenCalledWith(1, 2, 3);
    h.component.viewResult();
    expect([h.component.resultOpen(), h.component.resultText()]).toEqual([true, '{"output":[]}']);
  });

  it('reports a failed status check', () => {
    groupService.getGroupBulkImportStatus.and.returnValue(throwError(() => new Error('Gone')));
    h.component.checkStatus(false);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Status check failed', detail: 'Gone'}));
  });

  it("forgets the previous group's status for another group", () => {
    groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'completed', result: '{}'}));
    h.component.checkStatus(false);
    h.component.viewResult();

    h.fixture.componentRef.setInput('groupId', 4);
    h.detectChanges();

    expect([h.component.importStatus(), h.component.resultOpen()]).toEqual([null, false]);
  });

  describe('Compare and merge', () => {
    const manifest = JSON.stringify({output: [{type: 'Patient', url: 'http://iis/bulk/Patient.ndjson'}]});

    it('opens on a result that lists files, named after the group', () => {
      setSelector(h.store, selectGroupEntities, {3: aGroup({id: 3, name: 'Cohort A'})});
      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'completed', result: manifest}));
      h.component.checkStatus(false);
      h.detectChanges();
      expect(buttons().find((b) => b.textContent?.trim() === 'Compare and merge')?.disabled).toBeFalse();

      h.component.compare();

      expect(h.component.compareTarget()).toEqual({tenantId: 1, facilityId: 2, groupId: 3, label: 'Cohort A', result: manifest});
    });

    it('stays off for a result that lists no file, and names an unknown group by its id', () => {
      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'completed', result: '{"output":[]}'}));
      h.component.checkStatus(false);
      expect(h.component.canCompare()).toBeFalse();

      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'completed', result: manifest}));
      h.component.checkStatus(false);
      h.component.compare();
      expect(h.component.compareTarget()?.label).toBe('Group 3');

      h.fixture.componentRef.setInput('groupId', 4);
      h.detectChanges();
      expect(h.component.compareTarget()).toBeNull();
    });

    it('does nothing without a result', () => {
      h.component.compare();
      expect(h.component.compareTarget()).toBeNull();
    });
  });
});
