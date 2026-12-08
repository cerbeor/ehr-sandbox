import {SCHOOL_CLASS_CODE} from '../../core/models';
import {toSchoolClassGroup} from './school-class.model';
import {currentSchoolYear, randomSchoolClass} from './school-class.random';

/** Returns the given values in turn, then the last one. */
function sequence(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

describe('randomSchoolClass', () => {
  const today = new Date(2026, 11, 7);

  it('makes a homeroom of the grade, in a school of its level, over the current school year', () => {
    // Grade 3 (index 4 of 14), not a course, section A, Lincoln, id, Ms., Rivera.
    const schoolClass = randomSchoolClass(today, sequence(4 / 14, 0.9, 0, 0, 0.5, 0, 0));

    expect(schoolClass).toEqual({
      name: 'Grade 3 A',
      description: '',
      kind: 'homeroom',
      subject: '',
      schoolName: 'Lincoln Elementary School',
      schoolId: '500000000000',
      grade: '03',
      section: 'A',
      teacher: 'Ms. Rivera',
      yearStart: new Date(2026, 8, 1),
      yearEnd: new Date(2027, 5, 15),
      identifiers: [],
    });
  });

  it('makes an optional course, a language first', () => {
    // Grade 10 (index 11), a course, Spanish, section B.
    const schoolClass = randomSchoolClass(today, sequence(11 / 14, 0.1, 0, 1 / 6, 0, 0, 0, 0));

    expect([schoolClass.kind, schoolClass.subject, schoolClass.name, schoolClass.description, schoolClass.schoolName]).toEqual([
      'course',
      'Spanish',
      'Spanish – Grade 10 B',
      'Optional Spanish course',
      'Lincoln High School',
    ]);
  });

  it('names a middle school from grade 6 to 8, and an elementary school before grade 1', () => {
    expect(randomSchoolClass(today, sequence(9 / 14, 0.9, 0)).schoolName).toBe('Lincoln Middle School');
    expect(randomSchoolClass(today, sequence(0, 0.9, 0)).schoolName).toBe('Lincoln Elementary School');
  });

  it('can be saved as a school class', () => {
    expect(toSchoolClassGroup(randomSchoolClass(today)).code).toBe(SCHOOL_CLASS_CODE);
  });
});

describe('currentSchoolYear', () => {
  it('starts in September of the year from August on, else of the year before', () => {
    expect(currentSchoolYear(new Date(2026, 7, 1))).toEqual({yearStart: new Date(2026, 8, 1), yearEnd: new Date(2027, 5, 15)});
    expect(currentSchoolYear(new Date(2027, 2, 1))).toEqual({yearStart: new Date(2026, 8, 1), yearEnd: new Date(2027, 5, 15)});
  });
});
