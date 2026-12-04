import {Feedback} from '../../../core/models';

/** A registry's severity, whatever its spelling: ERR-4 letters (E, W, N, I) from HL7v2, words from FHIR. */
export type SeverityKind = 'error' | 'warning' | 'notice' | 'info' | 'other';

export function severityKind(severity: string | undefined): SeverityKind {
  switch ((severity ?? '').trim().toUpperCase()) {
    case 'E':
    case 'ERROR':
    case 'FATAL':
      return 'error';
    case 'W':
    case 'WARN':
    case 'WARNING':
      return 'warning';
    case 'N':
    case 'NOTICE':
      return 'notice';
    case 'I':
    case 'INFO':
    case 'INFORMATION':
    case 'INFORMATIONAL':
      return 'info';
    default:
      return 'other';
  }
}

const LABELS: Record<SeverityKind, string> = {
  error: 'Error',
  warning: 'Warning',
  notice: 'Notice',
  info: 'Info',
  other: '',
};

/** The severity as a word ("E" → "Error"); an unknown one as the registry sent it. */
export function severityLabel(severity: string | undefined): string {
  return LABELS[severityKind(severity)] || (severity ?? '');
}

/** A PrimeNG tag colour per severity. */
export function severityTone(severity: string | undefined): 'danger' | 'warn' | 'info' | 'secondary' {
  switch (severityKind(severity)) {
    case 'error':
      return 'danger';
    case 'warning':
      return 'warn';
    case 'notice':
    case 'info':
      return 'info';
    default:
      return 'secondary';
  }
}

/** How many of the feedback are of each severity. */
export function severityCounts(feedbacks: Feedback[]): Record<SeverityKind, number> {
  const counts: Record<SeverityKind, number> = {error: 0, warning: 0, notice: 0, info: 0, other: 0};
  for (const feedback of feedbacks) counts[severityKind(feedback.severity)]++;
  return counts;
}
