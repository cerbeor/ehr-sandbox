import {ChangeDetectionStrategy, Component, computed, inject, input, output, signal} from '@angular/core';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {DialogModule} from 'primeng/dialog';
import {EhrGroup} from '../../core/models';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {GroupMembersComponent, MemberRow, memberRows} from '../group/group-view';
import {schoolClassMessageKind} from './school-class-report.component';
import {StudentEnrollmentFormComponent} from './student-enrollment-form/student-enrollment-form.component';

/**
 * A school class's students card, on the school classes dashboard and the
 * one-class page: the students table, whose rows open on Open patient,
 * Message (the student's school class message, in a dialog), Edit
 * enrollment (the enrollment form, in a dialog) and Remove. Adding and
 * removing are the page's (GroupPage), hence the outputs.
 */
@Component({
  selector: 'app-school-class-students',
  standalone: true,
  imports: [DialogModule, GroupMembersComponent, MessageComposerComponent, StudentEnrollmentFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-group-members
      [members]="members()"
      kind="schoolClass"
      (add)="add.emit()"
      (remove)="remove.emit($event)"
      (edit)="enrolling.set($event)"
      (message)="messaging.set($event)"
      (open)="openPatient($event)"
    />

    <!-- focusOnShow off: the first field is a date one, whose calendar would open over the form; the focus trap still holds Tab. -->
    <p-dialog
      [header]="'Enrollment of ' + (enrolling()?.name ?? 'the student')"
      [visible]="!!enrolling()"
      (visibleChange)="$event || enrolling.set(null)"
      [modal]="true"
      [draggable]="false"
      [focusOnShow]="false"
      styleClass="form-dialog"
    >
      @if (enrolling(); as student) {
        <app-student-enrollment-form
          [groupId]="schoolClass().id ?? -1"
          [patientId]="student.id"
          [member]="student.member"
          (saved)="onEnrollmentSaved($event)"
          (cancelled)="enrolling.set(null)"
        />
      }
    </p-dialog>

    <p-dialog
      [header]="'School class message – ' + (messaging()?.name ?? 'the student')"
      [visible]="!!messaging()"
      (visibleChange)="$event || messaging.set(null)"
      [modal]="true"
      [draggable]="false"
      [dismissableMask]="false"
      styleClass="messaging-dialog"
    >
      @if (messaging()) {
        <app-message-composer [context]="messagingContext()" [kind]="messageKind()" [registryId]="currentRegistryId()" />
      }
    </p-dialog>
  `,
})
export class SchoolClassStudentsComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly groupService = inject(GroupService);
  private readonly messageService = inject(MessageService);

  readonly tenantId = input.required<number>();
  readonly facilityId = input.required<number>();
  readonly schoolClass = input.required<EhrGroup>();
  /** Add student, in the table's toolbar: the page opens its picker. */
  readonly add = output<void>();
  readonly remove = output<MemberRow>();

  readonly members = computed(() => memberRows(this.schoolClass()));

  /** The student whose enrollment is being edited. */
  readonly enrolling = signal<MemberRow | null>(null);
  /** The student whose school class message the dialog prints and sends. */
  readonly messaging = signal<MemberRow | null>(null);
  readonly messagingContext = computed<MessagingContext>(() => ({
    tenantId: this.tenantId(),
    facilityId: this.facilityId(),
    patientId: this.messaging()?.id ?? -1,
  }));
  readonly messageKind = computed(() => schoolClassMessageKind(this.groupService, this.schoolClass().id ?? -1));
  /** The app's current IIS, picked by default in the dialog, as in the report panel. */
  readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  /** The Open patient tool: the student's patient dashboard. */
  openPatient(student: MemberRow): void {
    void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', student.id]);
  }

  onEnrollmentSaved(group: EhrGroup): void {
    this.store.dispatch(GroupActions.loadGroupSuccess({group}));
    this.enrolling.set(null);
    this.messageService.add({severity: 'success', summary: 'Enrollment saved', life: 2500});
  }
}
