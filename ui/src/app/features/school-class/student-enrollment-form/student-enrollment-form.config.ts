import {FormCard, FormType} from '../../../shared/forms/form-config';
import {EXIT_REASON_OPTIONS, StudentEnrollment} from '../school-class.model';

/** A student's enrollment in a class: stored as the class's member for them (school-class.model.ts). */
export const STUDENT_ENROLLMENT_FORM_CONFIG: FormCard<StudentEnrollment>[] = [
  {
    title: 'Enrollment',
    fields: [
      {type: FormType.date, title: 'Enrolled from', attributeName: 'enrolledFrom'},
      {type: FormType.date, title: 'Enrolled to', attributeName: 'enrolledTo'},
    ],
  },
  {
    title: 'Grade period',
    fields: [
      {type: FormType.date, title: 'In the grade from', attributeName: 'gradeFrom'},
      {type: FormType.date, title: 'In the grade to', attributeName: 'gradeTo'},
    ],
  },
  {
    title: "Student's school year",
    fields: [
      {type: FormType.date, title: 'Starts', attributeName: 'yearStart', hint: () => "Empty: the class's school year"},
      {type: FormType.date, title: 'Ends', attributeName: 'yearEnd'},
    ],
  },
  {
    title: 'Exit',
    // Wide, for the CEDS exit types' long names.
    wide: true,
    fields: [
      {
        type: FormType.select,
        title: 'Exit or withdrawal reason',
        attributeName: 'exitReason',
        options: EXIT_REASON_OPTIONS,
        hint: () => 'A CEDS exit or withdrawal type. It ends the enrollment: the student is reported inactive',
      },
    ],
  },
];
