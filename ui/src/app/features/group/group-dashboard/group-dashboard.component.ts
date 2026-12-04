import {ChangeDetectionStrategy, Component, computed} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrGroup} from '../../../core/models';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {GROUP_TOOLS} from '../../../shared/components/record-tools/record-tools.config';
import {BulkImporterComponent} from '../bulk-import/bulk-importer.component';
import {GroupFormComponent} from '../group-form/group-form.component';
import {GroupPickerComponent} from '../group-picker/group-picker.component';
import {GroupPage} from '../group-page';
import {facilityName, GroupInfoComponent, GroupMembersComponent, registryName} from '../group-view';
import {recordSearchText} from '../../../shared/util/search-text';

interface GroupRow extends DataRow {
  /** The whole record's values, members included, for the search box (recordSearchText). */
  searchText: string;
  group: EhrGroup;
  id: number;
  name: string;
  iis: string;
  type: string;
  code: string;
  members: number;
  managingFacility: string;
}

/**
 * The facility's groups as one dashboard, as in the old UI: the groups table,
 * whose picked row (`groups/:groupId`) opens on that group's tools, then its
 * members, details and bulk import.
 */
@Component({
  selector: 'app-group-dashboard',
  standalone: true,
  imports: [
    ButtonModule,
    DialogModule,
    TagModule,
    TooltipModule,
    DashboardPanelComponent,
    DataTableComponent,
    RecordToolsComponent,
    BulkImporterComponent,
    GroupFormComponent,
    GroupPickerComponent,
    GroupInfoComponent,
    GroupMembersComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>Groups</h1>
          @if (group(); as g) {
            <p-tag [value]="g.name ?? 'Group ' + g.id" severity="secondary" [rounded]="true" />
          }
        </div>
      </header>

      <div class="grid">
        <app-dashboard-panel
          class="panel panel--groups"
          title="Groups"
          icon="pi pi-sitemap"
          [count]="rows().length"
          [loading]="loading()"
        >
          <sui-data-table
            [rows]="rows()"
            [columns]="groupColumns"
            [loading]="loading()"
            [paginated]="false"
            [searchFields]="['searchText']"
            searchPlaceholder="Search groups"
            emptyMessage="No groups in this facility yet. Create one to get started."
            loadingMessage="Loading groups…"
            [activeId]="groupId()"
            (rowSelect)="select($event)"
          >
            <ng-container toolbar>
              <p-button
                icon="pi pi-plus"
                label="New group"
                size="small"
                pTooltip="Create a group in this facility"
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

            <!-- The picked group's row opens on its tools, as the patients table does. -->
            <ng-template #expansion>
              <sui-record-tools [tools]="groupTools" (toolSelect)="onTool($event)" />
            </ng-template>
          </sui-data-table>
        </app-dashboard-panel>

        <app-dashboard-panel
          class="panel panel--members"
          title="Group members"
          icon="pi pi-users"
          [count]="group() ? members().length : undefined"
        >
          @if (group()) {
            <app-group-members [members]="members()" (add)="addPatient()" (remove)="removeMember($event)" />
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--identity" title="Group details" icon="pi pi-info-circle">
          @if (group(); as g) {
            <app-group-info [group]="g" />
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--bulk" title="Bulk import" icon="pi pi-database">
          @if (group()) {
            <div class="bulk">
              <app-bulk-importer [groupId]="groupId()" />
            </div>
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>
      </div>

      <p-dialog
        [header]="editingGroup() ? 'Edit group' : 'New group'"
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
        [style]="{width: 'min(960px, 96vw)'}"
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
  styleUrl: './group-dashboard.component.scss',
})
export class GroupDashboardComponent extends GroupPage {
  /** What the group panels say when there is no group to show. */
  readonly pickHint = computed(() =>
    this.groupId() > 0 && this.loading()
      ? 'Loading group…'
      : this.groupId() > 0
        ? 'This group is not in this facility.'
        : 'Pick a group in the table.',
  );

  readonly groupTools = GROUP_TOOLS;

  readonly groupColumns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'iis', header: 'IIS', noSort: true},
    {field: 'members', header: 'Members', width: '7rem'},
    {field: 'managingFacility', header: 'Managing facility', noSort: true},
  ];

  readonly rows = computed<GroupRow[]>(() =>
    this.groups().map((group) => ({
      group,
      id: group.id ?? -1,
      searchText: recordSearchText(group),
      name: group.name ?? '',
      iis: registryName(group),
      type: group.type ?? '',
      code: group.code ?? '',
      members: group.patientList?.length ?? 0,
      managingFacility: facilityName(group),
    })),
  );

  /** Picks a group, or un-picks the one already picked. */
  select(row: GroupRow): void {
    void this.router.navigate(this.groupsPath(row.id === this.groupId() ? undefined : row.id));
  }

  create(): void {
    this.editingGroup.set(undefined);
    this.formOpen.set(true);
  }
}
