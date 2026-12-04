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
  return {
    kind,
    text: JSON.stringify(value, null, 2),
    isJson: true,
    resources: [...counts].map(([type, count]) => ({type, count})),
    narratives: narrativesOf(bundle, bundle ? undefined : value),
  };
}

/** A link as pasted: wrapped by a terminal or an email, it holds whitespace that no link has. */
export function cleanShlLink(url: string): string {
  return url.replace(/\s+/g, '');
}

/**
 * The message of a failed backend call: the backend answers errors with
 * their text. With no key for the card's signature it fails on a null key;
 * that one is said plainly.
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
  return text;
}
