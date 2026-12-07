import {of, throwError} from 'rxjs';
import {
  aCardText,
  aFacility,
  aHumanName,
  aPatient,
  appStateFactory,
  aVaccinationEvent,
  ComponentHarness,
  recordDispatches,
  renderComponent,
} from '../../../testing';
import {EhrPatient, ReceivedHistoryDTO} from '../../core/models';
import {SmartHealthLinkService} from '../../core/services/fhir/smart-health-link.service';
import {initialState as codeMapsInitial} from '../../core/store/code-maps/code-maps.reducer';
import {adapter as facilityAdapter, initialState as facilityInitial} from '../../core/store/facility/facility.reducer';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {adapter as patientAdapter, initialState as patientInitial} from '../../core/store/patient/patient.reducer';
import {ShLinksPageComponent} from './sh-links-page.component';

const LINK = 'https://viewer.example/#shlink:/eyJ1cmwiOiJ4In0';
const CARD = JSON.stringify({
  credentialSubject: {
    fhirBundle: {
      resourceType: 'Bundle',
      entry: [
        {
          resource: {
            resourceType: 'Composition',
            title: 'Patient Summary',
            text: {div: '<div><b>Jane</b><script>alert(1)</script></div>'},
          },
        },
      ],
    },
  },
});

describe('ShLinksPageComponent', () => {
  let service: jasmine.SpyObj<SmartHealthLinkService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<SmartHealthLinkService>('SmartHealthLinkService', ['shlinkRead', 'importShlink', 'qrCodeRead']);
  });

  async function render(patients: EhrPatient[] = []): Promise<ComponentHarness<ShLinksPageComponent>> {
    return renderComponent(ShLinksPageComponent, {
      state: {
        route: {tenantId: 2, facilityId: 4},
        facility: facilityAdapter.setAll([aFacility({id: 4, nameDisplay: 'North clinic'})], facilityInitial),
        patient: patientAdapter.setAll(patients, patientInitial),
        codeMaps: {
          ...codeMapsInitial,
          codeBaseMap: {VACCINATION_CVX_CODE: {'140': {value: '140', label: 'Influenza, seasonal, injectable'}}},
        },
      },
      providers: [{provide: SmartHealthLinkService, useValue: service}],
    });
  }

  it("reads a link with its passcode and key, and shows each document with its narrative, sanitized", async () => {
    service.shlinkRead.and.returnValue(of([CARD, 'https://shl.example/file/2']));
    const h = await render();
    expect(service.shlinkRead).not.toHaveBeenCalled();
    expect(h.text('h1 + .subtitle')).toContain('North clinic');

    h.component.url.set(`  ${LINK} `);
    h.component.passcode.set('1234');
    h.component.jwk.set('{"kty":"EC"}');
    h.component.read();
    h.detectChanges();

    expect(service.shlinkRead).toHaveBeenCalledWith(2, LINK, '1234', '{"kty":"EC"}');
    expect(h.component.documents()!.map((d) => d.kind)).toEqual(['Verifiable credential', 'File location']);
    expect(h.text('.documents')).toContain('Document 1 · Verifiable credential');
    const narrative = h.query<HTMLElement>('.narrative')!;
    expect(narrative.querySelector('b')?.textContent).toBe('Jane');
    expect(narrative.querySelector('script')).toBeNull();
    expect(h.component.tab()).toBe('contents');
  });

  it('shows the patient and immunizations the link holds, saving nothing', async () => {
    service.importShlink.and.returnValue(
      of({
        patient: aPatient({
          names: [{nameFirst: 'Jane', nameLast: 'Doe'}],
          birthDate: '2020-02-03' as never,
          sex: 'F',
          identifiers: [{type: 'MR', value: 'MRN-1', system: 'urn:clinic'}, {value: 'X-2'}] as never,
        }),
        vaccinationEvents: [
          aVaccinationEvent({
            vaccine: {
              vaccineCvxCode: '140',
              administeredDate: '2025-10-01' as never,
              lotNumber: 'LOT-9',
              vaccineMvxCode: 'SKB',
              administeredAmount: '0.5',
              completionStatus: 'CP',
            },
          }),
          aVaccinationEvent({vaccine: undefined}),
        ],
      }),
    );
    const h = await render();
    h.component.url.set(LINK);
    h.component.importHistory();
    h.detectChanges();

    expect(service.importShlink).toHaveBeenCalledWith(2, LINK, '', '');
    expect(h.component.tab()).toBe('history');
    expect(h.component.patientName()).toContain('Jane');
    const [flu, empty] = h.component.immunizations();
    expect([flu.cvx, flu.vaccine, flu.lot, flu.manufacturer, flu.dose, flu.status]).toEqual([
      '140',
      'Influenza, seasonal, injectable',
      'LOT-9',
      'SKB',
      '0.5',
      'CP',
    ]);
    expect(empty.cvx).toBe('');
    expect(h.text('.facts')).toContain('MRN-1');
    expect(h.text('.facts')).toContain('Identifier');
    expect(h.text('.history > app-dashboard-panel tbody')).toContain('LOT-9');
  });

  describe('importing what the link holds', () => {
    const received = aPatient({
      id: undefined,
      names: [aHumanName({nameFirst: 'Tegwen', nameLast: 'Fremont'})],
      birthDate: '2022-11-26' as never,
      identifiers: [{system: 'AIRA-TEST', value: 'C28N1', type: 'MR'}],
    });
    const shot = aVaccinationEvent({id: undefined, vaccine: {vaccineCvxCode: '94', administeredDate: '2026-12-04' as never}});
    const stranger = aPatient({id: 7, names: [aHumanName({nameFirst: 'Ann', nameLast: 'Lee'})], identifiers: [{type: 'MR', value: 'Z-1'}]});
    const twin = aPatient({id: 8, names: [aHumanName({nameFirst: 'tegwen', nameLast: 'FREMONT'})], birthDate: '2022-11-26' as never, identifiers: []});
    const same = aPatient({id: 9, names: [aHumanName({nameFirst: 'T', nameLast: 'F'})], identifiers: [{system: 'AIRA-TEST', value: 'C28N1', type: 'MR'}]});

    async function received_(patients: EhrPatient[]): Promise<ComponentHarness<ShLinksPageComponent>> {
      service.importShlink.and.returnValue(of({patient: received, vaccinationEvents: [shot]}));
      const h = await render(patients);
      h.component.url.set(LINK);
      h.component.importHistory();
      h.detectChanges();
      return h;
    }

    it("loads the facility's patients, lists the look-alikes first, and picks the one with the same identifier", async () => {
      service.importShlink.and.returnValue(of({patient: received, vaccinationEvents: [shot]}));
      const h = await render([stranger, twin, same]);
      expect(h.component.localRows().every((row) => row.match === null)).toBeTrue();

      h.component.url.set(LINK);
      h.component.importHistory();
      h.detectChanges();

      expect(h.component.localRows().map((row) => [row.id, row.mrn, row.match])).toEqual([
        [9, 'C28N1', 'identifier'],
        [8, '', 'demographics'],
        [7, 'Z-1', null],
      ]);
      expect(h.component.selectedLocalId()).toBe(9);
      expect(h.text('.patients')).toContain('Same identifier');
      expect(h.text('.patients')).toContain('Same name and birth date');

      h.component.toggleLocal(9);
      expect(h.component.selectedLocal()).toBeNull();
      h.component.toggleLocal(8);
      expect(h.component.selectedLocal()).toBe(twin);
    });

    it("loads the facility's patients, again when the facility changes", async () => {
      const h = await render();
      const dispatches = recordDispatches(h.store);
      h.store.setState(appStateFactory({route: {tenantId: 2, facilityId: 5}}));
      h.detectChanges();

      expect(dispatches.actions).toEqual([PatientActions.loadPatients({tenantId: 2, facilityId: 5})]);
    });

    it('picks nobody when no patient, or more than one, has the identifier', async () => {
      const h = await received_([stranger, twin, same, {...same, id: 10}]);
      expect(h.component.selectedLocalId()).toBeNull();
      expect(h.component.matchTag(h.component.localRows()[0])?.text).toBe('Same identifier');
      expect(h.component.matchTag(h.component.localRows().at(-1)!)).toBeNull();
    });

    it('opens the patient form on the received patient, as a new one or merged into the selected one', async () => {
      const h = await received_([stranger, same]);

      h.component.openPatientImport();
      expect(h.component.patientDraft()).toEqual({...received, id: undefined});
      expect(h.component.patientDraftTitle()).toBe('Import the patient');
      h.component.patientDraft.set(null);

      h.component.openPatientMerge();
      expect(h.component.patientDraft()?.id).toBe(9);
      expect(h.component.patientDraft()?.names).toEqual(received.names);
      expect(h.component.patientDraftTitle()).toContain('Merge into');
      expect(h.component.patientMergeTooltip()).toContain('received values');

      h.component.toggleLocal(9);
      expect(h.component.patientMergeTooltip()).toBe('Select a local patient first');
      expect(h.component.immunizationMergeTooltip()).toBe('Select or import the local patient first');
      h.component.patientDraft.set(null);
      h.component.openPatientMerge();
      h.component.openImmunizationMerge();
      expect(h.component.patientDraft()).toBeNull();
      expect(h.component.remoteHistoryTarget()).toBeNull();
    });

    it('selects a patient once it is saved, and reloads the list', async () => {
      const h = await received_([stranger]);
      const dispatches = recordDispatches(h.store);
      h.component.openPatientImport();

      h.component.onPatientSaved(12);
      expect(h.component.patientDraft()).toBeNull();
      expect(h.component.selectedLocalId()).toBe(12);
      expect(dispatches.actions).toEqual([PatientActions.loadPatients({tenantId: 2, facilityId: 4})]);

      h.component.onPatientSaved({...stranger});
      expect(h.component.selectedLocalId()).toBe(7);
    });

    it("hands the received immunizations to the Remote history dialog, on the selected patient", async () => {
      const h = await received_([same]);
      expect(h.component.immunizationMergeTooltip()).toContain('history');

      h.component.openImmunizationMerge();
      h.detectChanges();

      expect(h.component.remoteHistoryTarget()).toEqual({
        tenantId: 2,
        facilityId: 4,
        patientId: 9,
        label: jasmine.stringContaining('F') as never,
        received: {from: 'the SMART Health Link', vaccinations: [shot]},
      });
    });
  });

  it("lists a document's entries when it has no narrative, naming the vaccines it knows", async () => {
    const bundle = {
      resourceType: 'Bundle',
      entry: [
        {resource: {resourceType: 'Immunization', vaccineCode: {coding: [{system: 'http://hl7.org/fhir/sid/cvx', code: '140'}]}, occurrenceDateTime: '2025-10-01'}},
        {resource: {resourceType: 'Immunization', vaccineCode: {coding: [{system: 'http://hl7.org/fhir/sid/cvx', code: '94'}]}, occurrenceDateTime: 'soon'}},
      ],
    };
    service.shlinkRead.and.returnValue(of([JSON.stringify({credentialSubject: {fhirBundle: bundle}})]));
    const h = await render();
    h.component.url.set(LINK);
    h.component.read();
    h.detectChanges();

    const items = [...h.queryAll<HTMLElement>('.summary li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(items[0]).toContain('Influenza, seasonal, injectable (CVX 140)');
    expect(items[0]).toContain('2025');
    expect(items[1]).toBe('CVX 94 · soon');
  });

  describe('QR codes', () => {
    const claims = {iss: 'https://iis.example/iis', vc: {credentialSubject: {fhirBundle: {resourceType: 'Bundle', entry: []}}}};

    it("fills in a link's code and reads it", async () => {
      service.shlinkRead.and.returnValue(of([CARD]));
      const h = await render();
      h.component.qrOpen.set(true);
      h.detectChanges();
      expect(document.body.textContent).toContain('Scan a QR code');

      h.component.onQrLink(LINK);

      expect(h.component.url()).toBe(LINK);
      expect(service.shlinkRead).toHaveBeenCalledWith(2, LINK, '', '');
      expect(h.component.cardCheck()).toBeNull();
    });

    it("reads a card's codes through the backend, which checks the signature", async () => {
      service.qrCodeRead.and.returnValue(of(JSON.stringify(claims.vc)));
      const h = await render();
      h.component.onQrCard('shc:/5676');
      h.detectChanges();

      expect(service.qrCodeRead).toHaveBeenCalledWith(2, 4, 'shc:/5676');
      expect(h.component.documents()!.map((d) => d.kind)).toEqual(['Verifiable credential']);
      expect(h.component.cardCheck()).toEqual({verified: true});
      expect(h.text('.documents p-message')).toContain('The backend checked its signature');
    });

    it("offers to read a card the backend can't check without the check, and marks it", async () => {
      service.qrCodeRead.and.returnValue(throwError(() => ({status: 500, error: 'Failed to Read Qr Code eyJ.x.y'})));
      const card = await aCardText(claims);
      const h = await render();
      h.component.onQrCard(card);
      h.detectChanges();

      expect(h.component.error()).toContain('reads only cards this EHR signed');
      expect(h.component.cardFailed()).toBeTrue();
      expect(h.text('.card-retry')).toContain('Read it without checking the signature');

      await h.component.readCardUnchecked();
      h.detectChanges();

      expect(h.component.error()).toBeUndefined();
      expect(h.component.cardFailed()).toBeFalse();
      expect(h.component.cardCheck()).toEqual({verified: false, issuer: 'https://iis.example/iis'});
      expect(h.component.documents()!.map((d) => d.kind)).toEqual(['Verifiable credential']);
      expect(h.text('.documents p-message')).toContain('WITHOUT checking its signature. It names https://iis.example/iis as its issuer.');
      expect(h.component.cardCheckText({verified: false})).toBe('Read from a SMART Health Card QR code WITHOUT checking its signature.');

      // A link read afterwards is not a card.
      service.shlinkRead.and.returnValue(of([CARD]));
      h.component.url.set(LINK);
      h.component.read();
      expect(h.component.cardCheck()).toBeNull();
    });

    it("says when the card can't be decoded either, and reads nothing without a card", async () => {
      service.qrCodeRead.and.returnValue(throwError(() => ({status: 500, error: 'Failed to Read Qr Code x'})));
      const h = await render();
      await h.component.readCardUnchecked();
      h.component.readCard();
      expect(service.qrCodeRead).not.toHaveBeenCalled();

      h.component.onQrCard('shc:/0000');
      await h.component.readCardUnchecked();

      expect(h.component.error()).toBe('The card could not be read: its digits do not make a SMART Health Card.');
      expect(h.component.reading()).toBeFalse();
      expect(h.component.documents()).toBeNull();
    });
  });

  it('says when the link names no patient', async () => {
    service.importShlink.and.returnValue(of(null as never as ReceivedHistoryDTO));
    const h = await render();
    h.component.url.set(LINK);
    h.component.importHistory();
    h.detectChanges();

    expect(h.text('.panel-note')).toContain('names no patient');
    expect(h.component.immunizations()).toEqual([]);
  });

  it("shows the backend's error and sends nothing without a link", async () => {
    service.shlinkRead.and.returnValue(throwError(() => ({status: 500, error: 'Invalid shlink'})));
    service.importShlink.and.returnValue(throwError(() => ({status: 500, error: 'Error retrieving Manifest'})));
    const h = await render();

    h.component.read();
    h.component.importHistory();
    expect(service.shlinkRead).not.toHaveBeenCalled();

    h.component.url.set('not a link');
    h.component.read();
    h.detectChanges();
    expect(h.text('p-message')).toContain('The link could not be read: Invalid shlink');
    expect(h.component.reading()).toBeFalse();

    h.component.importHistory();
    expect(h.component.error()).toContain('Error retrieving Manifest');
    expect(h.component.importing()).toBeFalse();
    expect(h.component.documents()).toBeNull();
  });
});
