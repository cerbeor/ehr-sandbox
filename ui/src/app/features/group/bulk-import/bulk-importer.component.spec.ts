import {MessageService} from 'primeng/api';
import {of, Subject, throwError} from 'rxjs';
import {aGroup, aHumanName, aPatient, aRegistry, ComponentHarness, renderComponent, resetFixtureIds, setSelector} from '../../../../testing';
import {BulkImportStatus} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectGroupEntities} from '../../../core/store/group/group.selectors';
import {POLL_MS} from './bulk-import-state';
import {BulkImporterComponent} from './bulk-importer.component';

describe('BulkImporterComponent', () => {
  const linked = aGroup({id: 3, name: 'Cohort A', immunizationRegistry: aRegistry({id: 9}), identifiers: [{system: 's', value: 'g1'}]});
  /** Exported just now: made for each test. */
  const aManifest = () => JSON.stringify({
    transactionTime: new Date().toISOString(),
    output: [
      {type: 'Patient', url: 'http://iis/bulk/Patient.ndjson', count: 2},
      {type: 'Immunization', url: 'http://iis/bulk/Immunization.ndjson'},
    ],
    error: [{type: 'OperationOutcome', url: 'http://iis/bulk/errors.ndjson'}],
  });

  let manifest: string;
  let groupService: jasmine.SpyObj<GroupService>;
  let h: ComponentHarness<BulkImporterComponent>;
  let toast: jasmine.Spy;

  beforeEach(() => (manifest = aManifest()));

  async function render(status: BulkImportStatus | null = null): Promise<void> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', [
      'groupBulkImportKickoff',
      'getGroupBulkImportStatus',
      'groupBulkImportStatusForceRefresh',
      'groupBulkImportCancel',
      'getGroupBulkViewResult',
    ]);
    groupService.getGroupBulkImportStatus.and.returnValue(of(status as BulkImportStatus));
    h = await renderComponent(BulkImporterComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {groupId: 3},
    });
    setSelector(h.store, selectGroupEntities, {3: linked});
    h.detectChanges();
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  }

  afterEach(() => h?.fixture.destroy());

  function steps(): string[] {
    return h.queryAll<HTMLElement>('.timeline li').map((li) => `${li.className.replace('step', '').trim() || 'todo'}: ${li.querySelector('.title')?.textContent?.trim()}`);
  }

  function actionLabels(): string[] {
    return h.queryAll<HTMLButtonElement>('.actions button').map((b) => b.textContent?.trim() || b.getAttribute('aria-label') || '');
  }

  function menuLabels(): string[] {
    return h.component.menuItems().map((i) => `${i.label}${i.disabled ? ' (off)' : ''}`);
  }

  it("reads the group's import on arrival, and offers Start when there is none", async () => {
    await render();

    expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledWith(1, 2, 3);
    expect(h.component.phase()).toBe('idle');
    expect(steps()).toEqual(['todo: Export requested', 'todo: IIS preparing the files', 'todo: Files ready', 'todo: Review and merge']);
    expect(h.text('.timeline')).toContain('Not started');
    expect(actionLabels()).toEqual(['Start import']);
    expect(h.query('.files')).toBeNull();
  });

  it('starts an import, then reads its status by itself while the IIS prepares the files', async () => {
    await render();
    jasmine.clock().install();
    try {
      groupService.groupBulkImportKickoff.and.returnValue(of(202 as unknown as BulkImportStatus));
      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'Started', lastAttemptCount: 0, lastAttemptTime: Date.now()}));

      h.queryAll<HTMLButtonElement>('.actions button')[0].click();
      h.detectChanges();

      expect(groupService.groupBulkImportKickoff).toHaveBeenCalledWith(1, 2, 3);
      expect(h.component.phase()).toBe('running');
      expect(steps().slice(0, 2)).toEqual(['step--done: Export requested', 'step--active: IIS preparing the files']);
      expect(h.text('.timeline')).toContain('Asked just now');
      expect(h.text('.timeline')).toContain('Waiting for its first answer');
      expect(h.text('.live')).toBe('Checking every 3 s');
      expect(actionLabels()).toEqual(['Ask the IIS now', 'Cancel the export']);

      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'In Progress', lastAttemptCount: 4, lastAttemptTime: Date.now()}));
      jasmine.clock().tick(POLL_MS);
      h.detectChanges();
      expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledTimes(3);
      expect(h.text('.timeline')).toContain('Asked 4 of 30 times · last just now');

      groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'done', result: manifest}));
      jasmine.clock().tick(POLL_MS);
      h.detectChanges();
      expect(h.component.phase()).toBe('ready');

      // Done: no more reading.
      jasmine.clock().tick(POLL_MS * 3);
      expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledTimes(4);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('shows the files ready: the manifest as a table, error files noted, Review and merge first', async () => {
    await render({status: 'done', result: manifest});

    expect(steps()).toEqual(['step--done: Export requested', 'step--done: IIS preparing the files', 'step--done: Files ready', 'step--active: Review and merge']);
    expect(h.text('.timeline')).toContain('2 files · exported just now');
    expect(h.queryAll<HTMLElement>('.files tbody tr').map((tr) => tr.innerText.replace(/\s+/g, ' ').trim())).toEqual([
      'Patient 2 Patient.ndjson',
      'Immunization — Immunization.ndjson',
    ]);
    expect(h.text('.file-errors')).toContain('1 error file (errors.ndjson)');
    expect(actionLabels()).toEqual(['Review and merge', 'More import actions']);
    expect(menuLabels()).toEqual(['View the manifest', 'Ask the IIS again', 'Start a new import']);

    h.component.compare();
    expect(h.component.compareTarget()).toEqual({tenantId: 1, facilityId: 2, groupId: 3, label: 'Cohort A', result: manifest});

    h.component.menuItems()[0].command!({});
    expect([h.component.resultOpen(), h.component.resultText()]).toEqual([true, manifest]);
  });

  it("previews a file's first records, read once, and reports a file it cannot read", async () => {
    await render({status: 'done', result: manifest});
    const ada = aPatient({names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], birthDate: '2015-01-01T12:00:00Z' as never});
    const many = Array.from({length: 7}, () => ada);
    groupService.getGroupBulkViewResult.and.returnValue(of(many));

    h.query<HTMLButtonElement>('button[aria-label="Preview Patient.ndjson"]')!.click();
    h.detectChanges();

    expect(groupService.getGroupBulkViewResult).toHaveBeenCalledWith(1, 2, 3, 'http://iis/bulk/Patient.ndjson');
    expect(h.queryAll<HTMLElement>('.preview-row li').length).toBe(5);
    expect(h.text('.preview-row li')).toBe('Ada Lovelace · 2015-01-01');
    expect(h.text('.preview-row')).toContain('and 2 more');
    expect(h.query<HTMLElement>('.files tbody tr')!.innerText.replace(/\s+/g, ' ')).toContain('Patient 7');

    h.component.togglePreview({type: 'Patient', url: 'http://iis/bulk/Patient.ndjson'});
    h.component.togglePreview({type: 'Patient', url: 'http://iis/bulk/Patient.ndjson'});
    expect(groupService.getGroupBulkViewResult).toHaveBeenCalledTimes(1);

    groupService.getGroupBulkViewResult.and.returnValue(throwError(() => new Error('404')));
    h.component.togglePreview({type: 'Immunization', url: 'http://iis/bulk/Immunization.ndjson'});
    h.detectChanges();
    expect(h.text('.preview-row')).toContain('Could not read the file: 404');

    groupService.getGroupBulkViewResult.and.returnValue(of([]));
    h.component.togglePreview({type: 'Patient', url: 'http://iis/bulk/Patient.ndjson'});
    h.component.togglePreview({type: 'Immunization', url: 'http://iis/bulk/Immunization.ndjson'});
    h.detectChanges();
    expect(h.text('.preview-row')).toBe('No records in this file.');
  });

  it('shows why an import failed while the IIS prepared the files, and asks again, following it anew', async () => {
    const error = 'The IIS answered 500: {"resourceType":"OperationOutcome"}';
    await render({status: 'failed', lastAttemptCount: 4, lastAttemptTime: Date.now(), checkUrl: 'http://iis/status/1', error});
    groupService.groupBulkImportStatusForceRefresh.and.returnValue(of({status: 'In Progress', lastAttemptCount: 1, checkUrl: 'http://iis/status/1'}));

    expect(steps()).toEqual(['step--done: Export requested', 'step--failed: IIS preparing the files', 'todo: Files ready', 'todo: Review and merge']);
    expect(h.text('.timeline')).toContain('Failed after 4 checks · just now');
    expect(h.text('.failure .title')).toBe('The import stopped while the IIS prepared the files');
    expect(h.text('.failure .reason')).toBe(error);
    expect(h.query('.failure')?.getAttribute('role')).toBe('alert');
    expect(actionLabels()).toEqual(['Start a new import', 'Ask the IIS again']);
    expect(menuLabels()).toEqual([]);

    jasmine.clock().install();
    try {
      h.queryAll<HTMLButtonElement>('.actions button')[1].click();
      h.detectChanges();

      expect(groupService.groupBulkImportStatusForceRefresh).toHaveBeenCalledWith(1, 2, 3);
      expect(h.component.phase()).toBe('running');
      expect(h.query('.failure')).toBeNull();
      // Followed again: the panel reads the status by itself.
      groupService.getGroupBulkImportStatus.calls.reset();
      jasmine.clock().tick(POLL_MS);
      expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledTimes(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('shows an export the IIS refused, with no asking again, and starts a new one', async () => {
    await render({status: 'failed', lastAttemptCount: 0, error: 'The IIS refused the export (403): Forbidden'});
    groupService.groupBulkImportKickoff.and.returnValue(of(202 as unknown as BulkImportStatus));
    groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'done', result: manifest}));

    expect(steps()[0]).toBe('step--failed: Export requested');
    expect(h.text('.timeline')).toContain('Refused');
    expect(h.text('.failure .title')).toBe('The IIS did not start the export');
    expect(actionLabels()).toEqual(['Start a new import']);

    h.queryAll<HTMLButtonElement>('.actions button')[0].click();

    expect(groupService.groupBulkImportKickoff).toHaveBeenCalledWith(1, 2, 3);
    expect(h.component.phase()).toBe('ready');
  });

  it('says the EHR gave no reason when a failure has none', async () => {
    await render({status: 'failed', checkUrl: 'http://iis/status/1', lastAttemptCount: 1});

    expect(h.text('.failure .reason')).toBe('The EHR gave no reason.');
    expect(h.text('.timeline')).toContain('Failed after 1 check');
  });

  it('cancels the export while the IIS prepares the files, then stops reading', async () => {
    await render({status: 'In Progress', lastAttemptCount: 4, lastAttemptTime: Date.now(), checkUrl: 'http://iis/status/1'});
    jasmine.clock().install();
    try {
      groupService.groupBulkImportCancel.and.returnValue(of({status: 'cancelled', lastAttemptCount: 4, lastAttemptTime: Date.now(), checkUrl: 'http://iis/status/1'}));

      h.queryAll<HTMLButtonElement>('.actions button')[1].click();
      h.detectChanges();

      expect(groupService.groupBulkImportCancel).toHaveBeenCalledWith(1, 2, 3);
      expect(h.component.phase()).toBe('cancelled');
      expect(steps()).toEqual(['step--done: Export requested', 'step--cancelled: IIS preparing the files', 'todo: Files ready', 'todo: Review and merge']);
      expect(h.query('.step--cancelled i')?.className).toBe('pi pi-ban');
      expect(h.text('.timeline')).toContain('Cancelled after 4 checks · just now');
      expect(actionLabels()).toEqual(['Start a new import']);
      expect(toast).not.toHaveBeenCalled();

      groupService.getGroupBulkImportStatus.calls.reset();
      jasmine.clock().tick(POLL_MS * 3);
      expect(groupService.getGroupBulkImportStatus).not.toHaveBeenCalled();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('says when the IIS refused the cancel, and goes on reading', async () => {
    await render({status: 'In Progress', lastAttemptCount: 1, checkUrl: 'http://iis/status/1'});
    jasmine.clock().install();
    try {
      groupService.groupBulkImportCancel.and.returnValue(
        of({status: 'In Progress', lastAttemptCount: 1, checkUrl: 'http://iis/status/1', exchanges: [{method: 'DELETE', status: 405, summary: 'Cancel refused'}]}),
      );

      h.component.cancel();
      h.detectChanges();

      expect(h.component.phase()).toBe('running');
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'warn', summary: 'The IIS did not cancel the export', detail: '405: Cancel refused'}));
      groupService.getGroupBulkImportStatus.calls.reset();
      jasmine.clock().tick(POLL_MS);
      expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledTimes(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('reports a failed cancel and reads the status again; cancels nothing that is not running', async () => {
    await render({status: 'In Progress', lastAttemptCount: 1, checkUrl: 'http://iis/status/1'});
    groupService.groupBulkImportCancel.and.returnValue(throwError(() => ({error: {message: 'No import in progress to cancel'}})));
    groupService.getGroupBulkImportStatus.and.returnValue(of({status: 'done', result: manifest}));

    h.component.cancel();

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'error', summary: 'Cancel failed', detail: 'No import in progress to cancel'}));
    expect(h.component.cancelling()).toBeFalse();
    expect(h.component.phase()).toBe('ready');

    h.component.cancel();
    expect(groupService.groupBulkImportCancel).toHaveBeenCalledTimes(1);
  });

  it('turns Start off, saying why, for a group without IIS or without its identifier', async () => {
    await render();
    setSelector(h.store, selectGroupEntities, {3: aGroup({id: 3, immunizationRegistry: undefined})});
    h.detectChanges();

    expect(h.query<HTMLButtonElement>('.actions button')!.disabled).toBeTrue();
    expect(h.text('.blocker')).toContain('not linked to an IIS');
    h.component.kickoff();
    expect(groupService.groupBulkImportKickoff).not.toHaveBeenCalled();

    setSelector(h.store, selectGroupEntities, {3: aGroup({id: 3, immunizationRegistry: aRegistry(), identifiers: []})});
    h.detectChanges();
    expect(h.text('.blocker')).toContain('no identifier');
  });

  it('reports a failed start or status read, and stops reading', async () => {
    await render();
    groupService.groupBulkImportKickoff.and.returnValue(throwError(() => new Error('No IIS')));
    h.component.kickoff();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Import failed to start', detail: 'No IIS'}));
    expect(h.component.starting()).toBeFalse();

    groupService.getGroupBulkImportStatus.and.returnValue(throwError(() => new Error('Gone')));
    h.component.checkStatus(false);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Status check failed', detail: 'Gone'}));
  });

  it("forgets the previous group's import for another group, and drops its late answer", async () => {
    await render({status: 'done', result: manifest});
    h.component.viewResult();
    const late = new Subject<BulkImportStatus>();
    groupService.getGroupBulkImportStatus.and.returnValue(late);

    h.fixture.componentRef.setInput('groupId', 4);
    h.detectChanges();

    expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledWith(1, 2, 4);
    expect([h.component.importStatus(), h.component.resultOpen(), h.component.compareTarget()]).toEqual([null, false, null]);
    expect(h.component.compareTarget()).toBeNull();
  });

  it('takes the tenant and facility as inputs, outside a facility url', async () => {
    await render();
    h.fixture.componentRef.setInput('tenantId', 5);
    h.fixture.componentRef.setInput('facilityId', 6);
    h.detectChanges();

    expect(groupService.getGroupBulkImportStatus).toHaveBeenCalledWith(5, 6, 3);
  });

  it("lists the import's exchanges with the IIS, newest first, once opened", async () => {
    const at = new Date(2026, 11, 9, 14, 3, 7).getTime();
    await render({
      status: 'failed',
      checkUrl: 'http://iis/status/1',
      lastAttemptCount: 2,
      error: 'The IIS answered 500: crash',
      exchanges: [
        {time: at, summary: 'Found the group on the IIS as Group/g1'},
        {time: at, method: 'GET', url: 'http://iis/fhir/Group/g1/$export?_type=Patient,Immunization', status: 202, durationMs: 12, summary: 'Export accepted'},
        {time: at, method: 'GET', url: 'http://iis/status/1', status: 202, durationMs: 4, summary: 'Still preparing, retry after 2 s'},
        {time: at, method: 'GET', url: 'http://iis/status/1', status: 500, durationMs: 9, summary: 'Error', body: '{"resourceType":"OperationOutcome"}', asked: true},
      ],
    });
    const toggle = h.query<HTMLButtonElement>('.log-toggle')!;
    expect(toggle.textContent?.trim()).toBe('Exchanges with the IIS (4)');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(h.query('.log')).toBeNull();

    toggle.click();
    h.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const rows = h.queryAll<HTMLElement>('.log li');
    const line = (li: HTMLElement) =>
      [li.querySelector('.who'), li.querySelector('p-tag'), li.querySelector('.request'), li.querySelector('.summary'), li.querySelector('.took')]
        .map((e) => e?.textContent?.trim() ?? '')
        .join(' | ');
    expect(rows.map(line)).toEqual([
      'You | 500 | GET /status/1 | Error | 9 ms',
      'EHR thread | 202 | GET /status/1 | Still preparing, retry after 2 s | 4 ms',
      'EHR thread | 202 | GET /fhir/Group/g1/$export?_type=Patient,Immunization | Export accepted | 12 ms',
      'EHR | Note |  | Found the group on the IIS as Group/g1 | ',
    ]);
    expect(rows[0].querySelector('.when')?.textContent?.trim()).toMatch(/03:07/);
    expect(rows[0].querySelector('details pre')?.textContent).toBe('{"resourceType":"OperationOutcome"}');
    expect(rows[3].classList).toContain('log-note');

    toggle.click();
    h.detectChanges();
    expect(h.query('.log')).toBeNull();
  });

  it('shows no exchange log before an import', async () => {
    await render();
    expect(h.query('.exchanges')).toBeNull();
  });

  it('does nothing without a result, or without ids', async () => {
    await render();
    h.component.compare();
    h.component.viewResult();
    expect([h.component.compareTarget(), h.component.resultOpen()]).toEqual([null, false]);

    h.fixture.componentRef.setInput('groupId', -1);
    h.detectChanges();
    groupService.getGroupBulkImportStatus.calls.reset();
    h.component.checkStatus(true);
    h.component.kickoff();
    expect(groupService.groupBulkImportStatusForceRefresh).not.toHaveBeenCalled();
    expect(groupService.groupBulkImportKickoff).not.toHaveBeenCalled();
  });
});
