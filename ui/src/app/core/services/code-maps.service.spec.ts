import {isDeprecated, withoutDeprecated} from '@cerbeor/sandbox-ui/fhir';
import {aCode} from '@cerbeor/sandbox-ui/testing';
import {firstValueFrom} from 'rxjs';
import {CODE_MAPS_SAMPLE, createHttpHarness, HttpHarness} from '../../../testing';
import {CodeMapsService, IDENTIFIER_TYPE_SYSTEM_FILE} from './code-maps.service';

describe('CodeMapsService', () => {
  let h: HttpHarness<CodeMapsService>;

  beforeEach(() => {
    h = createHttpHarness(CodeMapsService);
  });

  afterEach(() => h.verify());

  it('reads the codebase into codesets keyed by type and value', async () => {
    const codeMap = firstValueFrom(h.service.readCodeMaps());
    h.expectOne('GET', '/ehr/code_maps').flush({
      codeBaseMap: {VACCINATION_CVX_CODE: {'08': aCode()}},
      productMap: {},
    });

    expect((await codeMap)['VACCINATION_CVX_CODE']['08'].label).toBe('Hep B, adolescent or pediatric');
  });

  it('reads the real response, including codes the default view hides', async () => {
    const codeMap = firstValueFrom(h.service.readCodeMaps());
    h.expectOne('GET', '/ehr/code_maps').flush(CODE_MAPS_SAMPLE);

    const map = await codeMap;
    expect(map['VACCINATION_CVX_CODE']['01'].label).toBe('DTP');
    expect(Object.keys(map)).toContain('PATIENT_RACE');
    const race = Object.values(map['PATIENT_RACE']);
    expect(race.some(isDeprecated)).withContext('sample keeps a deprecated race code').toBeTrue();
    expect(Object.values(withoutDeprecated(map['PATIENT_RACE'])).some(isDeprecated)).toBeFalse();
  });

  it('gives an empty codebase when the response is not a code map', async () => {
    const codeMap = firstValueFrom(h.service.readCodeMaps());
    h.expectOne('GET', '/ehr/code_maps').flush({error: 'unexpected'});

    expect(await codeMap).toEqual({});
  });

  it('loads the bundled identifier type code system', async () => {
    const system = firstValueFrom(h.service.readIdentifierTypeCodeSystem());
    h.expectOne('GET', IDENTIFIER_TYPE_SYSTEM_FILE).flush({resourceType: 'CodeSystem', concept: []});

    expect((await system).resourceType).toBe('CodeSystem');
  });
});
