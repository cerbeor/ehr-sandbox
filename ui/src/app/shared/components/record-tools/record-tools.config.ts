import {RecordTool} from '@cerbeor/sandbox-ui/ui';

/*
 * EHR's patient and vaccination row tools, rendered by the library's
 * <sui-record-tools> (RecordToolsComponent from @cerbeor/sandbox-ui/ui).
 */

/**
 * Action identifiers shared by the patient and vaccination row tools.
 * Each maps to a dialog in the old UI; the dialogs themselves are not built
 * yet, so the host decides what a request does.
 */
export type RecordToolAction =
  | 'edit'
  | 'hl7'
  | 'fhir'
  | 'ips'
  | 'localCopy'
  | 'remoteHistory'
  | 'json'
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
  {action: 'hl7', label: 'HL7v2', icon: 'pi pi-send', tooltip: 'Send HL7v2 QBP message'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'Send FHIR resource', pending: true},
  {action: 'ips', label: 'IPS', icon: 'pi pi-file-export', tooltip: 'Send FHIR IPS bundle', pending: true},
  {
    action: 'localCopy',
    label: 'Local facility',
    icon: 'pi pi-copy',
    tooltip: 'Copy to another local facility',
    pending: true
  },
  {
    action: 'remoteHistory',
    label: 'Remote history',
    icon: 'pi pi-cloud-download',
    tooltip: 'Fetch and merge remote vaccination history',
    pending: true
  },
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record', pending: true},
];

export const VACCINATION_TOOLS: RecordTool<RecordToolAction>[] = [
  {action: 'edit', label: 'Edit', icon: 'pi pi-pencil', tooltip: 'Edit immunization', compact: true},
  {action: 'hl7', label: 'HL7v2', icon: 'pi pi-send', tooltip: 'Send HL7v2 VXU message'},
  {action: 'fhir', label: 'FHIR', icon: 'pi pi-share-alt', tooltip: 'Send FHIR resource', pending: true},
  {
    action: 'localCopy',
    label: 'Local facility',
    icon: 'pi pi-copy',
    tooltip: 'Copy to another local facility',
    pending: true
  },
  {action: 'json', label: 'JSON', icon: 'pi pi-code', tooltip: 'Inspect the raw record', pending: true},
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
};
