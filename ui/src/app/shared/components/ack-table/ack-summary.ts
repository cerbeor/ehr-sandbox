import {AcknowledgementObject, Feedback} from '../../../core/models';
import {issuesBar, SummaryBar, summaryBar} from '../summary-bars/summary-bars.component';

/** The old UI's two charts: messages by status (MSA-1) and their issues by severity. */
export function ackSummary(acks: AcknowledgementObject<Feedback>[]): SummaryBar[] {
  const status = (codes: string[]) => acks.filter((a) => codes.includes(a.msa_2 ?? '')).length;
  const known = ['AA', 'CA', 'AW', 'AE', 'CE', 'AR', 'CR'];
  const sum = (pick: (a: AcknowledgementObject<Feedback>) => unknown[] | undefined) =>
    acks.reduce((total, a) => total + (pick(a)?.length ?? 0), 0);
  return [
    summaryBar('Messages', 'messages', [
      {key: 'accepted', label: 'Accepted', icon: 'pi pi-check-circle', tone: 'good', count: status(['AA', 'CA'])},
      {key: 'warning', label: 'Warnings', icon: 'pi pi-exclamation-triangle', tone: 'warning', count: status(['AW'])},
      {key: 'error', label: 'Errors', icon: 'pi pi-exclamation-circle', tone: 'serious', count: status(['AE', 'CE'])},
      {key: 'rejected', label: 'Rejected', icon: 'pi pi-times-circle', tone: 'critical', count: status(['AR', 'CR'])},
      {key: 'other', label: 'Other', icon: 'pi pi-question-circle', tone: 'neutral', count: acks.filter((a) => !known.includes(a.msa_2 ?? '')).length},
    ]),
    issuesBar({
      errors: sum((a) => a.sortedResult?.errors),
      warnings: sum((a) => a.sortedResult?.warnings),
      notices: sum((a) => a.sortedResult?.notices),
      infos: sum((a) => a.sortedResult?.infos),
    }),
  ];
}
