import {Clinician, VaccinationEvent} from '../../../core/models';
import {FormType} from '../../../shared/forms/form-config';
import {FormWarnings} from '../../../shared/forms/form-warnings';
import {parseApiDate} from '../../../shared/util/date';
import {VACCINATION_FORM_CONFIG} from '../../vaccination/vaccination-form/vaccination-form.config';

/** One field where a received immunization differs from a local one. */
export interface FieldDifference {
  field: string;
  label: string;
  local: string;
  received: string;
}

/**
 * Left out of the comparison: what the record is rather than what it says.
 * A received record is historical by nature, and the old UI ignored the
 * action code and the update dates too. The information source says who
 * reported it, which differs between an EHR and an IIS for the same
 * immunization (the user's call, 2026-12-04; finer criteria are planned).
 * None of these is listed among the differences either.
 */
const IGNORED = new Set(['primarySource', 'actionCode', 'createdDate', 'updatedDate', 'informationSource']);

function clinicianText(clinician: Clinician | undefined): string {
  if (!clinician) return '';
  return [clinician.namePrefix, clinician.nameFirst, clinician.nameMiddle, clinician.nameLast, clinician.nameSuffix]
    .filter(Boolean)
    .join(' ');
}

function valueText(value: unknown, type: FormType): string {
  if (value === null || value === undefined) return '';
  if (type === FormType.date) {
    const date = parseApiDate(value as string);
    if (!date) return String(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  if (type === FormType.clinician) return clinicianText(value as Clinician);
  return String(value).trim();
}

/**
 * The fields of the immunization form where `received` says something else
 * than `local`, field by field as the form shows them: dates by day,
 * clinicians by name, empty and missing alike.
 */
export function vaccinationDifferences(local: VaccinationEvent, received: VaccinationEvent): FieldDifference[] {
  const differences: FieldDifference[] = [];
  for (const card of VACCINATION_FORM_CONFIG) {
    const read = (record: VaccinationEvent): Record<string, unknown> =>
      ((card.path ? (record as unknown as Record<string, unknown>)[card.path] : record) ?? {}) as Record<string, unknown>;
    for (const field of card.fields) {
      if (IGNORED.has(field.attributeName)) continue;
      const localText = valueText(read(local)[field.attributeName], field.type);
      const receivedText = valueText(read(received)[field.attributeName], field.type);
      if (localText !== receivedText) {
        differences.push({field: field.attributeName, label: field.title, local: localText, received: receivedText});
      }
    }
  }
  return differences;
}

/** The local values beside the fields a merge changes, as the old form highlighted them. */
export function differenceNotes(differences: FieldDifference[]): FormWarnings {
  return Object.fromEntries(differences.map((d) => [d.field, [`Local record: ${d.local || '(empty)'}`]]));
}
