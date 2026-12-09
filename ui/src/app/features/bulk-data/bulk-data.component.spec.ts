import {TestBed} from '@angular/core/testing';
import {MessageService} from 'primeng/api';
import {Observable, of, throwError} from 'rxjs';
import {aGroup, aRegistry, ComponentHarness, recordDispatches, renderComponent, setSelector} from '../../../testing';
import {BulkImportStatus} from '../../core/models';
import {FhirBulkService} from '../../core/services/fhir/fhir-bulk.service';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {selectPlainGroups} from '../../core/store/group/group.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistry} from '../../core/store/registry/registry.selectors';
import {BulkDataComponent} from './bulk-data.component';

describe('BulkDataComponent', () => {
  let groups: jasmine.SpyObj<GroupService>;
  let bulk: jasmine.SpyObj<FhirBulkService>;
  let h: ComponentHarness<BulkDataComponent>;
  let toast: jasmine.Spy;

  const status: BulkImportStatus = {status: 'Done', lastAttemptCount: 1, result: '{"output":[]}'};
  const failure = (error: unknown) => throwError(() => error) as Observable<never>;

  beforeEach(async () => {
    groups = jasmine.createSpyObj<GroupService>('GroupService', [
      'groupBulkImportKickoff',
      'getGroupBulkImportStatus',
      'groupBulkImportStatusForceRefresh',
    ]);
    // The bulk importer reads the group's import when it shows: none.
    groups.getGroupBulkImportStatus.and.returnValue(of(null) as never);
    bulk = jasmine.createSpyObj<FhirBulkService>('FhirBulkService', [
      'groupExportAsynch',
      'groupExportSynch',
      'groupExportStatus',
      'groupExportDelete',
      'groupNdJson',
      'loadNdJson',
      'loadJson',
    ]);
    h = await renderComponent(BulkDataComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      providers: [
        {provide: GroupService, useValue: groups},
        {provide: FhirBulkService, useValue: bulk},
      ],
    });
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  });

  it("offers group import, FHIR $export and NDJSON tabs, and loads the facility's groups and the registries", () => {
    expect(h.queryAll<HTMLElement>('p-tab').map((tab) => tab.textContent?.trim())).toEqual([
      'Group Import',
      'FHIR $export',
      'NDJSON',
    ]);
    // The first instance dispatched before the recorder existed: create another.
    const dispatched = recordDispatches(h.store);
    TestBed.createComponent(BulkDataComponent).detectChanges();
    expect(dispatched.actions).toEqual([
      RegistryActions.loadRegistries(),
      GroupActions.loadGroups({tenantId: 1, facilityId: 2}),
    ]);
  });

  it('lists the groups and registries by name, and defaults the export to the current registry', () => {
    setSelector(h.store, selectPlainGroups, [aGroup({id: 3, name: 'Cohort'}), aGroup({id: 4, name: undefined})]);
    setSelector(h.store, selectAllRegistries, [aRegistry({id: 5, name: 'County IIS'}), {...aRegistry({id: 6}), name: undefined}]);
    setSelector(h.store, selectCurrentRegistry, aRegistry({id: 5}));
    h.detectChanges();

    expect(h.component.groupOptions()).toEqual([{label: 'Cohort', value: 3}, {label: 'Group 4', value: 4}]);
    expect(h.component.registryOptions()).toEqual([{label: 'County IIS', value: 5}, {label: 'Registry 6', value: 6}]);
    expect(h.component.exportRegistryId()).toBe(5);

    h.component.groupImportGroupId.set(3);
    expect(h.component.selectedGroup()?.name).toBe('Cohort');
  });

  describe('group import', () => {
    it('keeps its buttons off until a group is picked, and sends nothing', () => {
      h.detectChanges();
      // The export tab has a "Check status" of its own: look in the group import panel only.
      const panel = h.query<HTMLElement>('p-tabpanel')!;
      const disabled = [...panel.querySelectorAll<HTMLButtonElement>('button')]
        .filter((b) => ['Initiate import', 'Check status', 'Force refresh'].includes(b.textContent?.trim() ?? ''))
        .map((b) => b.disabled);
      expect(disabled).toEqual([true, true, true]);

      h.component.bulkKickoff();
      h.component.bulkStatus(false);
      expect(groups.groupBulkImportKickoff).not.toHaveBeenCalled();
      expect(groups.getGroupBulkImportStatus).not.toHaveBeenCalled();
    });

    it('kicks off an import and reads its status, plain or forced', () => {
      groups.groupBulkImportKickoff.and.returnValue(of(status));
      groups.getGroupBulkImportStatus.and.returnValue(of({...status, status: 'Running'}));
      groups.groupBulkImportStatusForceRefresh.and.returnValue(of({...status, status: 'Refreshed'}));
      h.component.groupImportGroupId.set(3);

      h.component.bulkKickoff();
      expect(groups.groupBulkImportKickoff).toHaveBeenCalledWith(1, 2, 3);
      expect(h.component.importStatus()).toEqual(status);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'success'}));

      h.component.bulkStatus(false);
      expect(h.component.importStatus()?.status).toBe('Running');
      h.component.bulkStatus(true);
      expect(groups.groupBulkImportStatusForceRefresh).toHaveBeenCalledWith(1, 2, 3);
      expect(h.component.importStatus()?.status).toBe('Refreshed');
    });

    it('says when the kickoff or the status fails', () => {
      groups.groupBulkImportKickoff.and.returnValue(failure({message: 'IIS down'}));
      groups.getGroupBulkImportStatus.and.returnValue(failure('timeout'));
      h.component.groupImportGroupId.set(3);

      h.component.bulkKickoff();
      h.component.bulkStatus(false);

      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Kickoff failed', detail: 'IIS down'}));
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Status failed', detail: 'timeout'}));
    });
  });

  describe('FHIR $export', () => {
    const output = JSON.stringify({
      output: [
        {type: 'Immunization', url: 'http://iis/immunization.ndjson'},
        {type: 'Patient', url: 'http://iis/patient.ndjson'},
      ],
      error: [{type: 'OperationOutcome', url: 'http://iis/errors.ndjson'}],
    });

    it('asks for a registry and a group id first', () => {
      h.component.exportAsynch();
      h.component.exportSynch();

      expect(bulk.groupExportAsynch).not.toHaveBeenCalled();
      expect(bulk.groupExportSynch).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'warn'}));
    });

    it('starts an asynchronous export and fills in the status url', () => {
      bulk.groupExportAsynch.and.returnValue(of('  http://iis/status/1  '));
      h.component.exportRegistryId.set(5);
      h.component.exportGroupId.set(' G1 ');

      h.component.exportAsynch();

      expect(bulk.groupExportAsynch).toHaveBeenCalledWith(1, 'G1', '_type=Patient,Immunization', 5);
      expect(h.component.exportResult()).toBe('http://iis/status/1');
      expect(h.component.contentUrl()).toBe('http://iis/status/1');
      expect(h.component.exportLoading()).toBeFalse();
    });

    it("runs a synchronous export and offers its files, the Patient file for the ndjson fetch", () => {
      bulk.groupExportSynch.and.returnValue(of(output));
      h.component.exportRegistryId.set(5);
      h.component.exportGroupId.set('G1');

      h.component.exportSynch();

      expect(h.component.outputOptions().map((o) => o.type)).toEqual(['Immunization', 'Patient', 'OperationOutcome']);
      expect(h.component.ndUrl()).toBe('http://iis/patient.ndjson');
    });

    it('shows an export failure as an error', () => {
      bulk.groupExportAsynch.and.returnValue(failure({error: 'Group not found'}));
      bulk.groupExportSynch.and.returnValue(failure({message: 'Offline'}));
      h.component.exportRegistryId.set(5);
      h.component.exportGroupId.set('G1');

      h.component.exportAsynch();
      expect(h.component.exportResult()).toBe('Group not found');
      expect(h.component.exportError()).toBeTrue();

      h.component.exportSynch();
      expect(h.component.exportResult()).toBe('Offline');
      expect(h.component.exportLoading()).toBeFalse();
    });

    it('checks the status of an export, and cancels it', () => {
      bulk.groupExportStatus.and.returnValue(of(output));
      bulk.groupExportDelete.and.returnValue(of('Deleted '));

      h.component.checkExportStatus();
      expect(bulk.groupExportStatus).not.toHaveBeenCalled();

      h.component.contentUrl.set('http://iis/status/1');
      h.component.checkExportStatus();
      expect(bulk.groupExportStatus).toHaveBeenCalledWith(1, 'http://iis/status/1');
      expect(h.component.outputOptions().length).toBe(3);

      h.component.cancelExport();
      expect(bulk.groupExportDelete).toHaveBeenCalledWith(1, 'http://iis/status/1');
      expect(h.component.statusResult()).toBe('Deleted');
    });

    it('clears a failed status check when the cancel goes through', () => {
      bulk.groupExportStatus.and.returnValue(failure({error: 'Not ready'}));
      bulk.groupExportDelete.and.returnValue(of('Deleted'));
      h.component.contentUrl.set('http://iis/status/1');

      h.component.checkExportStatus();
      expect(h.component.statusError()).toBeTrue();

      h.component.cancelExport();
      expect(h.component.statusError()).toBeFalse();
    });

    it('shows a failed cancel as an error, and ignores answers that are not JSON', () => {
      bulk.groupExportDelete.and.returnValue(failure({message: 'Gone'}));
      bulk.groupExportStatus.and.returnValue(of('{ not json'));
      h.component.contentUrl.set('http://iis/status/1');

      h.component.cancelExport();
      expect(h.component.statusResult()).toBe('Gone');
      expect(h.component.statusError()).toBeTrue();

      h.component.checkExportStatus();
      expect(h.component.outputOptions()).toEqual([]);
    });
  });

  describe('NDJSON', () => {
    it('fetches an exported file, into the facility when asked, and shows a failure', () => {
      bulk.groupNdJson.and.returnValue(of(' {"resourceType":"Patient"} '));
      h.component.fetchNdJson();
      expect(bulk.groupNdJson).not.toHaveBeenCalled();

      h.component.ndUrl.set('http://iis/patient.ndjson');
      h.component.loadInFacility.set(true);
      h.component.fetchNdJson();
      expect(bulk.groupNdJson).toHaveBeenCalledWith(1, 'http://iis/patient.ndjson', true);
      expect(h.component.ndjsonResult()).toBe('{"resourceType":"Patient"}');

      bulk.groupNdJson.and.returnValue(failure({error: 'Forbidden'}));
      h.component.fetchNdJson();
      expect(h.component.ndjsonResult()).toBe('Forbidden');
      expect(h.component.ndjsonError()).toBeTrue();
    });

    it('loads pasted NDJSON or a JSON bundle into the facility, and shows a failure', () => {
      bulk.loadNdJson.and.returnValue(of('2 resources'));
      bulk.loadJson.and.returnValue(failure({message: 'Not a Bundle'}));

      h.component.loadNdJsonManual();
      h.component.loadJsonManual();
      expect(bulk.loadNdJson).not.toHaveBeenCalled();
      expect(bulk.loadJson).not.toHaveBeenCalled();

      h.component.ndjsonInput.set(' {"resourceType":"Patient"} ');
      h.component.loadNdJsonManual();
      expect(bulk.loadNdJson).toHaveBeenCalledWith(1, 2, '{"resourceType":"Patient"}');
      expect(h.component.ndjsonManualResult()).toBe('2 resources');
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'NDJSON loaded'}));

      h.component.jsonInput.set('{"resourceType":"Patient"}');
      h.component.loadJsonManual();
      expect(h.component.jsonResult()).toBe('Not a Bundle');
      expect(h.component.jsonError()).toBeTrue();

      bulk.loadNdJson.and.returnValue(failure({error: 'Bad line 2'}));
      bulk.loadJson.and.returnValue(of('Bundle loaded'));
      h.component.loadNdJsonManual();
      h.component.loadJsonManual();
      expect(h.component.ndjsonManualError()).toBeTrue();
      expect(h.component.jsonResult()).toBe('Bundle loaded');
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'JSON bundle loaded'}));
    });
  });
});
