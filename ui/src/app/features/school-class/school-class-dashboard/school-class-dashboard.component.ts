import {ChangeDetectionStrategy, Component, computed, signal} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {DataColumn, DataRow, DataTableComponent, JsonViewerDialogComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {EhrGroup} from '../../../core/models';
import {SCHOOL_CLASS_TOOLS} from '../../../shared/components/record-tools/record-tools.config';
import {recordSearchText} from '../../../shared/util/search-text';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {GroupPickerComponent} from '../../group/group-picker/group-picker.component';
import {GroupPage} from '../../group/group-page';
import {GroupActions} from '../../../core/store/group/group.actions';
import {GroupMembersComponent, MemberRow} from '../../group/group-view';
import {SchoolClassFormComponent} from '../school-class-form/school-class-form.component';
import {SchoolClassInfoComponent} from '../school-class-info.component';
import {SchoolClassReportComponent, schoolClassMessageKind} from '../school-class-report.component';
import {MessageComposerComponent} from '../../../shared/messaging/message-composer.component';
import {MessagingContext} from '../../../core/services/fhir/messaging.service';
import {selectCurrentRegistryId} from '../../../core/store/registry/registry.selectors';
import {StudentEnrollmentFormComponent} from '../student-enrollment-form/student-enrollment-form.component';
import {gradeLabel, kindLabel, schoolYearLabel, toSchoolClass} from '../school-class.model';

interface SchoolClassRow extends DataRow {
  /** The whole record's values, students included, for the search box. */
  searchText: string;
  group: EhrGroup;
  id: number;
  name: string;
  kind: string;
  grade: string;
  school: string;
  year: string;
  teacher: string;
  members: number;
}

/**
 * The facility's school classes, as the groups dashboard: the classes table,
 * whose picked row (`school-classes/:groupId`) opens on its tools, then its
 * students, its details, and its report to the IIS.
 *
 * The report panel prints and sends the class's HL7v2 message, one per
 * student (SchoolClassReportComponent). Each student's enrollment (its
 * period, grade period, own school year, exit reason) is edited from the
 * students table, whose rows open on their tools: Open patient, Message (the student's
 * school class message, in a dialog), Edit enrollment, Remove.
 */
@Component({
  selector: 'app-school-class-dashboard',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DataTableComponent,
    JsonViewerDialogComponent,
    RecordToolsComponent,
    DashboardPanelComponent,
    GroupMembersComponent,
    GroupPickerComponent,
    SchoolClassFormComponent,
    SchoolClassInfoComponent,
    SchoolClassReportComponent,
    StudentEnrollmentFormComponent,
    MessageComposerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>School classes</h1>
          @if (group(); as g) {
            <p-tag [value]="g.name || 'Class ' + g.id" severity="secondary" [rounded]="true" />
          }
        </div>
      </header>

      <div class="grid">
        <app-dashboard-panel
          class="panel panel--classes"
          title="Classes"
          icon="pi pi-book"
          [count]="rows().length"
          [loading]="loading()"
        >
          <sui-data-table
            [rows]="rows()"
            [columns]="columns"
            [loading]="loading()"
            [paginated]="false"
            [searchFields]="['searchText']"
            searchPlaceholder="Search classes"
            emptyMessage="No school classes in this facility yet. Create one to get started."
            loadingMessage="Loading classes…"
            [activeId]="groupId()"
            (rowSelect)="select($event)"
          >
            <ng-container toolbar>
              <p-button
                icon="pi pi-plus"
                label="New class"
                size="small"
                pTooltip="Create a school class in this facility"
                tooltipPosition="bottom"
                (onClick)="create()"
              />
            </ng-container>
            <ng-template #cell let-row let-column="column">
              @switch (column.field) {
                @case ('members') {
                  @if (row.members) {
                    <p-tag [value]="row.members" severity="secondary" [rounded]="true" />
                  } @else {
                    <span class="muted">—</span>
                  }
                }
                @default {
                  {{ row[column.field] || '—' }}
                }
              }
            </ng-template>
            <ng-template #expansion>
              <sui-record-tools [tools]="tools" (toolSelect)="onTool($event)" />
            </ng-template>
          </sui-data-table>
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--members"
          title="Students"
          icon="pi pi-users"
          [count]="group() ? members().length : undefined"
        >
          @if (group()) {
            <app-group-members
              [members]="members()"
              kind="schoolClass"
              (add)="addPatient()"
              (remove)="removeMember($event)"
              (edit)="enrolling.set($event)"
              (message)="messaging.set($event)"
              (open)="openPatient($event)"
            />
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--identity" title="Class details" icon="pi pi-info-circle">
          @if (group(); as g) {
            <app-school-class-info [group]="g" />
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--report" title="Report to IIS" icon="pi pi-send">
          @if (group(); as g) {
            <app-school-class-report [tenantId]="tenantId()" [facilityId]="facilityId()" [schoolClass]="g" />
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>
      </div>

      <p-dialog
        [header]="editingGroup() ? 'Edit class' : 'New class'"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-school-class-form [schoolClass]="editingGroup()" (saved)="onSaved($event)" (cancelled)="formOpen.set(false)" />
        }
      </p-dialog>

      <p-dialog
        [header]="'Add students to ' + (group()?.name || 'the class')"
        [visible]="pickerOpen()"
        (visibleChange)="pickerOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
        [style]="{width: 'min(960px, 96vw)'}"
      >
        @if (pickerOpen() && groupId() > 0) {
          <app-group-picker [groupId]="groupId()" (closed)="pickerOpen.set(false)" />
        }
      </p-dialog>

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
            [groupId]="groupId()"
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

      <sui-json-viewer-dialog [header]="jsonTitle()" />
    </div>
  `,
  styleUrl: './school-class-dashboard.component.scss',
})
export class SchoolClassDashboardComponent extends GroupPage {
  readonly tools = SCHOOL_CLASS_TOOLS;

  readonly pickHint = computed(() =>
    this.groupId() > 0 && this.loading()
      ? 'Loading class…'
      : this.groupId() > 0
        ? 'This class is not in this facility.'
        : 'Pick a class in the table.',
  );

  /** School and teacher are in the details panel (and the search), to keep the table readable beside the students. */
  readonly columns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'kind', header: 'Kind'},
    {field: 'grade', header: 'Grade', width: '9rem'},
    {field: 'year', header: 'Year', width: '8rem'},
    {field: 'members', header: 'Students', width: '7rem'},
  ];

  readonly rows = computed<SchoolClassRow[]>(() =>
    this.groups().map((group) => {
      const schoolClass = toSchoolClass(group);
      return {
        group,
        id: group.id ?? -1,
        searchText: recordSearchText(group),
        name: group.name ?? '',
        kind: kindLabel(schoolClass),
        grade: gradeLabel(schoolClass.grade),
        school: schoolClass.schoolName ?? '',
        year: schoolYearLabel(schoolClass.yearStart, schoolClass.yearEnd),
        teacher: schoolClass.teacher ?? '',
        members: group.patientList?.length ?? 0,
      };
    }),
  );

  protected override listsSchoolClasses(): boolean {
    return true;
  }

  /** Picks a class, or un-picks the one already picked. */
  select(row: SchoolClassRow): void {
    void this.router.navigate(this.groupsPath(row.id === this.groupId() ? undefined : row.id));
  }

  create(): void {
    this.editingGroup.set(undefined);
    this.formOpen.set(true);
  }

  /** The Open patient tool: the student's patient dashboard. */
  openPatient(student: MemberRow): void {
    void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', student.id]);
  }

  /** The student whose school class message the dialog prints and sends (the Message tool). */
  readonly messaging = signal<MemberRow | null>(null);
  readonly messagingContext = computed<MessagingContext>(() => ({
    tenantId: this.tenantId(),
    facilityId: this.facilityId(),
    patientId: this.messaging()?.id ?? -1,
  }));
  readonly messageKind = computed(() => schoolClassMessageKind(this.groupService, this.groupId()));
  /** The app's current IIS, picked by default in the dialog, as in the report panel. */
  readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  /** The student whose enrollment is being edited. */
  readonly enrolling = signal<MemberRow | null>(null);

  onEnrollmentSaved(group: EhrGroup): void {
    this.store.dispatch(GroupActions.loadGroupSuccess({group}));
    this.enrolling.set(null);
    this.messageService.add({severity: 'success', summary: 'Enrollment saved', life: 2500});
  }
}
