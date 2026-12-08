import {FormCard, FormType} from '../../../shared/forms/form-config';
import {IDENTIFIER_ITEM_FIELDS} from '../../../shared/forms/common-fields';
import {GRADE_OPTIONS, KIND_OPTIONS, SchoolClass} from '../school-class.model';

/** The school class form: its fields are stored as group characteristics (school-class.model.ts). */
export const SCHOOL_CLASS_FORM_CONFIG: FormCard<SchoolClass>[] = [
  {
    title: 'Class',
    // Wide, so its fields are long enough for a class name, a school name or a teacher.
    wide: true,
    fields: [
      {type: FormType.text, title: 'Name', attributeName: 'name', required: true, span: 2},
      {type: FormType.select, title: 'Kind', attributeName: 'kind', options: KIND_OPTIONS},
      {
        type: FormType.text,
        title: 'Subject',
        attributeName: 'subject',
        hint: () => 'For an optional course, e.g. Spanish',
      },
      {type: FormType.select, title: 'Grade', attributeName: 'grade', options: GRADE_OPTIONS},
      {type: FormType.text, title: 'Section', attributeName: 'section'},
      {type: FormType.text, title: 'Teacher', attributeName: 'teacher'},
      {type: FormType.textarea, title: 'Description', attributeName: 'description', span: 3},
    ],
  },
  {
    title: 'School',
    fields: [
      {type: FormType.text, title: 'School name', attributeName: 'schoolName'},
      {type: FormType.text, title: 'School identifier', attributeName: 'schoolId'},
    ],
  },
  {
    title: 'School year',
    fields: [
      {type: FormType.date, title: 'Starts', attributeName: 'yearStart'},
      {type: FormType.date, title: 'Ends', attributeName: 'yearEnd'},
    ],
  },
  {
    title: 'Class identifiers',
    fields: [
      {
        type: FormType.list,
        title: 'Identifier',
        attributeName: 'identifiers',
        itemFields: IDENTIFIER_ITEM_FIELDS,
        itemDefault: {value: '', system: '', type: ''},
        itemLabel: (item) => (item['type'] as string) ?? '',
      },
    ],
  },
];
