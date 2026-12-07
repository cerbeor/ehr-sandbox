import {EhrGroup} from './rest.model';

/**
 * School classes are EHR groups whose `code` holds this reserved value: same
 * table and endpoints as the other groups, told apart by the code alone (no
 * schema change). The Groups pages leave them out; the School classes page
 * lists only them. Their school data is stored as group characteristics
 * (features/school-class/school-class.model.ts).
 */
export const SCHOOL_CLASS_CODE = 'SCHOOL_CLASS';

export function isSchoolClass(group: EhrGroup | undefined): boolean {
  return group?.code === SCHOOL_CLASS_CODE;
}
