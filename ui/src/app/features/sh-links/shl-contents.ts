/** A narrative a document carries (an IPS Composition's, or a section's), as FHIR XHTML. */
export interface ShlNarrative {
  title: string;
  html: string;
}

/** One document a SMART Health Link held, as the backend returned it. */
export interface ShlDocument {
  kind: string;
  /** Pretty-printed when it is JSON, else as returned. */
  text: string;
  isJson: boolean;
  /** Resources in its bundle, per type, in order of first appearance. */
  resources: {type: string; count: number}[];
  narratives: ShlNarrative[];
  /**
   * What its clinical entries say, for a bundle sent without narratives (an
   * IIS Sandbox sends its IPS in summary mode, its texts stripped).
   */
  summary: ShlSummarySection[];
}

/** One line of a summary: the entry's code, as its display or its code. */
export interface ShlSummaryItem {
  text: string;
  date?: string;
  /** The CVX code of an immunization, for the page to name the vaccine. */
  cvx?: string;
}

export interface ShlSummarySection {
  title: string;
  items: ShlSummaryItem[];
}

/** The IPS sections, in the IPS order, with the element that holds each entry's code. */
const SUMMARY_SECTIONS: {type: string; title: string; code: string; date: string[]}[] = [
  {type: 'AllergyIntolerance', title: 'Allergies and intolerances', code: 'code', date: ['onsetDateTime', 'recordedDate']},
  {type: 'MedicationStatement', title: 'Medications', code: 'medicationCodeableConcept', date: ['effectiveDateTime']},
  {type: 'MedicationRequest', title: 'Medications', code: 'medicationCodeableConcept', date: ['authoredOn']},
  {type: 'Condition', title: 'Problems', code: 'code', date: ['onsetDateTime', 'recordedDate']},
  {type: 'Immunization', title: 'Immunizations', code: 'vaccineCode', date: ['occurrenceDateTime', 'occurrenceString']},
  {type: 'Procedure', title: 'Procedures', code: 'code', date: ['performedDateTime']},
  {type: 'Observation', title: 'Results', code: 'code', date: ['effectiveDateTime']},
];

const CVX_SYSTEM = 'http://hl7.org/fhir/sid/cvx';

function codeText(concept: Json | undefined, reference?: Json): {text: string; cvx?: string} {
  const codings: Json[] = Array.isArray(concept?.['coding']) ? concept['coding'] : [];
  const cvx = codings.find((coding) => coding?.['system'] === CVX_SYSTEM)?.['code'];
  const named = concept?.['text'] ?? codings.find((coding) => coding?.['display'])?.['display'] ?? reference?.['display'];
  if (named) return {text: String(named), cvx};
  const first = codings.find((coding) => coding?.['code']);
  if (cvx) return {text: `CVX ${cvx}`, cvx};
  if (first) return {text: `${String(first['system'] ?? '').split('/').pop() || 'Code'} ${first['code']}`};
  return {text: 'No code'};
}

function summaryOf(bundle: Json | undefined): ShlSummarySection[] {
  const resources: Json[] = (Array.isArray(bundle?.['entry']) ? bundle['entry'] : []).map((e: Json) => e?.['resource']).filter(isObject);
  const sections = new Map<string, ShlSummaryItem[]>();
  for (const {type, title, code, date} of SUMMARY_SECTIONS) {
    for (const resource of resources.filter((r) => r['resourceType'] === type)) {
      const {text, cvx} = codeText(resource[code], resource['medicationReference']);
      const when = date.map((field) => resource[field]).find((value) => typeof value === 'string');
      const items = sections.get(title) ?? [];
      items.push({text, ...(when ? {date: when} : {}), ...(cvx ? {cvx} : {})});
      sections.set(title, items);
    }
  }
  return [...sections].map(([title, items]) => ({title, items}));
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function narrativesOf(bundle: Json | undefined, resource: Json | undefined): ShlNarrative[] {
  const entries: Json[] = Array.isArray(bundle?.['entry']) ? bundle['entry'] : [];
  const composition = entries.map((e) => e?.['resource']).find((r) => r?.['resourceType'] === 'Composition');
  const source = composition ?? resource;
  if (!isObject(source)) return [];
  const narratives: ShlNarrative[] = [];
  if (source['text']?.['div']) {
    narratives.push({title: source['title'] ?? 'Summary', html: source['text']['div']});
  }
  for (const section of Array.isArray(source['section']) ? source['section'] : []) {
    if (section?.['text']?.['div']) {
      narratives.push({title: section['title'] ?? section['code']?.['text'] ?? 'Section', html: section['text']['div']});
    }
  }
  return narratives;
}

/**
 * Reads one of the strings `$read-sh-link` answers with: a verifiable
 * credential (a SMART Health Card's claims, its FHIR bundle inside), a FHIR
 * resource (sent JSON-encoded twice by the backend), or the location of a
 * file it did not fetch.
 */
export function readShlDocument(raw: string): ShlDocument {
  let value = parse(raw);
  if (typeof value === 'string') value = parse(value) ?? value;
  if (!isObject(value)) {
    const text = typeof value === 'string' ? value : raw;
    return {
      kind: /^https?:\/\//.test(text.trim()) ? 'File location' : 'Text',
      text,
      isJson: false,
      resources: [],
      narratives: [],
      summary: [],
    };
  }
  const credential = isObject(value['vc']) ? value['vc'] : value;
  let kind: string;
  let bundle: Json | undefined;
  if (isObject(credential['credentialSubject'])) {
    kind = 'Verifiable credential';
    bundle = credential['credentialSubject']['fhirBundle'];
  } else if (value['resourceType'] === 'Bundle') {
    kind = 'FHIR Bundle';
    bundle = value;
  } else {
    kind = value['resourceType'] ? `FHIR ${value['resourceType']}` : 'JSON';
  }
  const counts = new Map<string, number>();
  for (const entry of Array.isArray(bundle?.['entry']) ? bundle['entry'] : []) {
    const type = entry?.['resource']?.['resourceType'];
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  // A card's "bundle" can be a single resource: this EHR's own cards hold the resource it signed.
  const single = bundle?.['resourceType'];
  if (typeof single === 'string' && single !== 'Bundle') counts.set(single, 1);
  const narratives = narrativesOf(bundle, bundle ? undefined : value);
  return {
    kind,
    text: JSON.stringify(value, null, 2),
    isJson: true,
    resources: [...counts].map(([type, count]) => ({type, count})),
    narratives,
    summary: narratives.length ? [] : summaryOf(bundle),
  };
}

/** A link as pasted: wrapped by a terminal or an email, it holds whitespace that no link has. */
export function cleanShlLink(url: string): string {
  return url.replace(/\s+/g, '');
}

/**
 * The message of a failed backend call: the backend answers errors with
 * their text. With no key for the card's signature it fails on a null key,
 * a QR code's card it can't check fails with the whole card in the
 * message, and a link whose server answers an error fails on parsing that
 * answer as a manifest; those are said plainly.
 */
export function shlErrorText(err: unknown): string {
  const error = (err as {error?: unknown})?.error;
  let text: string;
  if (typeof error === 'string' && error.trim()) text = error;
  else if (isObject(error) && typeof error['message'] === 'string') text = error['message'];
  else text = (err as {message?: string})?.message ?? String(err);
  if (/"jwk" is null/.test(text)) {
    return (
      'no key matches the signature of its health card. Paste the public key (JWK) of the issuer, ' +
      'the one whose "kid" is in the card, into "Issuer public key" (an IIS Sandbox publishes its ' +
      'keys at /iis/.well-known/jwks.json: paste one key of that list, not the list).'
    );
  }
  if (/^Invalid Manifest: Unrecognized field "(code|message|error|status)"/.test(text.trim())) {
    return (
      "the server the link points to answered with an error instead of the link's manifest: the link may " +
      'have expired or been removed there (an IIS Sandbox forgets its stored links when its data is reset).'
    );
  }
  if (/^Failed to Read Qr Code/i.test(text.trim())) {
    return (
      'the backend could not check its signature. It checks cards against your own key, so it reads only ' +
      'cards this EHR signed: this one was signed by someone else, or is damaged.'
    );
  }
  return text;
}
