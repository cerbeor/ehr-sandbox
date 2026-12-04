import {of, throwError} from 'rxjs';
import {aRegistry, aVaccinationEvent, ComponentHarness, renderComponent} from '../../../../testing';
import {ReceivedHistoryDTO, VaccinationEvent} from '../../../core/models';
import {RemoteHistoryService} from '../../../core/services/fhir/remote-history.service';
import {SmartHealthLinkService} from '../../../core/services/fhir/smart-health-link.service';
import {VaccinationService} from '../../../core/services/vaccination.service';
import {initialState as codeMapsInitial} from '../../../core/store/code-maps/code-maps.reducer';
import {adapter as registryAdapter, initialState as registryInitial} from '../../../core/store/registry/registry.reducer';
import {RemoteHistoryDialogComponent, RemoteHistoryTarget} from './remote-history-dialog.component';

const TARGET: RemoteHistoryTarget = {tenantId: 1, facilityId: 2, patientId: 3, label: 'Jane Doe'};

function flu(id: number | undefined, date: string, lot: string): VaccinationEvent {
  const event = aVaccinationEvent({id});
  return {...event, vaccine: {...event.vaccine, id, vaccineCvxCode: '140', administeredDate: date as never, lotNumber: lot}};
}

describe('RemoteHistoryDialogComponent', () => {
  let remote: jasmine.SpyObj<RemoteHistoryService>;
  let links: jasmine.SpyObj<SmartHealthLinkService>;
  let vaccinations: jasmine.SpyObj<VaccinationService>;
  const local = [flu(10, '2025-10-01', 'LOT-1'), flu(11, '2024-10-01', 'LOT-0')];

  beforeEach(() => {
    remote = jasmine.createSpyObj<RemoteHistoryService>('RemoteHistoryService', ['fetchFromIis']);
    links = jasmine.createSpyObj<SmartHealthLinkService>('SmartHealthLinkService', ['importShlinkForPatient']);
    vaccinations = jasmine.createSpyObj<VaccinationService>('VaccinationService', ['readVaccinations', 'readRandom', 'postVaccination', 'putVaccination']);
    vaccinations.readVaccinations.and.returnValue(of(local));
  });

  async function render(target: RemoteHistoryTarget = TARGET): Promise<ComponentHarness<RemoteHistoryDialogComponent>> {
    return renderComponent(RemoteHistoryDialogComponent, {
      inputs: {target},
      state: {
        registry: {...registryAdapter.setAll([aRegistry({id: 4, name: 'State IIS'})], registryInitial), selectedId: 4},
        codeMaps: {
          ...codeMapsInitial,
          codeBaseMap: {VACCINATION_CVX_CODE: {'140': {value: '140', label: 'Influenza, seasonal, injectable'}}},
        },
      },
      providers: [
        {provide: RemoteHistoryService, useValue: remote},
        {provide: SmartHealthLinkService, useValue: links},
        {provide: VaccinationService, useValue: vaccinations},
      ],
    });
  }

  it("fetches from the current IIS and marks what the local history already holds", async () => {
    remote.fetchFromIis.and.returnValue(of([flu(undefined, '2025-10-01', 'LOT-1'), flu(undefined, '2025-10-01', 'LOT-9')]));
    const h = await render();
    expect(vaccinations.readVaccinations).toHaveBeenCalledWith(1, 2, 3);
    expect(h.component.localRows().map((r) => r.vaccine)).toEqual(['Influenza, seasonal, injectable', 'Influenza, seasonal, injectable']);

    h.component.fetchFromIis();
    h.detectChanges();

    expect(remote.fetchFromIis).toHaveBeenCalledWith(1, 2, 3, 4);
    expect(h.component.receivedRows().map((r) => h.component.matchTag(r).text)).toEqual(['In local history', 'New']);
    expect(document.body.textContent).toContain('In local history');
    expect(h.component.receivedRows().every((r) => r.differences === null)).toBeTrue();
  });

  it('compares with the picked local immunization, and opens the form to import or merge', async () => {
    remote.fetchFromIis.and.returnValue(of([flu(55, '2025-10-01', 'LOT-1'), flu(56, '2025-10-01', 'LOT-9')]));
    const h = await render();
    h.component.fetchFromIis();

    h.component.toggleLocal(10);
    const [same, other] = h.component.receivedRows();
    expect(same.match).toBe('selected');
    expect(other.differences).toEqual([{field: 'lotNumber', label: 'Lot number', local: 'LOT-1', received: 'LOT-9'}]);
    expect(h.component.mergeTooltip(same)).toContain('Nothing to merge');
    expect(h.component.mergeTooltip(other)).toContain('selected local immunization');

    h.component.openMerge(other);
    expect(h.component.draft()).toEqual(jasmine.objectContaining({id: 10, primarySource: false}));
    expect(h.component.draft()?.vaccine.id).toBeUndefined();
    expect(h.component.draft()?.vaccine.lotNumber).toBe('LOT-9');
    expect(h.component.draftNotes()).toEqual({lotNumber: ['Local record: LOT-1']});
    h.detectChanges();
    expect(document.body.textContent).toContain('Merge into the local immunization');

    h.component.openImport(other);
    expect(h.component.draft()?.id).toBeUndefined();
    expect(h.component.draftNotes()).toEqual({});

    const saved: void[] = [];
    h.component.saved.subscribe(() => saved.push(undefined));
    h.component.onSaved();
    expect(saved.length).toBe(1);
    expect(h.component.draft()).toBeNull();
    expect(vaccinations.readVaccinations).toHaveBeenCalledTimes(2);

    h.component.toggleLocal(10);
    expect(h.component.selectedLocal()).toBeNull();
    expect(h.component.mergeTooltip(other)).toContain('Select a local immunization first');
    h.component.openMerge(other);
    expect(h.component.draft()).toBeNull();
  });

  it("reads a SMART Health Link for the patient, saving nothing", async () => {
    links.importShlinkForPatient.and.returnValue(of({vaccinationEvents: [flu(undefined, '2023-01-02', 'X')]}));
    const h = await render();
    h.component.url.set('shlink:/eyJ1\n  cmwi');
    h.component.passcode.set('p');

    h.component.readLink();

    expect(links.importShlinkForPatient).toHaveBeenCalledWith(1, 2, 3, 'shlink:/eyJ1cmwi', 'p', '');
    expect(h.component.receivedRows().map((r) => r.lot)).toEqual(['X']);
    expect(vaccinations.postVaccination).not.toHaveBeenCalled();
  });

  it('starts on immunizations already received, offering no source to fetch from', async () => {
    const given = [flu(undefined, '2025-10-01', 'LOT-1'), flu(undefined, '2023-01-02', 'Y')];
    const h = await render({...TARGET, received: {from: 'the SMART Health Link', vaccinations: given}});
    h.detectChanges();

    expect(h.component.receivedRows().map((r) => [r.lot, h.component.matchTag(r).text])).toEqual([
      ['LOT-1', 'In local history'],
      ['Y', 'New'],
    ]);
    expect(document.body.textContent).toContain('Received from the SMART Health Link');
    expect(document.querySelector('.remote-history p-tabs')).toBeNull();
    expect(remote.fetchFromIis).not.toHaveBeenCalled();
    expect(links.importShlinkForPatient).not.toHaveBeenCalled();
  });

  it('shows why nothing came, and asks for nothing without an IIS or a link', async () => {
    remote.fetchFromIis.and.returnValue(throwError(() => ({status: 500, error: 'NO MATCH FOUND'})));
    links.importShlinkForPatient.and.returnValue(of(null as unknown as ReceivedHistoryDTO));
    const h = await render();

    h.component.readLink();
    expect(links.importShlinkForPatient).not.toHaveBeenCalled();
    h.component.registryId.set(undefined);
    h.component.fetchFromIis();
    expect(remote.fetchFromIis).not.toHaveBeenCalled();

    h.component.registryId.set(4);
    h.component.fetchFromIis();
    h.detectChanges();
    expect(h.component.error()).toBe('The history could not be fetched: NO MATCH FOUND');
    expect(h.component.fetching()).toBeFalse();
    expect(h.component.received()).toBeNull();

    h.component.url.set('shlink:/x');
    h.component.readLink();
    expect(h.component.received()).toEqual([]);
    expect(h.component.error()).toBeUndefined();
  });

  it("says when the local history can't be loaded", async () => {
    vaccinations.readVaccinations.and.returnValue(throwError(() => ({message: 'offline'})));
    const h = await render();

    expect(h.component.error()).toBe('The local history could not be loaded: offline');
    expect(h.component.localLoading()).toBeFalse();
  });
});
