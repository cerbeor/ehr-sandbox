import {of, throwError} from 'rxjs';
import {aFacility, aPatient, aVaccinationEvent, ComponentHarness, renderComponent} from '../../../testing';
import {ReceivedHistoryDTO} from '../../core/models';
import {SmartHealthLinkService} from '../../core/services/fhir/smart-health-link.service';
import {initialState as codeMapsInitial} from '../../core/store/code-maps/code-maps.reducer';
import {adapter as facilityAdapter, initialState as facilityInitial} from '../../core/store/facility/facility.reducer';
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
    service = jasmine.createSpyObj<SmartHealthLinkService>('SmartHealthLinkService', ['shlinkRead', 'importShlink']);
  });

  async function render(): Promise<ComponentHarness<ShLinksPageComponent>> {
    return renderComponent(ShLinksPageComponent, {
      state: {
        route: {tenantId: 2, facilityId: 4},
        facility: facilityAdapter.setAll([aFacility({id: 4, nameDisplay: 'North clinic'})], facilityInitial),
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
    expect(h.text('tbody')).toContain('LOT-9');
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
