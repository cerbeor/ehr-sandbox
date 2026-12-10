import {BulkExchange, BulkImportStatus, EhrGroup, EhrPatient, VaccinationEvent} from '../../../core/models';

/** How many times the backend asks the IIS before it fails the import (EhrGroupController.MAX_STATUS_CHECKS). */
export const MAX_ATTEMPTS = 30;
/** How often the importer reads the backend's status while the IIS prepares the files. */
export const POLL_MS = 3000;

/**
 * Where an import is: none yet, the IIS preparing its files (the backend
 * asking it), failed (the backend stopped, saying why), cancelled (the IIS
 * accepted the export's cancel), or the files ready (the manifest in hand).
 */
export type ImportPhase = 'idle' | 'running' | 'failed' | 'cancelled' | 'ready';

export function importPhase(status: BulkImportStatus | null | undefined): ImportPhase {
  if (!status?.status) return 'idle';
  if (status.status.toLowerCase() === 'failed') return 'failed';
  if (status.status.toLowerCase() === 'cancelled') return 'cancelled';
  if (status.status.toLowerCase() === 'done' || status.result) return 'ready';
  return 'running';
}

/** The timeline step a failed import stopped at: the request (refused, no status url) or the preparing. */
export function failedStep(status: BulkImportStatus | null | undefined): 1 | 2 {
  return status?.checkUrl ? 2 : 1;
}

export interface ManifestEntry {
  type: string;
  url: string;
  /** The number of resources, when the IIS gives it (optional in the Bulk Data spec). */
  count?: number;
}

/** A bulk export's manifest, as far as it can be read: never throws (an IIS may send anything). */
export interface Manifest {
  transactionTime?: string;
  files: ManifestEntry[];
  /** The OperationOutcome files the IIS lists for what it could not export. */
  errors: ManifestEntry[];
}

function entries(value: unknown): ManifestEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .filter((e) => typeof e['type'] === 'string' && typeof e['url'] === 'string')
    .map((e) => ({type: e['type'] as string, url: e['url'] as string, count: typeof e['count'] === 'number' ? e['count'] : undefined}));
}

export function readManifest(result: string | null | undefined): Manifest | null {
  if (!result) return null;
  try {
    const parsed: unknown = JSON.parse(result);
    if (!parsed || typeof parsed !== 'object') return null;
    const manifest = parsed as Record<string, unknown>;
    return {
      transactionTime: typeof manifest['transactionTime'] === 'string' ? manifest['transactionTime'] : undefined,
      files: entries(manifest['output']),
      errors: entries(manifest['error']),
    };
  } catch {
    return null;
  }
}

/** A file's name, the end of its url. */
export function fileName(url: string): string {
  const path = url.split('?')[0].replace(/\/+$/, '');
  return path.slice(path.lastIndexOf('/') + 1) || url;
}

/** "just now", "12 s ago", "3 min ago", "2 h ago", or the date. */
export function relativeTime(time: number | string | undefined, now: number): string {
  const at = typeof time === 'string' ? Date.parse(time) : time;
  if (!at || Number.isNaN(at)) return '';
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(at).toLocaleDateString();
}

/**
 * Why an import cannot start for this group, or null: the backend finds the
 * group on its IIS through the identifier the IIS gave it.
 */
export function importBlocker(group: EhrGroup | undefined): string | null {
  if (!group) return null;
  if (!group.immunizationRegistry) {
    return 'This group is not linked to an IIS: there is nothing to import it from. Create the group with a remote IIS.';
  }
  if (!group.identifiers?.length) {
    return 'The IIS gave this group no identifier, so the EHR cannot find it there. Try IIS refresh in the group tools.';
  }
  return null;
}

/** One line for a previewed record: a patient's name and birth date, or an immunization's vaccine and date. */
export function recordLabel(record: EhrPatient | VaccinationEvent): string {
  if ('vaccine' in record && record.vaccine) {
    const v = record.vaccine;
    return [v.vaccineCvxCode ? `CVX ${v.vaccineCvxCode}` : 'Immunization', v.administeredDate ? String(v.administeredDate).slice(0, 10) : '']
      .filter(Boolean)
      .join(' · ');
  }
  const patient = record as EhrPatient;
  const name = `${patient.names?.[0]?.nameFirst ?? ''} ${patient.names?.[0]?.nameLast ?? ''}`.trim();
  return [name || 'Patient', patient.birthDate ? String(patient.birthDate).slice(0, 10) : ''].filter(Boolean).join(' · ');
}

/** Who an exchange was from: the importer's user, the EHR's thread, or the EHR on its own (no request). */
export function exchangeSource(exchange: BulkExchange): string {
  if (!exchange.method) return 'EHR';
  return exchange.asked ? 'You' : 'EHR thread';
}

/** An exchange's answer as a tag: the IIS's code, coloured by what it means. */
export function exchangeTag(exchange: BulkExchange): {value: string; severity: 'success' | 'info' | 'danger' | 'secondary'} {
  if (!exchange.method) return {value: 'Note', severity: 'secondary'};
  const status = exchange.status ?? 0;
  if (!status) return {value: 'No answer', severity: 'danger'};
  if (status === 202) return {value: '202', severity: 'info'};
  if (status >= 200 && status < 300) return {value: String(status), severity: 'success'};
  return {value: String(status), severity: 'danger'};
}

/** A url's path and query, shorter than the whole url in a log line. */
export function urlPath(url: string | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname + parsed.search);
  } catch {
    return url;
  }
}

/** A time of day to the second, as a log shows it. */
export function clockTime(time: number | undefined): string {
  return time ? new Date(time).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'}) : '';
}
