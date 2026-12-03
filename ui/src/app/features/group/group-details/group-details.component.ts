import {ChangeDetectionStrategy, Component, computed} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {GROUP_TOOLS} from '../../../shared/components/record-tools/record-tools.config';
import {ScopeFact, ScopeIntroComponent} from '../../../shared/components/scope-intro/scope-intro.component';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {BulkImporterComponent} from '../bulk-import/bulk-importer.component';
import {GroupFormComponent} from '../group-form/group-form.component';
import {GroupPage} from '../group-page';
import {GroupPickerComponent} from '../group-picker/group-picker.component';
import {GroupInfoComponent, GroupMembersComponent} from '../group-view';

/**
 * Everything about one group (`groups/:groupId/details`), like the facility
 * details page and the old UI's group dashboard: its actions, details,
 * members and bulk import. Opened from the groups table's Open tool and from
 * a patient's groups.
 */
@Component({
  selector: 'app-group-details',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DashboardPanelComponent,
    ScopeIntroComponent,
    BulkImporterComponent,
    GroupFormComponent,
    GroupPickerComponent,
    GroupInfoComponent,
    GroupMembersComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page scope-group">
      <header class="page-header">
        <div class="page-title">
          <span class="scope-badge"><i class="pi pi-users"></i></span>
          <h1>{{ group()?.name || 'Group' }}</h1>
          @if (group()?.type; as type) {
            <p-tag [value]="type" severity="secondary" [rounded]="true" />
          }
        </div>
        <div class="header-actions">
          <p-button
            label="All groups"
            icon="pi pi-arrow-left"
            severity="secondary"
            [text]="true"
            (onClick)="openGroups()"
          />
        </div>
      </header>

      @if (group(); as g) {
        <app-scope-intro
          level="group"
          storageKey="group-details"
          title="This group"
          icon="pi pi-users"
          question="About this group"
          [facts]="facts()"
        >
          A group gathers patients of this facility, such as a cohort for a bulk export. When it is
          linked to a remote IIS, members are added and removed on that IIS too, and Bulk import asks
          the IIS for the data of the group's patients.
        </app-scope-intro>

        <div class="grid">
          <app-dashboard-panel class="panel panel--tools" title="Actions" icon="pi pi-wrench">
            <div class="tools">
              @for (tool of tools; track tool.action) {
                <p-button
                  [label]="tool.action === 'edit' ? 'Edit group' : tool.label"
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

          <app-dashboard-panel class="panel panel--identity" title="Group details" icon="pi pi-info-circle">
            <app-group-info [group]="g" />
          </app-dashboard-panel>

          <app-dashboard-panel
            class="panel panel--members"
            title="Group members"
            icon="pi pi-users"
            [count]="members().length"
          >
            <app-group-members [members]="members()" (add)="addPatient()" (remove)="removeMember($event)" />
          </app-dashboard-panel>

          <app-dashboard-panel class="panel panel--bulk" title="Bulk import" icon="pi pi-database">
            <div class="bulk">
              <app-bulk-importer [groupId]="groupId()" />
            </div>
          </app-dashboard-panel>
        </div>
      } @else {
        <p class="placeholder">{{ loading() ? 'Loading group…' : 'This group is not in this facility.' }}</p>
      }

      <p-dialog
        header="Edit group"
        [visible]="formOpen()"
        (visibleChange)="formOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (formOpen()) {
          <app-group-form [group]="editingGroup()" (saved)="onSaved($event)" (cancelled)="formOpen.set(false)" />
        }
      </p-dialog>

      <p-dialog
        [header]="'Add patients to ' + (group()?.name || 'the group')"
        [visible]="pickerOpen()"
        (visibleChange)="pickerOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
      >
        @if (pickerOpen() && groupId() > 0) {
          <app-group-picker [groupId]="groupId()" (closed)="pickerOpen.set(false)" />
        }
      </p-dialog>

      <p-dialog
        [header]="jsonTitle()"
        [visible]="jsonOpen()"
        (visibleChange)="jsonOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        styleClass="form-dialog"
        [style]="{width: 'min(900px, 96vw)'}"
      >
        <pre class="json-view">{{ jsonText() }}</pre>
      </p-dialog>
    </div>
  `,
  styleUrl: './group-details.component.scss',
})
export class GroupDetailsComponent extends GroupPage {
  /** The groups table's tools, but Open: this is the page it opens. */
  readonly tools = GROUP_TOOLS.filter((tool) => tool.action !== 'open');

  readonly facts = computed<ScopeFact[]>(() => [
    {label: 'Members', value: this.members().length},
    {label: 'Remote IIS', value: this.iisName() || 'None'},
    {label: 'Characteristics', value: this.group()?.ehrGroupCharacteristics?.length ?? 0},
  ]);

  /** Back to the groups dashboard, with this group picked. */
  openGroups(): void {
    void this.router.navigate(this.groupsPath(this.groupId() > 0 ? this.groupId() : undefined));
  }
}
