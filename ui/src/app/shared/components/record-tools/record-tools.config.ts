import {RecordTool} from '@cerbeor/sandbox-ui/ui';

/*
 * EHR's patient and vaccination row tools, rendered by the library's
 * <sui-record-tools> (RecordToolsComponent from @cerbeor/sandbox-ui/ui).
 */

/**
 * Action identifiers shared by the patient and vaccination row tools. Each
 * maps to a dialog of the old UI; the host page decides what a request does.
 */
export type RecordToolAction =
  | 'edit'
  | 'hl7'
  | 'fhir'
  | 'ips'
  | 'localCopy'
  | 'remoteHistory'
  | 'json'
  | 'clearAcks'
  | 'open';

export const PATIENT_TOOLS: RecordTool<RecordToolAction>[] = [
  {
    action: 'open',
    label: 'Open',
    icon: 'pi pi-external-link',
    tooltip: 'Open patient dashboard',
    compact: true,
  },
  {action: 'edit', label: 'Edit', icon: 'pi pi-pencil', tooltip: 'Edit patient', compact: true},
  {action: 'hl7', label: 'HL7v2', icon: 'pi pi-send', tooltip: 'Send an HL7v2 QBP, or a VXU with all immunizations'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'Send FHIR resources'},
  {action: 'ips', label: 'IPS', icon: 'pi pi-file-export', tooltip: 'Send FHIR IPS bundle'},
  {
    action: 'localCopy',
    label: 'Local facility',
    icon: 'pi pi-copy',
    tooltip: 'Copy the patient to another of your facilities',
  },
  {
    action: 'remoteHistory',
    label: 'Remote history',
    icon: 'pi pi-cloud-download',
    tooltip: 'Fetch a remote immunization history and merge it',
  },
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record'},
];

/** The patient page's own tool: clears what the IIS answered about the patient (DELETE …/acks). */
export const CLEAR_ACKS_TOOL: RecordTool<RecordToolAction> = {
  action: 'clearAcks',
  label: 'Clear acknowledgements',
  icon: 'pi pi-eraser',
  tooltip: "Delete the patient's stored acknowledgements and data quality issues",
};

export const VACCINATION_TOOLS: RecordTool<RecordToolAction>[] = [
  {action: 'edit', label: 'Edit', icon: 'pi pi-pencil', tooltip: 'Edit immunization', compact: true},
  {action: 'hl7', label: 'HL7v2', icon: 'pi pi-send', tooltip: 'Send HL7v2 VXU message'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'Send FHIR resources'},
  {
    action: 'localCopy',
    label: 'Local facility',
    icon: 'pi pi-copy',
    tooltip: 'Copy the immunization, with its patient, to another of your facilities',
  },
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record'},
];

/** What each action is called in the "… is not available yet" toast. */
export const RECORD_TOOL_NAMES: Record<RecordToolAction, string> = {
  open: 'Patient dashboard',
  edit: 'Editing',
  hl7: 'HL7v2 messaging',
  fhir: 'FHIR messaging',
  ips: 'IPS bundle',
  localCopy: 'Local facility copy',
  remoteHistory: 'Remote history fetch',
  json: 'Raw record inspection',
  clearAcks: 'Clearing acknowledgements',
};

/** Row tools of the groups table, for the picked group. */
export type GroupToolAction = 'open' | 'edit' | 'addPatient' | 'fhir' | 'refresh' | 'json';

export const GROUP_TOOLS: RecordTool<GroupToolAction>[] = [
  {action: 'open', label: 'Open', icon: 'pi pi-external-link', tooltip: 'Open the group page', compact: true},
  {action: 'edit', label: 'Edit', icon: 'pi pi-pencil', tooltip: 'Edit group', compact: true},
  {action: 'addPatient', label: 'Add patient', icon: 'pi pi-user-plus', tooltip: 'Add a patient of this facility to the group'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'View the group as a FHIR resource'},
  {action: 'refresh', label: 'IIS refresh', icon: 'pi pi-refresh', tooltip: "Read the group back from its IIS"},
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record'},
];

/** A school class's tools: a group's, without its IIS ones (a class is reported by HL7v2). */
export const SCHOOL_CLASS_TOOLS: RecordTool<GroupToolAction>[] = [
  {action: 'open', label: 'Open', icon: 'pi pi-external-link', tooltip: "Open the class's dashboard", compact: true},
  {action: 'edit', label: 'Edit', icon: 'pi pi-pencil', tooltip: 'Edit the class', compact: true},
  {action: 'addPatient', label: 'Add student', icon: 'pi pi-user-plus', tooltip: 'Add a patient of this facility to the class'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'View the class as a FHIR Group'},
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record'},
];

/** Row tools of a school class's students table, for the opened student. */
export type StudentToolAction = 'open' | 'message' | 'enrollment' | 'remove';

export const STUDENT_TOOLS: RecordTool<StudentToolAction>[] = [
  {action: 'open', label: 'Open patient', icon: 'pi pi-external-link', tooltip: "Open the student's patient dashboard", compact: true},
  {action: 'message', label: 'Message', icon: 'pi pi-send', tooltip: "Print and send the student's school class message"},
  {action: 'enrollment', label: 'Edit enrollment', icon: 'pi pi-pencil', tooltip: "Edit the student's enrollment in the class"},
  {action: 'remove', label: 'Remove', icon: 'pi pi-times', tooltip: 'Remove the student from the class'},
];

/** Row tools of a plain group's member, for the opened row. */
export type MemberToolAction = 'open' | 'remove';

export const MEMBER_TOOLS: RecordTool<MemberToolAction>[] = [
  {action: 'open', label: 'Open patient', icon: 'pi pi-external-link', tooltip: "Open the member's patient dashboard", compact: true},
  {action: 'remove', label: 'Remove', icon: 'pi pi-times', tooltip: 'Remove the patient from the group'},
];

/** Row tools of the School students page, for the opened student. */
export type SchoolStudentToolAction = 'open' | 'addToClass' | 'message';

export const SCHOOL_STUDENT_TOOLS: RecordTool<SchoolStudentToolAction>[] = [
  {action: 'open', label: 'Open patient', icon: 'pi pi-external-link', tooltip: "Open the student's patient dashboard", compact: true},
  {action: 'addToClass', label: 'Add to class', icon: 'pi pi-plus', tooltip: 'Add the student to another school class'},
  {action: 'message', label: 'Message', icon: 'pi pi-send', tooltip: "Print and send the student's school class message"},
];
