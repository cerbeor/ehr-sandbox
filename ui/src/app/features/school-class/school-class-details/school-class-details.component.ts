import {ChangeDetectionStrategy, Component, computed} from '@angular/core';
import {JsonViewerDialogComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {SCHOOL_CLASS_TOOLS} from '../../../shared/components/record-tools/record-tools.config';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {GroupPage} from '../../group/group-page';
import {GroupPickerComponent} from '../../group/group-picker/group-picker.component';
import {SchoolClassFormComponent} from '../school-class-form/school-class-form.component';
import {SchoolClassInfoComponent} from '../school-class-info.component';
import {SchoolClassReportComponent} from '../school-class-report.component';
import {SchoolClassStudentsComponent} from '../school-class-students.component';
import {gradeLabel, schoolYearLabel, toSchoolClass} from '../school-class.model';

/**
 * One school class's dashboard (`school-classes/:groupId/details`): the
 * school classes dashboard's cards for the class, its classes table
 * replaced by the class's actions (Edit class, Add student, FHIR, JSON).
 * Opened from a class of a student on the School students page.
 */
@Component({
  selector: 'app-school-class-details',
  standalone: true,
  imports: [
    JsonViewerDialogComponent,
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DashboardPanelComponent,
    GroupPickerComponent,
    SchoolClassFormComponent,
    SchoolClassInfoComponent,
    SchoolClassReportComponent,
    SchoolClassStudentsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>{{ group()?.name || 'School class' }}</h1>
          @for (tag of tags(); track tag) {
            <p-tag [value]="tag" severity="secondary" [rounded]="true" />
          }
        </div>
        <div class="header-actions">
          <p-button
            label="All school classes"
            icon="pi pi-arrow-left"
            severity="secondary"
            [text]="true"
            (onClick)="openSchoolClasses()"
          />
        </div>
      </header>

      @if (group(); as g) {
        <div class="grid">
          <app-dashboard-panel class="panel panel--tools" title="Actions" icon="pi pi-wrench">
            <div class="tools">
              @for (tool of tools; track tool.action) {
                <p-button
                  [label]="tool.action === 'edit' ? 'Edit class' : tool.label"
                  [icon]="tool.icon"
                  size="small"
                  [outlined]="true"
                  severity="secondary"
                  [pTooltip]="tool.tooltip"
                  tooltipPosition="top"
                  (onClick)="onTool(tool.action)"
                />
              }
            </div>
          </app-dashboard-panel>

          <app-dashboard-panel class="panel panel--members" title="Students" icon="pi pi-users" [count]="members().length">
            <app-school-class-students
              [tenantId]="tenantId()"
              [facilityId]="facilityId()"
              [schoolClass]="g"
              (add)="addPatient()"
              (remove)="removeMember($event)"
            />
          </app-dashboard-panel>

          <app-dashboard-panel class="panel panel--identity" title="Class details" icon="pi pi-info-circle">
            <app-school-class-info [group]="g" />
          </app-dashboard-panel>

          <app-dashboard-panel class="panel panel--report" title="Report to IIS" icon="pi pi-send">
            <app-school-class-report [tenantId]="tenantId()" [facilityId]="facilityId()" [schoolClass]="g" />
          </app-dashboard-panel>
        </div>
      } @else {
        <p class="placeholder">{{ loading() ? 'Loading class…' : 'This class is not in this facility.' }}</p>
      }

      <p-dialog
        header="Edit class"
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

      <sui-json-viewer-dialog [header]="jsonTitle()" />
    </div>
  `,
  styleUrl: './school-class-details.component.scss',
})
export class SchoolClassDetailsComponent extends GroupPage {
  /** The classes table's tools, but Open: this is the page it opens. */
  readonly tools = SCHOOL_CLASS_TOOLS.filter((tool) => tool.action !== 'open');

  /** The class's grade and school year, beside its name. */
  readonly tags = computed(() => {
    const schoolClass = toSchoolClass(this.group());
    return [gradeLabel(schoolClass.grade), schoolYearLabel(schoolClass.yearStart, schoolClass.yearEnd)].filter(Boolean);
  });

  protected override listsSchoolClasses(): boolean {
    return true;
  }

  /** Back to the school classes dashboard, with this class picked. */
  openSchoolClasses(): void {
    void this.router.navigate(this.groupsPath(this.groupId() > 0 ? this.groupId() : undefined));
  }
}
