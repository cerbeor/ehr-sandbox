import {HttpErrorResponse} from '@angular/common/http';
import {Observable, of, Subject, throwError} from 'rxjs';
import {
  aGroup,
  aHumanName,
  anIdentifier,
  aPatient,
  aVaccinationEvent,
  ComponentHarness,
  recordDispatches,
  renderComponent,
  resetFixtureIds,
  setSelector,
} from '../../../../testing';
import {EhrPatient, VaccinationEvent} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectGroupEntities} from '../../../core/store/group/group.selectors';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../../core/store/patient/patient.selectors';
import {BulkCompareDialogComponent, BulkCompareTarget, manifestFiles} from './bulk-compare-dialog.component';

const PATIENT_URL = 'http://iis/bulk/Patient.ndjson';
const IMMUNIZATION_URL = 'http://iis/bulk/Immunization.ndjson';
const MANIFEST = JSON.stringify({
  output: [
    {type: 'Immunization', url: IMMUNIZATION_URL},
    {type: 'Patient', url: PATIENT_URL},
  ],
});

function target(overrides: Partial<BulkCompareTarget> = {}): BulkCompareTarget {
  return {tenantId: 1, facilityId: 2, groupId: 3, label: 'Cohort A', result: MANIFEST, ...overrides};
}

/** As the backend sends a received patient: no id. */
function received(overrides: Partial<EhrPatient> = {}): EhrPatient {
  return {...aPatient(overrides), id: undefined};
}

describe('manifestFiles', () => {
  it("lists a manifest's files, and none for anything else", () => {
    expect(manifestFiles(MANIFEST).map((file) => file.type)).toEqual(['Immunization', 'Patient']);
    expect(manifestFiles('{"output":[{"type":"Patient"},{"url":"x"}]}')).toEqual([]);
    expect(manifestFiles('{"error":[]}')).toEqual([]);
    expect(manifestFiles('not json')).toEqual([]);
    expect(manifestFiles(undefined)).toEqual([]);
  });
});

describe('BulkCompareDialogComponent', () => {
  let groups: jasmine.SpyObj<GroupService>;
  let files: Record<string, Observable<(EhrPatient | VaccinationEvent)[]>>;

  // The local patients: 7 and 8 are Ada Lovelace, born 1990-01-01, as every fixture patient; 9 is Grace Hopper.
  const local7 = aPatient({id: 7});
  const local8 = aPatient({id: 8});
  const local9 = aPatient({id: 9, names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})], birthDate: new Date('1985-12-09')});

  beforeEach(() => {
    resetFixtureIds();
    files = {[PATIENT_URL]: of([]), [IMMUNIZATION_URL]: of([])};
    groups = jasmine.createSpyObj<GroupService>('GroupService', ['getGroupBulkViewResult']);
    groups.getGroupBulkViewResult.and.callFake((_t, _f, _g, url) => files[url]);
  });

  async function render(given: BulkCompareTarget | null = target()): Promise<ComponentHarness<BulkCompareDialogComponent>> {
    const h = await renderComponent(BulkCompareDialogComponent, {
      providers: [{provide: GroupService, useValue: groups}],
      inputs: {target: given},
    });
    setSelector(h.store, selectAllPatients, [local7, local8, local9]);
    setSelector(h.store, selectGroupEntities, {3: aGroup({id: 3, patientList: [local8]})});
    h.detectChanges();
    return h;
  }

  it('reads the Patient file before the Immunization file, and sorts what they hold', async () => {
    const patientFile = new Subject<(EhrPatient | VaccinationEvent)[]>();
    files[PATIENT_URL] = patientFile;
    files[IMMUNIZATION_URL] = of([aVaccinationEvent({id: 20, patient: 7})]);
    const h = await render();

    // The backend learns which remote patient is which local one by reading the patients.
    expect(groups.getGroupBulkViewResult.calls.allArgs()).toEqual([[1, 2, 3, PATIENT_URL]]);
    expect(h.component.reading()).toBeTrue();

    patientFile.next([received({id: 0})]);
    patientFile.complete();

    expect(groups.getGroupBulkViewResult.calls.allArgs()).toEqual([
      [1, 2, 3, PATIENT_URL],
      [1, 2, 3, IMMUNIZATION_URL],
    ]);
    expect(h.component.reading()).toBeFalse();
    expect(h.component.receivedPatients().length).toBe(1);
    expect(h.component.receivedVaccinations().map((v) => v.id)).toEqual([20]);
  });

  it("loads the facility's patients to compare with", async () => {
    const h = await render(null);
    const dispatched = recordDispatches(h.store);

    h.fixture.componentRef.setInput('target', target({tenantId: 4, facilityId: 5}));
    h.detectChanges();

    expect(dispatched.actions).toEqual([PatientActions.loadPatients({tenantId: 4, facilityId: 5})]);
  });

  describe('patients', () => {
    beforeEach(() => {
      files[PATIENT_URL] = of([
        received({identifiers: [anIdentifier({value: 'MRN-7'})]}),
        received({identifiers: [], names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})], birthDate: new Date('1985-12-09')}),
        received({identifiers: [], names: [aHumanName({nameFirst: 'Alan', nameLast: 'Turing'})], birthDate: new Date('1912-06-23')}),
      ]);
    });

    it('tags each received patient with its best local match', async () => {
      const h = await render();

      expect(h.component.receivedRows().map((row) => [row.id, row.name, row.best])).toEqual([
        [1, 'Ada Lovelace', 'identifier'],
        [2, 'Grace Hopper', 'demographics'],
        [3, 'Alan Turing', null],
      ]);
    });

    it('ranks the local patients against the picked one, and preselects the single identifier match', async () => {
      const h = await render();
      expect(h.component.localRows().map((row) => row.match)).toEqual([null, null, null]);

      h.component.toggleReceived(1);

      expect(h.component.localRows().map((row) => [row.id, row.match, row.member])).toEqual([
        [7, 'identifier', false],
        [8, 'demographics', true],
        [9, null, false],
      ]);
      expect(h.component.selectedLocal()).toBe(local7);

      h.component.toggleLocal(7);
      expect(h.component.selectedLocal()).toBeNull();
      h.component.toggleReceived(1);
      expect(h.component.selectedReceived()).toBeNull();
    });

    it('imports a received patient as a new one, or merges it into the selected local one', async () => {
      const h = await render();
      h.component.openPatientImport();
      expect(h.component.patientDraft()).toBeNull();

      h.component.toggleReceived(2);
      h.component.openPatientImport();
      expect(h.component.patientDraft()?.id).toBeUndefined();
      expect(h.component.patientDraft()?.names[0].nameFirst).toBe('Grace');
      expect(h.component.patientDraftTitle()).toBe('Import the patient');

      h.component.openPatientMerge();
      expect(h.component.patientDraft()?.id).toBeUndefined();
      expect(h.component.mergeTooltip()).toBe('Select a local patient first');

      h.component.toggleLocal(9);
      h.component.openPatientMerge();
      expect(h.component.patientDraft()?.id).toBe(9);
      expect(h.component.patientDraftTitle()).toBe('Merge into Grace Hopper');
    });

    it('reloads the local patients after a save, and selects the saved one', async () => {
      const h = await render();
      h.component.toggleReceived(3);
      h.component.openPatientImport();
      const dispatched = recordDispatches(h.store);

      h.component.onPatientSaved(9);

      expect(h.component.patientDraft()).toBeNull();
      expect(dispatched.actions).toEqual([PatientActions.loadPatients({tenantId: 1, facilityId: 2})]);
      expect(h.component.selectedLocalId()).toBe(9);
    });

    it('shows the received and local patients side by side', async () => {
      await render();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Compare and merge — Cohort A');
      expect(text).toContain('Received patients');
      expect(text).toContain('Alan Turing');
      expect(text).toContain('Same identifier');
      expect(text).toContain('Same name and birth date');
    });
  });

  describe('immunizations', () => {
    beforeEach(() => {
      files[IMMUNIZATION_URL] = of([
        aVaccinationEvent({id: 20, patient: 8}),
        aVaccinationEvent({id: 21, patient: 8}),
        aVaccinationEvent({id: 22, patient: 9}),
        aVaccinationEvent({id: 23, patient: 99}),
      ]);
    });

    it('counts them by the local patient the backend matched them to', async () => {
      const h = await render();

      expect(h.component.historyRows().map((row) => [row.id, row.name, row.member, row.received])).toEqual([
        [8, 'Ada Lovelace', true, 2],
        [9, 'Grace Hopper', false, 1],
        [99, 'Patient 99', false, 1],
      ]);
    });

    it("hands a patient's received immunizations to the Remote history dialog", async () => {
      const h = await render();

      h.component.openHistory(h.component.historyRows()[0]);

      const given = h.component.historyTarget();
      expect([given?.tenantId, given?.facilityId, given?.patientId, given?.label]).toEqual([1, 2, 8, 'Ada Lovelace']);
      expect(given?.received?.from).toBe('the bulk import of Cohort A');
      expect(given?.received?.vaccinations.map((v) => v.id)).toEqual([20, 21]);
    });

    it('reads the export again, as after importing a patient', async () => {
      const h = await render();
      files[IMMUNIZATION_URL] = of([aVaccinationEvent({id: 24, patient: 7})]);

      h.component.read();

      expect(h.component.historyRows().map((row) => row.id)).toEqual([7]);
    });
  });

  describe('errors', () => {
    it('says when the result lists no file to read', async () => {
      const h = await render(target({result: '{"output":[]}'}));

      expect(h.component.error()).toBe('The import result lists no Patient or Immunization file.');
      expect(groups.getGroupBulkViewResult).not.toHaveBeenCalled();
    });

    it("gives the backend's reason when a file cannot be read", async () => {
      files[PATIENT_URL] = throwError(() => new HttpErrorResponse({status: 500, error: 'Connection refused'}));
      const h = await render();

      expect(h.component.error()).toBe('The export could not be read: Connection refused');
      expect(h.component.reading()).toBeFalse();
    });

    it('reads an export with only an Immunization file', async () => {
      files[IMMUNIZATION_URL] = of([aVaccinationEvent({id: 20, patient: 7})]);
      const h = await render(target({result: JSON.stringify({output: [{type: 'Immunization', url: IMMUNIZATION_URL}]})}));

      expect(groups.getGroupBulkViewResult.calls.allArgs()).toEqual([[1, 2, 3, IMMUNIZATION_URL]]);
      expect(h.component.receivedVaccinations().length).toBe(1);
    });
  });

  it('starts over when closed', async () => {
    files[PATIENT_URL] = of([received()]);
    const h = await render();
    h.component.toggleReceived(1);
    h.component.tab.set('immunizations');

    h.fixture.componentRef.setInput('target', null);
    h.detectChanges();

    expect([h.component.receivedPatients(), h.component.selectedReceivedId(), h.component.tab()]).toEqual([[], null, 'patients']);
  });
});
