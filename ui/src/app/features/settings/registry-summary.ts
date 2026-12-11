import {ImmunizationRegistry} from '../../core/models';

/**
 * How the backend authenticates to an IIS, worked out from what is saved (there
 * is no stored method): a username means Basic auth (and the SOAP username and
 * password); no username but a password means that password is sent as a Bearer
 * token; neither means no credentials are sent.
 */
export type RegistryAuthMethod = 'basic' | 'token' | 'none';

export function registryAuthMethod(registry: Pick<ImmunizationRegistry, 'iisUsername' | 'iisPassword'>): RegistryAuthMethod {
  if (registry.iisUsername?.trim()) return 'basic';
  return registry.iisPassword?.trim() ? 'token' : 'none';
}

export const AUTH_METHODS: {value: RegistryAuthMethod; label: string; tag: string; icon: string}[] = [
  {value: 'basic', label: 'Username & password', tag: 'Basic', icon: 'pi pi-user'},
  {value: 'token', label: 'Bearer token', tag: 'Token', icon: 'pi pi-key'},
  {value: 'none', label: 'None', tag: 'No auth', icon: 'pi pi-lock-open'},
];

export function authMethodTag(method: RegistryAuthMethod): {tag: string; icon: string} {
  const found = AUTH_METHODS.find((m) => m.value === method)!;
  return {tag: found.tag, icon: found.icon};
}

/** The protocols an IIS connection can be used for, from the urls filled in. */
export function registryProtocols(registry: ImmunizationRegistry): string[] {
  const protocols: string[] = [];
  if (registry.iisFhirUrl?.trim()) protocols.push('FHIR');
  if (registry.iisFhirMessagingUrl?.trim()) protocols.push('Messaging');
  if (registry.iisHl7Url?.trim()) protocols.push('HL7v2');
  return protocols;
}

/** The host (and port) of the connection's first url, or the url itself when it doesn't parse. */
export function registryHost(registry: ImmunizationRegistry): string {
  const url = [registry.iisFhirUrl, registry.iisFhirMessagingUrl, registry.iisHl7Url].map((u) => u?.trim()).find(Boolean);
  if (!url) return '';
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** One extra http header of a connection. */
export interface HeaderRow {
  name: string;
  value: string;
}

/**
 * The saved extra headers, one "Name: value" per line, as rows; as the backend
 * reads them, the value keeps any further colon and nameless lines are skipped.
 */
export function parseHeaders(text: string | null | undefined): HeaderRow[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((line) => {
      const colon = line.indexOf(':');
      return colon < 0
        ? {name: line.trim(), value: ''}
        : {name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim()};
    })
    .filter((row) => row.name);
}

/** The rows back as saved text; rows without a name are dropped, as the backend would. */
export function formatHeaders(rows: HeaderRow[]): string {
  return rows
    .filter((row) => row.name.trim())
    .map((row) => `${row.name.trim()}: ${row.value.trim()}`)
    .join('\n');
}
