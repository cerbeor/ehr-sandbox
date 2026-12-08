import {GRADE_OPTIONS, SchoolClass} from './school-class.model';

/**
 * A random school class for the form's Fill random: mostly homerooms, some
 * optional courses (languages first), in a school of the grade's level,
 * over the current school year. Made here rather than by the backend, whose
 * random group knows nothing of schools.
 */

const SCHOOL_NAMES = ['Lincoln', 'Roosevelt', 'Jefferson', 'Washington', 'Riverside', 'Oak Grove', 'Maple Hill', 'Lakeview', 'Cedar Creek', 'Hillcrest'];
const COURSE_SUBJECTS = ['Spanish', 'French', 'German', 'Mandarin', 'Latin', 'Japanese', 'Arabic', 'Music', 'Art', 'Robotics'];
const TEACHER_NAMES = ['Rivera', 'Chen', 'Johnson', 'Okafor', 'Novak', 'Haddad', 'Kim', 'Garcia', 'Smith', 'Patel', 'Dubois', 'Tanaka'];
const TITLES = ['Ms.', 'Mr.', 'Mx.', 'Dr.'];
const SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F'];

type Random = () => number;

function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.floor(random() * items.length)];
}

/** Elementary up to grade 5, middle school up to 8, then high school. */
function schoolLevel(grade: string): string {
  const number = Number(grade);
  if (!Number.isFinite(number) || number <= 5) return 'Elementary School';
  return number <= 8 ? 'Middle School' : 'High School';
}

/** The school year `today` falls in: September 1 to June 15, starting in August's year from August on. */
export function currentSchoolYear(today: Date): {yearStart: Date; yearEnd: Date} {
  const startYear = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
  return {yearStart: new Date(startYear, 8, 1), yearEnd: new Date(startYear + 1, 5, 15)};
}

export function randomSchoolClass(today = new Date(), random: Random = Math.random): SchoolClass {
  const grade = pick(GRADE_OPTIONS, random).code as string;
  const gradeName = GRADE_OPTIONS.find((option) => option.code === grade)?.display ?? grade;
  const course = random() < 0.3;
  const subject = course ? pick(COURSE_SUBJECTS, random) : '';
  const section = pick(SECTIONS, random);
  const schoolName = `${pick(SCHOOL_NAMES, random)} ${schoolLevel(grade)}`;
  return {
    name: course ? `${subject} – ${gradeName} ${section}` : `${gradeName} ${section}`,
    description: course ? `Optional ${subject} course` : '',
    kind: course ? 'course' : 'homeroom',
    subject,
    schoolName,
    // Twelve digits, as an NCES school id.
    schoolId: String(Math.floor(random() * 1e12)).padStart(12, '0'),
    grade,
    section,
    teacher: `${pick(TITLES, random)} ${pick(TEACHER_NAMES, random)}`,
    ...currentSchoolYear(today),
    identifiers: [],
  };
}
