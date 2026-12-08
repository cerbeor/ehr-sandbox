import {ChangeDetectionStrategy, Component, computed, inject, input} from '@angular/core';
import {Store} from '@ngrx/store';
import {EhrGroup} from '../../core/models';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {GroupService} from '../../core/services/group.service';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {MessageKindConfig} from '../../shared/messaging/message-kind.config';

/**
 * A school class's report to the IIS, in the shared message composer: the
 * backend prints it (`GET …/groups/:g/school-class-report`,
 * SchoolMessagePrinter), it can be edited, and Send posts it over SOAP to the
 * picked IIS (`POST …?registryId=`), showing the acknowledgment. Printed
 * again whenever the class changes (an edit, a student added or removed),
 * or on Reset. The message itself is still a skeleton.
 */
@Component({
  selector: 'app-school-class-report',
  standalone: true,
  imports: [MessageComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="report">
      <app-message-composer [context]="context()" [kind]="kind()" [registryId]="currentRegistryId()" />
    </div>
  `,
  styles: `
    .report { padding: 1rem; }
  `,
})
export class SchoolClassReportComponent {
  private readonly groupService = inject(GroupService);

  readonly tenantId = input.required<number>();
  readonly facilityId = input.required<number>();
  /** The class; each new version of it (from the store) prints the report again. */
  readonly schoolClass = input.required<EhrGroup>();

  /** The app's current IIS, picked by default. */
  readonly currentRegistryId = inject(Store).selectSignal(selectCurrentRegistryId);

  /** The composer's context: a report has no patient. */
  readonly context = computed<MessagingContext>(() => ({tenantId: this.tenantId(), facilityId: this.facilityId(), patientId: -1}));

  /** A new kind for each version of the class, so the composer prints the report again. */
  readonly kind = computed<MessageKindConfig>(() => {
    const groupId = this.schoolClass().id ?? -1;
    return {
      label: 'School class report',
      placeholder: 'The report is printed when a class is picked.',
      hint: 'The school class message is a skeleton: its type, profile and class segments are still to be defined. The acknowledgment is shown, not stored.',
      generate: (ctx) => this.groupService.getSchoolClassReport(ctx.tenantId, ctx.facilityId, groupId),
      send: (ctx, _vaccinationId, report, registryId) =>
        this.groupService.postSchoolClassReport(ctx.tenantId, ctx.facilityId, groupId, report, registryId),
    };
  });
}
