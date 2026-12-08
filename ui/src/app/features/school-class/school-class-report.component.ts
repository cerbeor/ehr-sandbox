import {ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked} from '@angular/core';
import {CodeEditorComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {ProgressBarModule} from 'primeng/progressbar';
import {TooltipModule} from 'primeng/tooltip';
import {Subscription} from 'rxjs';
import {EhrGroup} from '../../core/models';
import {GroupService} from '../../core/services/group.service';

/**
 * A school class's report to the IIS, as the backend prints it
 * (`…/groups/:g/school-class-report`, SchoolMessagePrinter). Printed again
 * whenever the class changes (an edit, a student added or removed). The
 * message is still a skeleton and cannot be sent yet.
 */
@Component({
  selector: 'app-school-class-report',
  standalone: true,
  imports: [ButtonModule, MessageModule, ProgressBarModule, TooltipModule, CodeEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="report">
      @if (loading()) {
        <p-progressbar mode="indeterminate" [style]="{height: '3px'}" />
      }
      @if (error(); as message) {
        <p-message severity="error" [text]="message" />
      }
      <sui-code-editor [content]="report()" [readonly]="true" language="hl7v2" placeholder="The report is printed when a class is picked." height="200px" />
      <p class="hint">The school class message is a skeleton: its type, profile and class segments are still to be defined.</p>
      <div class="actions">
        <p-button icon="pi pi-refresh" label="Print again" size="small" severity="secondary" [text]="true" (onClick)="print()" />
        <p-button
          icon="pi pi-copy"
          label="Copy"
          size="small"
          severity="secondary"
          [text]="true"
          [disabled]="!report()"
          (onClick)="copy()"
        />
        <span class="spacer"></span>
        <p-button
          icon="pi pi-send"
          label="Report to IIS (HL7v2)"
          size="small"
          [disabled]="true"
          pTooltip="Not available yet: the school class message is to be written"
          tooltipPosition="top"
        />
      </div>
    </div>
  `,
  styles: `
    .report { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; }
    .hint { margin: 0; font-size: 0.82rem; color: var(--app-text-muted); }
    .actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .spacer { flex: 1; }
  `,
})
export class SchoolClassReportComponent {
  private readonly groupService = inject(GroupService);

  readonly tenantId = input.required<number>();
  readonly facilityId = input.required<number>();
  /** The class; each new version of it (from the store) prints the report again. */
  readonly schoolClass = input.required<EhrGroup>();

  readonly report = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private request?: Subscription;

  constructor() {
    effect(() => {
      this.schoolClass();
      this.tenantId();
      this.facilityId();
      untracked(() => this.print());
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  /** Asks the backend for the report, dropping an answer still on its way. */
  print(): void {
    const groupId = this.schoolClass().id;
    if (!groupId) return;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.groupService.getSchoolClassReport(this.tenantId(), this.facilityId(), groupId).subscribe({
      next: (report) => {
        this.report.set(report);
        this.loading.set(false);
      },
      error: (err: {error?: unknown; message?: string}) => {
        this.report.set('');
        this.loading.set(false);
        const reason = typeof err?.error === 'string' && err.error.trim() ? err.error.trim() : err?.message;
        this.error.set(`The report could not be printed: ${reason ?? 'unknown error'}`);
      },
    });
  }

  copy(): void {
    void navigator.clipboard?.writeText(this.report());
  }
}
