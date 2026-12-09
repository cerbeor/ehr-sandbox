import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {CheckboxModule} from 'primeng/checkbox';
import {DialogModule} from 'primeng/dialog';
import {SelectModule} from 'primeng/select';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {EhrGroup, EhrPatient, GroupMember} from '../../core/models';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {selectGroupsLoading, selectSchoolClasses} from '../../core/store/group/group.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../core/store/patient/patient.selectors';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {
  SCHOOL_STUDENT_TOOLS,
  SchoolStudentToolAction,
} from '../../shared/components/record-tools/record-tools.config';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../shared/util/date';
import {recordSearchText} from '../../shared/util/search-text';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';
import {schoolClassMessageKind} from '../school-class/school-class-report.component';
import {SchoolClassFormComponent} from '../school-class/school-class-form/school-class-form.component';
import {exitReasonLabel, gradeLabel, schoolYearLabel, toSchoolClass} from '../school-class/school-class.model';
import {StudentEnrollmentFormComponent} from '../school-class/student-enrollment-form/student-enrollment-form.component';

/** One of a student's classes, as their row shows it. */
export interface StudentClass {
  group: EhrGroup;
  id: number;
  name: string;
  /** e.g. "Grade 3 · 2026–2027". */
  detail: string;
  /** The exit reason, "Inactive", or empty while enrolled. */
  status: string;
  /** The student's membership in the class, when the class lists it. */
  member?: GroupMember;
  /** The membership's period. */
  enrolled?: Date;
  enrolledTo?: Date;
}

export interface StudentRow extends DataRow {
  searchText: string;
  patient: EhrPatient;
  id: number;
  name: string;
  mrn: string;
  birthDate?: Date;
  classes: StudentClass[];
  /** The class names, for sorting the Classes column. */
  classNames: string;
}

function className(group: EhrGroup): string {
  return group.name || `Class ${group.id}`;
}

/** A class's grade and school year, e.g. "Grade 3 · 2026–2027". */
export function classDetail(group: EhrGroup): string {
  const schoolClass = toSchoolClass(group);
  return [gradeLabel(schoolClass.grade), schoolYearLabel(schoolClass.yearStart, schoolClass.yearEnd)].filter(Boolean).join(' · ');
}

/** The school classes `patient` belongs to, by name. */
export function studentClasses(patient: EhrPatient, classes: EhrGroup[]): StudentClass[] {
  return classes
    .filter((group) => group.patientList?.some((member) => member.id === patient.id))
    .map((group) => {
      const member = group.members?.find((m) => m.patientId === patient.id);
      return {
        group,
        id: group.id ?? -1,
        name: className(group),
        detail: classDetail(group),
        status: member?.exitReason ? exitReasonLabel(member.exitReason) : member?.inactive ? 'Inactive' : '',
        member,
        enrolled: parseApiDate(member?.periodStart),
        enrolledTo: parseApiDate(member?.periodEnd),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The facility's school students (`school-students`): its patients who are
 * in a school class, with their classes (or every patient, to put one in a
 * first class). A row opens on its tools: Open patient; Add to class (a
 * class the student is not in yet, or a new one made there, with the
 * student's enrollment form for the new membership); and Message, the
 * student's school class message (SchoolMessagePrinter) for one of their
 * classes, printed, edited and sent as on the school class page. Under the
 * tools, the student's classes, each with its membership (period, status),
 * an Open (the class's dashboard), an Edit (the enrollment form) and a Remove.
 */
@Component({
  selector: 'app-school-students',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    SelectModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    RecordToolsComponent,
    DashboardPanelComponent,
    MessageComposerComponent,
    SchoolClassFormComponent,
    StudentEnrollmentFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title"><h1>School students</h1></div>
      </header>

      <app-dashboard-panel class="panel" title="Students" icon="pi pi-graduation-cap" [count]="rows().length" [loading]="loading()">
        <sui-data-table
          [rows]="rows()"
          [columns]="columns"
          [loading]="loading()"
          [searchFields]="['searchText']"
          searchPlaceholder="Search students"
          [emptyMessage]="emptyMessage()"
          loadingMessage="Loading students…"
        >
          <ng-container toolbar>
            <label class="all-patients" pTooltip="Also list the patients in no class, to add them to one" tooltipPosition="bottom">
              <p-checkbox [binary]="true" inputId="all-patients" [ngModel]="showAll()" (ngModelChange)="showAll.set($event)" />
              <span>All patients</span>
            </label>
          </ng-container>
          <ng-template #cell let-row let-column="column">
            @switch (column.field) {
              @case ('birthDate') {
                {{ row.birthDate ? (row.birthDate | date: 'mediumDate') : '—' }}
              }
              @case ('classNames') {
                @if (row.classes.length) {
                  <span class="classes">
                    @for (c of row.classes; track c.id) {
                      <p-tag
                        [value]="c.name"
                        [severity]="c.status ? 'warn' : 'secondary'"
                        [rounded]="true"
                        [pTooltip]="classTooltip(c)"
                        tooltipPosition="top"
                      />
                    }
                  </span>
                } @else {
                  <span class="muted">No class</span>
                }
              }
              @default {
                {{ row[column.field] || '—' }}
              }
            }
          </ng-template>
          <ng-template #expansion let-row>
            <sui-record-tools [tools]="tools" (toolSelect)="onTool($event, row)" />
            @if (row.classes.length) {
              <table class="memberships" [attr.aria-label]="row.name + '’s classes'">
                <thead>
                  <tr><th>Class</th><th>Enrolled</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  @for (c of row.classes; track c.id) {
                    <tr>
                      <td>
                        {{ c.name }}
                        @if (c.detail) {
                          <span class="muted">{{ c.detail }}</span>
                        }
                      </td>
                      <td class="period">
                        @if (c.enrolled || c.enrolledTo) {
                          {{ c.enrolled ? (c.enrolled | date: 'mediumDate') : '…' }} – {{ c.enrolledTo ? (c.enrolledTo | date: 'mediumDate') : '…' }}
                        } @else {
                          <span class="muted">—</span>
                        }
                      </td>
                      <td>
                        @if (c.status) {
                          <p-tag [value]="c.status" severity="warn" [rounded]="true" />
                        } @else {
                          <span class="muted">Enrolled</span>
                        }
                      </td>
                      <td class="actions">
                        <p-button
                          icon="pi pi-external-link"
                          size="small"
                          severity="secondary"
                          [text]="true"
                          pTooltip="Open the class's dashboard"
                          tooltipPosition="left"
                          [ariaLabel]="'Open ' + c.name"
                          (onClick)="openClass(c)"
                        />
                        <p-button
                          icon="pi pi-pencil"
                          size="small"
                          severity="secondary"
                          [text]="true"
                          pTooltip="Edit the class membership"
                          tooltipPosition="left"
                          [ariaLabel]="'Edit the membership of ' + row.name + ' in ' + c.name"
                          (onClick)="editing.set({student: row, schoolClass: c})"
                        />
                        <p-button
                          icon="pi pi-times"
                          size="small"
                          severity="danger"
                          [text]="true"
                          pTooltip="Remove from the class"
                          tooltipPosition="left"
                          [ariaLabel]="'Remove ' + row.name + ' from ' + c.name"
                          (onClick)="removeFromClass(row, c)"
                        />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </ng-template>
        </sui-data-table>
      </app-dashboard-panel>

      <!-- focusOnShow off: the form's first field is a date one, whose calendar would open over it. -->
      <p-dialog
        [header]="'Add ' + (adding()?.name ?? 'the student') + ' to a class'"
        [visible]="!!adding()"
        (visibleChange)="$event || adding.set(null)"
        [modal]="true"
        [draggable]="false"
        [focusOnShow]="false"
        styleClass="form-dialog"
      >
        @if (adding(); as student) {
          <div class="add-class">
            <label for="add-class-select">School class</label>
            @if (otherClasses().length) {
              <p-select
                inputId="add-class-select"
                [options]="otherClasses()"
                optionLabel="label"
                optionValue="id"
                [ngModel]="classToAdd()"
                (ngModelChange)="classToAdd.set($event)"
                [filter]="otherClasses().length > 8"
                filterBy="label"
                placeholder="Pick a class"
                appendTo="body"
              />
            } @else {
              <span class="muted">{{ student.name }} is already in every school class of this facility.</span>
            }
            <p-button
              label="New class"
              icon="pi pi-plus"
              [text]="true"
              pTooltip="Create a school class to add the student to"
              (onClick)="newClassFor(student)"
            />
          </div>
          <app-student-enrollment-form
            [groupId]="classToAdd() ?? -1"
            [patientId]="student.id"
            [member]="newMembership()"
            [adding]="true"
            (saved)="onAdded($event, student)"
            (cancelled)="adding.set(null)"
          />
        }
      </p-dialog>

      <!-- focusOnShow off: the form's first field is a date one, whose calendar would open over it. -->
      <p-dialog
        [header]="'Membership of ' + (editing()?.student?.name ?? 'the student') + ' in ' + (editing()?.schoolClass?.name ?? 'the class')"
        [visible]="!!editing()"
        (visibleChange)="$event || editing.set(null)"
        [modal]="true"
        [draggable]="false"
        [focusOnShow]="false"
        styleClass="form-dialog"
      >
        @if (editing(); as e) {
          <app-student-enrollment-form
            [groupId]="e.schoolClass.id"
            [patientId]="e.student.id"
            [member]="e.schoolClass.member"
            (saved)="onMembershipSaved($event)"
            (cancelled)="editing.set(null)"
          />
        }
      </p-dialog>

      <p-dialog
        [header]="'New class for ' + (creatingClassFor()?.name ?? 'the student')"
        [visible]="!!creatingClassFor()"
        (visibleChange)="$event || cancelNewClass()"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (creatingClassFor()) {
          <app-school-class-form (saved)="onClassCreated($event)" (cancelled)="cancelNewClass()" />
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
        @if (messaging(); as student) {
          @if (student.classes.length) {
            @if (student.classes.length > 1) {
              <div class="message-class">
                <label for="message-class-select">Class</label>
                <p-select
                  inputId="message-class-select"
                  [options]="student.classes"
                  optionLabel="name"
                  optionValue="id"
                  [ngModel]="messageClassId()"
                  (ngModelChange)="messageClassId.set($event)"
                  appendTo="body"
                />
                <small class="muted">One message per class the student is in.</small>
              </div>
            }
            <app-message-composer [context]="messagingContext()" [kind]="messageKind()" [registryId]="currentRegistryId()" />
          } @else {
            <p class="placeholder">{{ student.name }} is in no school class: add them to one first.</p>
          }
        }
      </p-dialog>
    </div>
  `,
  styleUrl: './school-students.component.scss',
})
export class SchoolStudentsComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly groupService = inject(GroupService);
  private readonly messageService = inject(MessageService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  private readonly patients = this.store.selectSignal(selectAllPatients);
  readonly schoolClasses = this.store.selectSignal(selectSchoolClasses);
  private readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);
  private readonly groupsLoading = this.store.selectSignal(selectGroupsLoading);
  readonly loading = computed(() => this.patientsLoading() || this.groupsLoading());
  /** The app's current IIS, picked by default in the message dialog. */
  readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  readonly tools = SCHOOL_STUDENT_TOOLS;
  /** Every patient of the facility, rather than its students only. */
  readonly showAll = signal(false);

  readonly columns: DataColumn[] = [
    {field: 'mrn', header: 'MRN', mono: true, width: '9rem'},
    {field: 'name', header: 'Name'},
    {field: 'birthDate', header: 'Birth date', width: '9rem'},
    {field: 'classNames', header: 'Classes'},
  ];

  private readonly allRows = computed<StudentRow[]>(() => {
    const classes = this.schoolClasses();
    return this.patients().map((patient) => {
      const name = patientDisplayName(patient) || '—';
      const its = studentClasses(patient, classes);
      const classNames = its.map((c) => c.name).join(', ');
      return {
        patient,
        id: patient.id ?? -1,
        name,
        mrn: patient.identifiers?.find((identifier) => identifier.type === 'MR')?.value ?? patient.identifiers?.[0]?.value ?? '',
        birthDate: parseApiDate(patient.birthDate),
        classes: its,
        classNames,
        searchText: recordSearchText(patient, name, classNames, ...its.map((c) => c.status)),
      };
    });
  });
  /** The students (in a class), or every patient. */
  readonly rows = computed(() => (this.showAll() ? this.allRows() : this.allRows().filter((row) => row.classes.length)));
  readonly emptyMessage = computed(() =>
    this.showAll()
      ? 'No patients in this facility.'
      : 'No students yet: tick All patients to add one to a class, or add students from a school class.',
  );

  /** The student being added to a class, and the class picked. */
  readonly adding = signal<StudentRow | null>(null);
  readonly classToAdd = linkedSignal<StudentRow | null, number | undefined>({source: this.adding, computation: () => undefined});
  /** The new membership's fields to start from: enrolled for the picked class's school year, as $add does. */
  readonly newMembership = computed<GroupMember | undefined>(() => {
    const group = this.schoolClasses().find((g) => g.id === this.classToAdd());
    if (!group) return undefined;
    const {yearStart, yearEnd} = toSchoolClass(group);
    return {periodStart: yearStart ?? undefined, periodEnd: yearEnd ?? undefined};
  });
  /** The classes the student is not in yet. */
  readonly otherClasses = computed(() => {
    const student = this.adding();
    if (!student) return [];
    return this.schoolClasses()
      .filter((group) => !student.classes.some((c) => c.id === group.id))
      .map((group) => {
        const detail = classDetail(group);
        return {id: group.id ?? -1, label: detail ? `${className(group)} (${detail})` : className(group)};
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  /** The student whose school class message the dialog prints, and the class it reports. */
  readonly messaging = signal<StudentRow | null>(null);
  readonly messageClassId = linkedSignal<StudentRow | null, number | undefined>({
    source: this.messaging,
    computation: (student) => student?.classes[0]?.id,
  });
  readonly messagingContext = computed<MessagingContext>(() => ({
    tenantId: this.tenantId(),
    facilityId: this.facilityId(),
    patientId: this.messaging()?.id ?? -1,
  }));
  readonly messageKind = computed(() => schoolClassMessageKind(this.groupService, this.messageClassId() ?? -1));

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) {
        this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
        this.store.dispatch(GroupActions.loadGroups({tenantId, facilityId}));
      }
    });
  }

  classTooltip(c: StudentClass): string {
    return [c.detail, c.status].filter(Boolean).join(' · ') || c.name;
  }

  onTool(action: SchoolStudentToolAction, row: StudentRow): void {
    if (action === 'open') {
      void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', row.id]);
    } else if (action === 'addToClass') {
      this.adding.set(row);
    } else {
      this.messaging.set(row);
    }
  }

  /** The student added, their membership set up: the class as saved goes to the store. */
  onAdded(group: EhrGroup, student: StudentRow): void {
    this.store.dispatch(GroupActions.loadGroupSuccess({group}));
    this.adding.set(null);
    this.messageService.add({severity: 'success', summary: `${student.name} added to ${className(group)}`, life: 2500});
  }

  /** A class's own dashboard (`school-classes/:groupId/details`). */
  openClass(schoolClass: StudentClass): void {
    void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'school-classes', schoolClass.id, 'details']);
  }

  /** The membership being edited: a student in one of their classes. */
  readonly editing = signal<{student: StudentRow; schoolClass: StudentClass} | null>(null);

  onMembershipSaved(group: EhrGroup): void {
    this.store.dispatch(GroupActions.loadGroupSuccess({group}));
    this.editing.set(null);
    this.messageService.add({severity: 'success', summary: 'Membership saved', life: 2500});
  }

  removeFromClass(student: StudentRow, schoolClass: StudentClass): void {
    this.groupService.removeMember(this.tenantId(), this.facilityId(), schoolClass.id, student.id).subscribe({
      next: (group) => {
        this.store.dispatch(GroupActions.loadGroupSuccess({group}));
        this.messageService.add({severity: 'success', summary: `${student.name} removed from ${schoolClass.name}`, life: 2500});
      },
      error: (err: {message?: string}) =>
        this.messageService.add({severity: 'error', summary: 'Remove failed', detail: err?.message ?? String(err), life: 3500}),
    });
  }

  /** The student a new class is being made for, from the Add to class dialog. */
  readonly creatingClassFor = signal<StudentRow | null>(null);

  newClassFor(student: StudentRow): void {
    this.adding.set(null);
    this.creatingClassFor.set(student);
  }

  /** Back to the Add to class dialog. */
  cancelNewClass(): void {
    const student = this.creatingClassFor();
    this.creatingClassFor.set(null);
    if (student) this.adding.set(student);
  }

  /** A class made for the student (the API answers its id): back to the Add to class form, with it picked. */
  onClassCreated(result: EhrGroup | number): void {
    const student = this.creatingClassFor();
    this.creatingClassFor.set(null);
    const groupId = typeof result === 'number' ? result : result?.id;
    if (!groupId) {
      this.store.dispatch(GroupActions.refresh());
      if (student) this.adding.set(student);
      return;
    }
    this.groupService.getGroup(this.tenantId(), this.facilityId(), groupId).subscribe({
      next: (group) => {
        this.store.dispatch(GroupActions.loadGroupSuccess({group}));
        if (student) {
          this.adding.set(student);
          this.classToAdd.set(groupId);
        }
      },
      error: () => {
        this.store.dispatch(GroupActions.refresh());
        if (student) this.adding.set(student);
      },
    });
  }
}
