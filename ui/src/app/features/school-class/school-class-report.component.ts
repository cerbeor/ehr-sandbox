import {ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {SelectModule} from 'primeng/select';
import {EhrGroup} from '../../core/models';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {GroupService} from '../../core/services/group.service';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {MessageKindConfig} from '../../shared/messaging/message-kind.config';
import {memberRows} from '../group/group-view';

/**
 * The school class message as a message kind: the student is the context's
 * patient; the backend prints it (`GET …/patients/:p/school-class-message?groupId=`)
 * and sends it (`POST …?groupId=&registryId=`), storing the acknowledgment
 * on the student. Used by the report panel and the students table's Message tool.
 */
export function schoolClassMessageKind(groupService: GroupService, groupId: number): MessageKindConfig {
  return {
    label: 'School class message',
    placeholder: 'The message is printed when a student is picked.',
    hint: "A VXU (Z22) reporting no vaccination, with the student's grade in an OBX, after the roster prototype: some of its fields are still open. The acknowledgment is stored with the student's feedback.",
    generate: (ctx) => groupService.getSchoolClassMessage(ctx.tenantId, ctx.facilityId, ctx.patientId, groupId),
    send: (ctx, _vaccinationId, message, registryId) =>
      groupService.postSchoolClassMessage(ctx.tenantId, ctx.facilityId, ctx.patientId, groupId, message, registryId),
  };
}

/**
 * A school class's report to the IIS: one HL7v2 message per student. Pick a
 * student; the shared message composer shows the message the backend prints
 * for them (`GET …/patients/:p/school-class-message?groupId=`,
 * SchoolMessagePrinter), it can be edited, and Send posts it over SOAP to the
 * picked IIS (`POST …?groupId=&registryId=`), showing the acknowledgment,
 * which the backend stores on the student as a VXU's. Printed again whenever
 * the class changes (an edit, a student added or removed), another student
 * is picked, or on Reset. The message follows a roster prototype: a Z22 VXU
 * reporting no vaccination, with the student's grade in an OBX.
 */
@Component({
  selector: 'app-school-class-report',
  standalone: true,
  imports: [FormsModule, SelectModule, MessageComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="report">
      @if (students().length) {
        <label class="student">
          <span>Student</span>
          <p-select
            [options]="students()"
            optionLabel="label"
            optionValue="id"
            [ngModel]="studentId()"
            (ngModelChange)="studentId.set($event)"
            [filter]="students().length > 8"
            filterBy="label"
            appendTo="body"
            ariaLabel="Student"
          />
          <small>One message per student: {{ students().length }} in this class.</small>
        </label>
        <app-message-composer
          [context]="context()"
          [kind]="kind()"
          [registryId]="currentRegistryId()"
        />
      } @else {
        <p class="placeholder">No students in this class: add one to report them to the IIS.</p>
      }
    </div>
  `,
  styles: `
    .report { padding: 1rem; }
    .student { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .student > span { font-weight: 600; }
    .student small, .placeholder { color: var(--p-text-muted-color); }
    .placeholder { margin: 0; }
  `,
})
export class SchoolClassReportComponent {
  private readonly groupService = inject(GroupService);

  readonly tenantId = input.required<number>();
  readonly facilityId = input.required<number>();
  /** The class; each new version of it (from the store) prints the message again. */
  readonly schoolClass = input.required<EhrGroup>();

  /** The app's current IIS, picked by default. */
  readonly currentRegistryId = inject(Store).selectSignal(selectCurrentRegistryId);

  readonly students = computed(() =>
    memberRows(this.schoolClass()).map((row) => ({id: row.id, label: row.mrn ? `${row.name} (${row.mrn})` : row.name})),
  );
  /** The picked student: kept while they stay in the class, else the first. */
  readonly studentId = linkedSignal<{id: number}[], number | undefined>({
    source: this.students,
    computation: (students, previous) =>
      students.some((s) => s.id === previous?.value) ? previous?.value : students[0]?.id,
  });

  /** The composer's context: the picked student, on whom the backend stores the acknowledgment. */
  readonly context = computed<MessagingContext>(() => ({
    tenantId: this.tenantId(),
    facilityId: this.facilityId(),
    patientId: this.studentId() ?? -1,
  }));

  /** A new kind for each version of the class and each student, so the composer prints the message again. */
  readonly kind = computed<MessageKindConfig>(() => {
    this.studentId();
    return schoolClassMessageKind(this.groupService, this.schoolClass().id ?? -1);
  });
}
