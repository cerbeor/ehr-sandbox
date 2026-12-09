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

/**
 * Why an enrollment ended: CEDS V14 "Exit or Withdrawal Type" (concept scheme
 * ExitOrWithdrawalType, https://w3id.org/CEDStandards/terms/C000110), code and
 * name as CEDS publishes them. The backend's message codes them the same way
 * (SchoolMessagePrinter.EXIT_REASONS).
 */
export const EXIT_REASON_OPTIONS: FormOption[] = [
  {code: '01907', display: "Student is in a different public school in the same local education agency"},
  {code: '01908', display: "Transferred to a public school in a different local education agency in the same state"},
  {code: '01909', display: "Transferred to a public school in a different state"},
  {code: '01910', display: "Transferred to a private, non-religiously-affiliated school within the geographic boundaries as the same local education agency"},
  {code: '01911', display: "Transferred to a private, non-religiously-affiliated school within the geographic boundaries of a different LEA in the same state"},
  {code: '01912', display: "Transferred to a private, non-religiously-affiliated school in a different state"},
  {code: '01913', display: "Transferred to a private, religiously-affiliated school within the geographic boundaries of the same local education agency"},
  {code: '01914', display: "Transferred to a private, religiously-affiliated school within the geographic boundaries of a different LEA in the same state"},
  {code: '01915', display: "Transferred to a private, religiously-affiliated school in a different state"},
  {code: '01916', display: "Transferred to a school outside of the country"},
  {code: '01917', display: "Transferred to an institution"},
  {code: '01918', display: "Transferred to home schooling"},
  {code: '01919', display: "Transferred to a charter school in a different LEA in the state"},
  {code: '01921', display: "Graduated with regular, advanced, International Baccalaureate, or other type of diploma"},
  {code: '01922', display: "Completed school with other credentials"},
  {code: '01924', display: "Withdrawn due to illness"},
  {code: '01925', display: "Expelled or involuntarily withdrawn"},
  {code: '01926', display: "Reached maximum age for services"},
  {code: '01927', display: "Discontinued schooling"},
  {code: '01928', display: "Completed grade 12, but did not meet all graduation requirements"},
  {code: '01930', display: "Enrolled in a postsecondary early admission program"},
  {code: '01931', display: "Not enrolled, unknown status"},
  {code: '03499', display: "Student is in the same LEA, receiving education services, but is not assigned to a particular school"},
  {code: '03502', display: "Not enrolled, eligible to return"},
  {code: '03503', display: "Enrolled in a foreign exchange program"},
  {code: '03505', display: "Exited"},
  {code: '03508', display: "Student is in a charter school managed by the same local education agency"},
  {code: '03509', display: "Completed with a state-recognized equivalency certificate"},
  {code: '09999', display: "Other"},
  {code: '73060', display: "Officially withdrew and enrolled in ABE, adult secondary education, or adult ESL program"},
  {code: '73061', display: "Officially withdrew and enrolled in a workforce training program"},
  {code: '73062', display: "Student is expected to return to the same school"},
  {code: '73063', display: "Transferred to a charter school in a different state"},
  {code: '73064', display: "Died"},
  {code: '73065', display: "Permanently incapacitated"},
  {code: '73066', display: "Matriculation to another school in the same local education agency"},
  {code: '73067', display: "Transferred to a school outside of the state"},
  {code: '73068', display: "Transfer to a private school in the state"},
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

/** The CEDS exit type's name (e.g. "Died"), or the reason as typed. */
export function exitReasonLabel(code: string | undefined): string {
  return EXIT_REASON_OPTIONS.find((option) => option.code === code)?.display ?? code ?? '';
}
