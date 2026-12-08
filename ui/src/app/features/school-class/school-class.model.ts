import {EhrGroup, EhrGroupCharacteristic, EhrIdentifier, GroupMember, SCHOOL_CLASS_CODE} from '../../core/models';
import {FormOption} from '../../shared/forms/form-config';
import {parseApiDate} from '../../shared/util/date';

/**
 * A school class as its form and dashboard see it. It is stored as an EHR
 * group (code SCHOOL_CLASS_CODE) whose school data are characteristics of
 * the system below, one per field, so the FHIR Group carries them too
 * (characteristic.code = system|code, value as text, the school year as
 * the period). The HL7v2 report will read them from there.
 */
export interface SchoolClass {
  name?: string;
  description?: string;
  /** A homeroom (the grade's class) or an optional course, such as a language class. */
  kind?: string;
  /** The course's subject, e.g. Spanish. */
  subject?: string;
  schoolName?: string;
  /** The school's identifier, e.g. its state or NCES id. */
  schoolId?: string;
  /** A GRADE_OPTIONS code. */
  grade?: string;
  section?: string;
  teacher?: string;
  yearStart?: Date | null;
  yearEnd?: Date | null;
  /** The class's own identifiers (the group's). */
  identifiers?: EhrIdentifier[];
}

/** The code system of a school class's characteristics. */
export const SCHOOL_CLASS_SYSTEM = 'urn:ehr-sandbox:school-class';

/** The characteristic code of each text field. */
const TEXT_CHARACTERISTICS = {
  kind: 'class-kind',
  subject: 'subject',
  schoolName: 'school-name',
  schoolId: 'school-id',
  grade: 'grade',
  section: 'section',
  teacher: 'teacher',
} as const satisfies Partial<Record<keyof SchoolClass, string>>;

/** The characteristic holding the school year, as its period. */
const YEAR_CHARACTERISTIC = 'school-year';

export const KIND_OPTIONS: FormOption[] = [
  {code: 'homeroom', display: 'Homeroom', definition: "The grade's class"},
  {code: 'course', display: 'Optional course', definition: 'e.g. a language class'},
];

/** Pre-kindergarten to grade 12, coded as in CEDS (PK, KG, 01–12). */
export const GRADE_OPTIONS: FormOption[] = [
  {code: 'PK', display: 'Pre-kindergarten'},
  {code: 'KG', display: 'Kindergarten'},
  ...Array.from({length: 12}, (_, i) => ({code: String(i + 1).padStart(2, '0'), display: `Grade ${i + 1}`})),
];

function ours(group: EhrGroup | undefined): EhrGroupCharacteristic[] {
  return (group?.ehrGroupCharacteristics ?? []).filter((c) => c.codeSystem === SCHOOL_CLASS_SYSTEM);
}

/** A group's school class fields; a new class is a homeroom. */
export function toSchoolClass(group: EhrGroup | undefined): SchoolClass {
  const characteristics = ours(group);
  const valueOf = (code: string): string => characteristics.find((c) => c.codeValue === code)?.value ?? '';
  const year = characteristics.find((c) => c.codeValue === YEAR_CHARACTERISTIC);
  const text = Object.fromEntries(
    Object.entries(TEXT_CHARACTERISTICS).map(([field, code]) => [field, valueOf(code)]),
  ) as Pick<SchoolClass, keyof typeof TEXT_CHARACTERISTICS>;
  return {
    name: group?.name ?? '',
    description: group?.description ?? '',
    ...text,
    kind: text.kind || (group ? '' : 'homeroom'),
    yearStart: parseApiDate(year?.periodStart) ?? null,
    yearEnd: parseApiDate(year?.periodEnd) ?? null,
    identifiers: group?.identifiers ?? [],
  };
}

/**
 * The group to save for `value`: the reserved code, one characteristic per
 * filled field, and the group's other characteristics (another system's)
 * kept as they were. Never linked to an IIS: the class is reported by its
 * own HL7v2 message.
 */
export function toSchoolClassGroup(value: SchoolClass, existing?: EhrGroup): EhrGroup {
  const others = (existing?.ehrGroupCharacteristics ?? []).filter((c) => c.codeSystem !== SCHOOL_CLASS_SYSTEM);
  const school: EhrGroupCharacteristic[] = Object.entries(TEXT_CHARACTERISTICS)
    .filter(([field]) => value[field as keyof SchoolClass])
    .map(([field, code]) => ({codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: code, value: String(value[field as keyof SchoolClass])}));
  if (value.yearStart || value.yearEnd) {
    school.push({
      codeSystem: SCHOOL_CLASS_SYSTEM,
      codeValue: YEAR_CHARACTERISTIC,
      value: schoolYearLabel(value.yearStart, value.yearEnd),
      periodStart: value.yearStart ?? undefined,
      periodEnd: value.yearEnd ?? undefined,
    });
  }
  return {
    ...(existing?.id ? {id: existing.id} : {}),
    name: value.name ?? '',
    description: value.description ?? '',
    type: existing?.type ?? 'person',
    code: SCHOOL_CLASS_CODE,
    ehrGroupCharacteristics: [...others, ...school],
    identifiers: value.identifiers ?? [],
  };
}

/** e.g. "2026–2027", or a single year when only one end is known. */
export function schoolYearLabel(start: Date | null | undefined, end: Date | null | undefined): string {
  return [start, end]
    .filter((date): date is Date => !!date)
    .map((date) => String(date.getFullYear()))
    .filter((year, i, years) => years.indexOf(year) === i)
    .join('–');
}

export function gradeLabel(code: string | undefined): string {
  return GRADE_OPTIONS.find((option) => option.code === code)?.display ?? code ?? '';
}

/** "Homeroom", or "Course: Spanish". */
export function kindLabel(schoolClass: SchoolClass): string {
  if (schoolClass.kind === 'course') return schoolClass.subject ? `Course: ${schoolClass.subject}` : 'Course';
  if (schoolClass.kind === 'homeroom') return 'Homeroom';
  return schoolClass.kind ?? '';
}

/**
 * A student's enrollment in a class, as its form sees it: stored as the
 * group's member for that student (GroupMember: the membership's period is
 * the enrollment).
 */
export interface StudentEnrollment {
  enrolledFrom?: Date | null;
  enrolledTo?: Date | null;
  gradeFrom?: Date | null;
  gradeTo?: Date | null;
  /** The student's own school year; none means the class's. */
  yearStart?: Date | null;
  yearEnd?: Date | null;
  exitReason?: string;
}

/** Why an enrollment ended, as the backend's message codes them (SchoolMessagePrinter.EXIT_REASONS). */
export const EXIT_REASON_OPTIONS: FormOption[] = [
  {code: 'transferred', display: 'Transferred to another school'},
  {code: 'graduated', display: 'Graduated or completed'},
  {code: 'moved', display: 'Moved out of the area'},
  {code: 'withdrawn', display: 'Withdrawn'},
  {code: 'deceased', display: 'Deceased'},
  {code: 'other', display: 'Other'},
];

export function toStudentEnrollment(member: GroupMember | undefined): StudentEnrollment {
  return {
    enrolledFrom: parseApiDate(member?.periodStart) ?? null,
    enrolledTo: parseApiDate(member?.periodEnd) ?? null,
    gradeFrom: parseApiDate(member?.gradePeriodStart) ?? null,
    gradeTo: parseApiDate(member?.gradePeriodEnd) ?? null,
    yearStart: parseApiDate(member?.schoolYearStart) ?? null,
    yearEnd: parseApiDate(member?.schoolYearEnd) ?? null,
    exitReason: member?.exitReason ?? '',
  };
}

/** The member fields to save for `value`: an empty field clears it. */
export function toGroupMember(value: StudentEnrollment): GroupMember {
  return {
    periodStart: value.enrolledFrom ?? undefined,
    periodEnd: value.enrolledTo ?? undefined,
    gradePeriodStart: value.gradeFrom ?? undefined,
    gradePeriodEnd: value.gradeTo ?? undefined,
    schoolYearStart: value.yearStart ?? undefined,
    schoolYearEnd: value.yearEnd ?? undefined,
    exitReason: value.exitReason || undefined,
  };
}

/** "Transferred to another school", or the reason as typed. */
export function exitReasonLabel(code: string | undefined): string {
  return EXIT_REASON_OPTIONS.find((option) => option.code === code)?.display ?? code ?? '';
}
