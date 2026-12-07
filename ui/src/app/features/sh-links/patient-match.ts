import {EhrPatient} from '../../core/models';
import {parseApiDate} from '../../shared/util/date';

/** How a local patient matches a received one, strongest first. */
export type PatientMatch = 'identifier' | 'demographics';

export const PATIENT_MATCH_TAGS: Record<PatientMatch, {text: string; severity: 'success' | 'info'}> = {
  identifier: {text: 'Same identifier', severity: 'success'},
  demographics: {text: 'Same name and birth date', severity: 'info'},
};

/** Sorts look-alikes first: identifier matches, then demographic ones, then the rest. */
export const MATCH_ORDER: Record<PatientMatch | 'none', number> = {identifier: 0, demographics: 1, none: 2};

/** The identifier a person would call the MRN: the MR one, else the first. */
export function mrnOf(patient: EhrPatient): string {
  const identifiers = patient.identifiers ?? [];
  return (identifiers.find((identifier) => identifier.type === 'MR') ?? identifiers[0])?.value ?? '';
}

const normalized = (value: string | undefined | null): string => (value ?? '').trim().toLowerCase();

function day(value: unknown): string {
  const date = parseApiDate(value as string | Date | undefined);
  if (!date) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Whether a local patient is the received one, as far as the record says:
 * an identifier with the same value (and the same system, when both name
 * one), else a name with the same first and last name and the same birth
 * date. A sandbox's records are often wrong on purpose, so this only points
 * at candidates: the user picks.
 */
export function patientMatch(received: EhrPatient, local: EhrPatient): PatientMatch | null {
  const sameIdentifier = (received.identifiers ?? []).some((theirs) => {
    const value = normalized(theirs.value);
    if (!value) return false;
    return (local.identifiers ?? []).some((ours) => {
      if (normalized(ours.value) !== value) return false;
      const [a, b] = [normalized(theirs.system), normalized(ours.system)];
      return !a || !b || a === b;
    });
  });
  if (sameIdentifier) return 'identifier';

  const birthDate = day(received.birthDate);
  if (!birthDate || birthDate !== day(local.birthDate)) return null;
  const names = (patient: EhrPatient) =>
    (patient.names ?? [])
      .map((name) => [normalized(name.nameFirst), normalized(name.nameLast)])
      .filter(([first, last]) => first && last)
      .map(([first, last]) => `${first}|${last}`);
  const ours = new Set(names(local));
  return names(received).some((name) => ours.has(name)) ? 'demographics' : null;
}
