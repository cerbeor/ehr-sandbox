import {aGroup} from '../../../testing';
import {SCHOOL_CLASS_CODE} from '../../core/models';
import {gradeLabel, kindLabel, SCHOOL_CLASS_SYSTEM, SchoolClass, schoolYearLabel, toSchoolClass, toSchoolClassGroup} from './school-class.model';

describe('school-class.model', () => {
  const full: SchoolClass = {
    name: '5th grade A',
    description: 'Morning class',
    kind: 'homeroom',
    subject: '',
    schoolName: 'Lincoln Elementary',
    schoolId: 'NCES-1234',
    grade: '05',
    section: 'A',
    teacher: 'Ms. Rivera',
    yearStart: new Date(2026, 8, 1),
    yearEnd: new Date(2027, 5, 15),
    identifiers: [{type: 'SC', value: 'CLASS-5A', system: 'urn:school'}],
  };

  it('stores a school class as a group with the reserved code, one characteristic per filled field', () => {
    const group = toSchoolClassGroup(full);

    expect([group.name, group.code, group.type, group.id]).toEqual(['5th grade A', SCHOOL_CLASS_CODE, 'person', undefined]);
    expect(group.identifiers).toEqual(full.identifiers);
    expect(group.immunizationRegistry).toBeUndefined();
    expect(group.ehrGroupCharacteristics?.map((c) => [c.codeSystem, c.codeValue, c.value])).toEqual([
      [SCHOOL_CLASS_SYSTEM, 'class-kind', 'homeroom'],
      [SCHOOL_CLASS_SYSTEM, 'school-name', 'Lincoln Elementary'],
      [SCHOOL_CLASS_SYSTEM, 'school-id', 'NCES-1234'],
      [SCHOOL_CLASS_SYSTEM, 'grade', '05'],
      [SCHOOL_CLASS_SYSTEM, 'section', 'A'],
      [SCHOOL_CLASS_SYSTEM, 'teacher', 'Ms. Rivera'],
      [SCHOOL_CLASS_SYSTEM, 'school-year', '2026–2027'],
    ]);
    const year = group.ehrGroupCharacteristics?.at(-1);
    expect([year?.periodStart, year?.periodEnd]).toEqual([full.yearStart!, full.yearEnd!]);
  });

  it('reads back what it stored, dates sent as strings by the API included', () => {
    const group = toSchoolClassGroup(full);
    const fromApi = {
      ...group,
      ehrGroupCharacteristics: group.ehrGroupCharacteristics?.map((c) => ({
        ...c,
        periodStart: (c.periodStart ? '2026-09-01' : undefined) as never,
        periodEnd: (c.periodEnd ? '2027-06-15' : undefined) as never,
      })),
    };

    expect(toSchoolClass(fromApi)).toEqual(full);
  });

  it("keeps the group's id, type and other characteristics on an edit", () => {
    const existing = aGroup({
      id: 4,
      type: 'animal',
      ehrGroupCharacteristics: [
        {codeSystem: 'urn:other', codeValue: 'risk', value: 'high'},
        {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'teacher', value: 'Old teacher'},
      ],
    });

    const group = toSchoolClassGroup({name: 'Spanish 1', kind: 'course', subject: 'Spanish'}, existing);

    expect([group.id, group.type]).toEqual([4, 'animal']);
    expect(group.ehrGroupCharacteristics?.map((c) => [c.codeSystem, c.codeValue, c.value])).toEqual([
      ['urn:other', 'risk', 'high'],
      [SCHOOL_CLASS_SYSTEM, 'class-kind', 'course'],
      [SCHOOL_CLASS_SYSTEM, 'subject', 'Spanish'],
    ]);
  });

  it('starts a new class as a homeroom, and leaves an existing one as it is', () => {
    expect(toSchoolClass(undefined).kind).toBe('homeroom');
    expect(toSchoolClass(aGroup({name: 'Plain'})).kind).toBe('');
  });

  it('labels the kind, the grade and the school year', () => {
    expect(kindLabel({kind: 'homeroom'})).toBe('Homeroom');
    expect(kindLabel({kind: 'course', subject: 'Spanish'})).toBe('Course: Spanish');
    expect(kindLabel({kind: 'course'})).toBe('Course');
    expect(kindLabel({kind: 'club'})).toBe('club');
    expect(gradeLabel('KG')).toBe('Kindergarten');
    expect(gradeLabel('12')).toBe('Grade 12');
    expect(gradeLabel('13')).toBe('13');
    expect(gradeLabel(undefined)).toBe('');
    expect(schoolYearLabel(new Date(2026, 8, 1), new Date(2027, 5, 1))).toBe('2026–2027');
    expect(schoolYearLabel(new Date(2026, 0, 1), new Date(2026, 5, 1))).toBe('2026');
    expect(schoolYearLabel(null, new Date(2027, 5, 1))).toBe('2027');
    expect(schoolYearLabel(null, undefined)).toBe('');
  });
});
