import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {GroupService} from '../../../core/services/group.service';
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
});
