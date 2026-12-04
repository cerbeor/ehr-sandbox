import {ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked} from '@angular/core';
import {Store} from '@ngrx/store';
import {DataTableToolbarHost} from '@cerbeor/sandbox-ui/ui';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {Observable} from 'rxjs';
import {Feedback} from '../../../core/models';
import {FeedbackService} from '../../../core/services';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {FeedbackTableComponent} from '../feedback-table/feedback-table.component';

/** Whose issues to show: a patient's, or one immunization's. */
export interface IssuesTarget {
  /** Names the record in the dialog's header. */
  label: string;
  patientId?: number;
  vaccinationId?: number;
}

/**
 * The issues the IIS reported on one patient or immunization, in a dialog.
 * It reads them itself (the feedback store slice belongs to the page), in the
 * facility of the url. Appended to the body: a dashboard card's container
 * query would otherwise hold the dialog inside the card.
 */
@Component({
  selector: 'app-issues-dialog',
  standalone: true,
  imports: [DialogModule, MessageModule, FeedbackTableComponent],
  // Its issues table keeps its own search box, not the card header's.
  providers: [{provide: DataTableToolbarHost, useValue: null}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [header]="'Issues — ' + (target()?.label ?? '')"
      [visible]="!!target()"
      (visibleChange)="$event || closed.emit()"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="true"
      appendTo="body"
      styleClass="messaging-dialog"
    >
      @if (target()) {
        @if (error(); as message) {
          <p-message severity="error" [text]="message" />
        } @else {
          <app-feedback-table [feedbacks]="feedbacks()" [loading]="loading()" [details]="true" />
        }
      }
    </p-dialog>
  `,
})
export class IssuesDialogComponent {
  private readonly store = inject(Store);
  private readonly feedbackService = inject(FeedbackService);
  private readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly target = input<IssuesTarget | null>(null);
  readonly closed = output<void>();

  readonly feedbacks = signal<Feedback[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | undefined>(undefined);

  constructor() {
    effect((onCleanup) => {
      const target = this.target();
      if (!target) return;
      const request = untracked(() => this.request(target));
      this.feedbacks.set([]);
      this.error.set(undefined);
      this.loading.set(true);
      const subscription = request.subscribe({
        next: (feedbacks) => {
          this.feedbacks.set(feedbacks ?? []);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(`The issues could not be loaded: ${err?.message ?? err}`);
          this.loading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  private request(target: IssuesTarget): Observable<Feedback[]> {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    return target.vaccinationId
      ? this.feedbackService.readVaccinationFeedback(tenantId, facilityId, target.vaccinationId)
      : this.feedbackService.readPatientFeedback(tenantId, facilityId, target.patientId ?? -1);
  }
}
