import {cleanShlLink, readShlDocument, shlErrorText} from './shl-contents';

const IPS = {
  resourceType: 'Bundle',
  entry: [
    {
      resource: {
        resourceType: 'Composition',
        title: 'Patient Summary',
        text: {div: '<div>Summary</div>'},
        section: [
          {title: 'Immunizations', text: {div: '<div><table><tr><td>Flu</td></tr></table></div>'}},
          {code: {text: 'Allergies'}, text: {div: '<div>None</div>'}},
          {text: {div: '<div>Untitled</div>'}},
          {title: 'Empty'},
        ],
      },
    },
    {resource: {resourceType: 'Patient'}},
    {resource: {resourceType: 'Immunization'}},
    {resource: {resourceType: 'Immunization'}},
  ],
};

describe('readShlDocument', () => {
  it('reads a health card: its bundle inside the credential, resources counted', () => {
    const card = {vc: {type: ['https://smarthealth.cards#health-card'], credentialSubject: {fhirBundle: IPS}}};
    const document = readShlDocument(JSON.stringify(card));

    expect(document.kind).toBe('Verifiable credential');
    expect(document.isJson).toBeTrue();
    expect(document.resources).toEqual([
      {type: 'Composition', count: 1},
      {type: 'Patient', count: 1},
      {type: 'Immunization', count: 2},
    ]);
    expect(document.narratives.map((n) => n.title)).toEqual(['Patient Summary', 'Immunizations', 'Allergies', 'Section']);
    expect(document.text).toContain('\n  "vc": {');
  });

  it("counts the single resource a card holds in place of a bundle, as this EHR's cards do", () => {
    const document = readShlDocument('{"credentialSubject":{"fhirBundle":{"resourceType":"Patient","text":{"div":"<div>Ann</div>"}}}}');
    expect(document.resources).toEqual([{type: 'Patient', count: 1}]);
  });

  it('reads a credential without its vc wrapper', () => {
    expect(readShlDocument('{"credentialSubject":{"fhirBundle":{"resourceType":"Bundle"}}}').kind).toBe('Verifiable credential');
  });

  it('reads a FHIR bundle the backend encoded twice', () => {
    const document = readShlDocument(JSON.stringify(JSON.stringify(IPS)));

    expect(document.kind).toBe('FHIR Bundle');
    expect(document.narratives.length).toBe(4);
  });

  it('reads a single resource and its narrative', () => {
    const document = readShlDocument('{"resourceType":"Patient","text":{"div":"<div>Jane</div>"}}');

    expect(document.kind).toBe('FHIR Patient');
    expect(document.resources).toEqual([]);
    expect(document.narratives).toEqual([{title: 'Summary', html: '<div>Jane</div>'}]);
  });

  it("summarizes the entries of a summary-mode IPS, which carries no narrative, as an IIS Sandbox sends it", () => {
    const absent = (code: string, display: string) => ({coding: [{system: 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips', code, display}]});
    const bundle = {
      resourceType: 'Bundle',
      entry: [
        {resource: {resourceType: 'Composition', title: 'Patient Summary as of 12/04/2026'}},
        {resource: {resourceType: 'Patient'}},
        {resource: {resourceType: 'Immunization', vaccineCode: {coding: [{system: 'http://hl7.org/fhir/sid/cvx', code: '94'}]}, occurrenceDateTime: '2026-12-04T00:00:00-05:00'}},
        {resource: {resourceType: 'Immunization', vaccineCode: {text: 'Flu', coding: [{system: 'http://hl7.org/fhir/sid/cvx', code: '140'}]}}},
        {resource: {resourceType: 'Immunization', vaccineCode: {coding: [{system: 'urn:oid:1.2.3', code: 'X1'}]}}},
        {resource: {resourceType: 'Immunization'}},
        {resource: {resourceType: 'AllergyIntolerance', code: absent('no-allergy-info', 'No information about allergies')}},
        {resource: {resourceType: 'MedicationStatement', medicationCodeableConcept: absent('no-medication-info', 'No information about medications')}},
        {resource: {resourceType: 'MedicationRequest', medicationReference: {display: 'Aspirin'}, authoredOn: '2026-01-02'}},
        {resource: {resourceType: 'Condition', code: absent('no-problem-info', 'No information about problems')}},
        {resource: {resourceType: 'Organization', name: 'o'}},
      ],
    };
    const document = readShlDocument(JSON.stringify({credentialSubject: {fhirBundle: bundle}}));

    expect(document.narratives).toEqual([]);
    expect(document.summary).toEqual([
      {title: 'Allergies and intolerances', items: [{text: 'No information about allergies'}]},
      {title: 'Medications', items: [{text: 'No information about medications'}, {text: 'Aspirin', date: '2026-01-02'}]},
      {title: 'Problems', items: [{text: 'No information about problems'}]},
      {
        title: 'Immunizations',
        items: [
          {text: 'CVX 94', date: '2026-12-04T00:00:00-05:00', cvx: '94'},
          {text: 'Flu', cvx: '140'},
          {text: 'urn:oid:1.2.3 X1'},
          {text: 'No code'},
        ],
      },
    ]);
  });

  it('summarizes nothing when the document has its narratives, or no bundle', () => {
    expect(readShlDocument(JSON.stringify(IPS)).summary).toEqual([]);
    expect(readShlDocument('{"resourceType":"Immunization","vaccineCode":{"text":"Flu"}}').summary).toEqual([]);
    expect(readShlDocument('https://shl.example/file/1').summary).toEqual([]);
  });

  it('keeps what is not a JSON object as text: a file location, anything else', () => {
    expect(readShlDocument('https://shl.example/file/1')).toEqual(
      jasmine.objectContaining({kind: 'File location', text: 'https://shl.example/file/1', isJson: false}),
    );
    expect(readShlDocument('"not json either').kind).toBe('Text');
    expect(readShlDocument('[1]').kind).toBe('Text');
    expect(readShlDocument('{"a":1}').kind).toBe('JSON');
  });
});

describe('shlErrorText', () => {
  it("prefers the backend's text, then its message, then the error's", () => {
    expect(shlErrorText({error: 'Invalid shlink', message: 'Http failure'})).toBe('Invalid shlink');
    expect(shlErrorText({error: {message: 'Bad passcode'}})).toBe('Bad passcode');
    expect(shlErrorText({error: '  ', message: 'Http failure'})).toBe('Http failure');
    expect(shlErrorText('offline')).toBe('offline');
  });

  it("says plainly when the link's server answers an error instead of a manifest", () => {
    const text = shlErrorText({error: 'Invalid Manifest: Unrecognized field "code" (class org.immregistries.ehr.shlink.model.ShLinkManifest), not marked as ignorable'});
    expect(text).toContain('answered with an error instead of the link');
    expect(shlErrorText({error: 'Invalid Manifest: something else'})).toBe('Invalid Manifest: something else');
  });

  it("says plainly when the backend can't check a QR code's card", () => {
    expect(shlErrorText({error: 'Failed to Read Qr Code eyJ1c2UiOi.zVbbbts4.sig'})).toContain('reads only cards this EHR signed');
  });

  it('says plainly when no key matches the card', () => {
    const text = shlErrorText({error: 'Cannot invoke "com.nimbusds.jose.jwk.JWK.getKeyType()" because "jwk" is null'});
    expect(text).toContain('no key matches the signature');
    expect(text).toContain('/iis/.well-known/jwks.json');
  });
});

describe('cleanShlLink', () => {
  it('leaves out the line breaks and spaces a terminal wraps a link with', () => {
    expect(cleanShlLink('  shlink:/eyJ1cmwi\n  OiJ4In0 I \r\n')).toBe('shlink:/eyJ1cmwiOiJ4In0I');
  });
});
