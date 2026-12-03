import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {EhrGroup, EhrPatient} from '../../../core/models';
import {FhirResourceService} from '../../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../../core/services/group.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {selectAllGroups, selectGroupsLoading} from '../../../core/store/group/group.selectors';
import {selectRouteFacilityId, selectRouteGroupId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {patientDisplayName} from '../../../shared/pipes/patient-name.pipe';
import {DashboardPanelComponent} from '../../dashboard/dashboard-panel/dashboard-panel.component';
import {DataColumn, DataRow, DataTableComponent, RecordToolsComponent} from '@cerbeor/sandbox-ui/ui';
import {GROUP_TOOLS, GroupToolAction} from '../../../shared/components/record-tools/record-tools.config';
import {BulkImporterComponent} from '../bulk-import/bulk-importer.component';
import {GroupFormComponent} from '../group-form/group-form.component';
import {GroupPickerComponent} from '../group-picker/group-picker.component';

interface GroupRow extends DataRow {
  group: EhrGroup;
  id: number;
  name: string;
  iis: string;
  type: string;
  code: string;
  members: number;
  managingFacility: string;
}

interface MemberRow extends DataRow {
  patient: EhrPatient;
  id: number;
  name: string;
  mrn: string;
}

function registryName(group: EhrGroup): string {
  return (group.immunizationRegistry as {name?: string} | undefined)?.name ?? '';
}

function facilityName(group: EhrGroup): string {
  const facility = group.facility as {nameDisplay?: string} | number | undefined;
  return facility && typeof facility === 'object' ? (facility.nameDisplay ?? '') : '';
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
            [searchFields]="['name', 'type', 'code', 'iis']"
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
            <sui-data-table
              [rows]="members()"
              [columns]="memberColumns"
              [loading]="false"
              [paginated]="false"
              [searchFields]="['name', 'mrn']"
              searchPlaceholder="Search members"
              emptyMessage="No members in this group."
              [clickable]="false"
            >
              <ng-container toolbar>
                <p-button
                  icon="pi pi-user-plus"
                  label="Add patient"
                  size="small"
                  pTooltip="Add patients of this facility to the group"
                  tooltipPosition="bottom"
                  (onClick)="addPatient()"
                />
              </ng-container>
              <ng-template #cell let-row let-column="column">
                @switch (column.field) {
                  @case ('remove') {
                    <p-button
                      icon="pi pi-times"
                      size="small"
                      severity="danger"
                      [text]="true"
                      pTooltip="Remove from the group"
                      tooltipPosition="left"
                      [ariaLabel]="'Remove ' + row.name + ' from the group'"
                      (onClick)="removeMember(row)"
                    />
                  }
                  @default {
                    {{ row[column.field] || '—' }}
                  }
                }
              </ng-template>
            </sui-data-table>
          } @else {
            <p class="placeholder">{{ pickHint() }}</p>
          }
        </app-dashboard-panel>

        <app-dashboard-panel class="panel panel--identity" title="Group details" icon="pi pi-info-circle">
          @if (group(); as g) {
            <dl class="details">
              <div class="detail"><dt>Name</dt><dd>{{ g.name || '—' }}</dd></div>
              <div class="detail"><dt>Description</dt><dd>{{ g.description || '—' }}</dd></div>
              <div class="detail"><dt>Type</dt><dd>{{ g.type || '—' }}</dd></div>
              <div class="detail"><dt>Code</dt><dd>{{ g.code || '—' }}</dd></div>
              <div class="detail"><dt>IIS</dt><dd>{{ iisName() || '—' }}</dd></div>
              <div class="detail"><dt>Managing facility</dt><dd>{{ managingFacilityName() || '—' }}</dd></div>
              @if (g.ehrGroupCharacteristics?.length) {
                <div class="detail detail--full">
                  <dt>Characteristics</dt>
                  <dd>
                    <div class="characteristics">
                      @for (c of g.ehrGroupCharacteristics; track $index) {
                        <p-tag [value]="characteristicLabel(c)" severity="info" [rounded]="true" />
                      }
                    </div>
                  </dd>
                </div>
              }
              @if (g.identifiers?.length) {
                <div class="detail detail--full">
                  <dt>Identifiers</dt>
                  <dd>
                    @for (id of g.identifiers; track $index) {
                      <span class="identifier">{{ id.type ?? '' }} {{ id.value ?? '' }} <span class="muted">{{ id.system ?? '' }}</span></span>
                    }
                  </dd>
                </div>
              }
            </dl>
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
export class GroupDashboardComponent {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly groupService = inject(GroupService);
  private readonly fhirResourceService = inject(FhirResourceService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  /** The group picked in the table, from the url (`groups/:groupId`); -1 when none. */
  readonly groupId = this.store.selectSignal(selectRouteGroupId);
  readonly groups = this.store.selectSignal(selectAllGroups);
  readonly loading = this.store.selectSignal(selectGroupsLoading);

  readonly group = computed<EhrGroup | undefined>(() => {
    const id = this.groupId();
    return id > 0 ? this.groups().find((g) => g.id === id) : undefined;
  });
  /** What the group panels say when there is no group to show. */
  readonly pickHint = computed(() =>
    this.groupId() > 0 && this.loading()
      ? 'Loading group…'
      : this.groupId() > 0
        ? 'This group is not in this facility.'
        : 'Pick a group in the table.',
  );
  readonly iisName = computed(() => {
    const group = this.group();
    return group ? registryName(group) : '';
  });
  readonly managingFacilityName = computed(() => {
    const group = this.group();
    return group ? facilityName(group) : '';
  });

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
      name: group.name ?? '',
      iis: registryName(group),
      type: group.type ?? '',
      code: group.code ?? '',
      members: group.patientList?.length ?? 0,
      managingFacility: facilityName(group),
    })),
  );

  readonly memberColumns: DataColumn[] = [
    {field: 'mrn', header: 'MRN', mono: true, width: '10rem'},
    {field: 'name', header: 'Name'},
    {field: 'remove', header: '', noSort: true, width: '4rem'},
  ];

  readonly members = computed<MemberRow[]>(() =>
    (this.group()?.patientList ?? []).map((patient) => ({
      patient,
      id: patient.id ?? -1,
      name: patientDisplayName(patient) || '—',
      mrn: patient.identifiers?.find((identifier) => identifier.type === 'MR')?.value ?? patient.identifiers?.[0]?.value ?? '',
    })),
  );

  readonly formOpen = signal(false);
  readonly editingGroup = signal<EhrGroup | undefined>(undefined);
  readonly pickerOpen = signal(false);
  readonly jsonOpen = signal(false);
  readonly jsonTitle = signal('JSON');
  readonly jsonText = signal('');

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) {
        this.store.dispatch(GroupActions.loadGroups({tenantId, facilityId}));
      }
    });
  }

  /** Picks a group, or un-picks the one already picked. */
  select(row: GroupRow): void {
    void this.router.navigate(this.groupsPath(row.id === this.groupId() ? undefined : row.id));
  }

  onTool(action: GroupToolAction): void {
    switch (action) {
      case 'edit':
        return this.openEdit();
      case 'addPatient':
        return this.addPatient();
      case 'fhir':
        return this.viewFhirResource();
      case 'refresh':
        return this.refreshGroup();
      case 'json':
        return this.viewJson();
    }
  }

  create(): void {
    this.editingGroup.set(undefined);
    this.formOpen.set(true);
  }

  openEdit(): void {
    const group = this.group();
    if (!group) return;
    this.editingGroup.set(group);
    this.formOpen.set(true);
  }

  /** A created group (the API answers its id) becomes the picked one. */
  onSaved(result: EhrGroup | number): void {
    const created = !this.editingGroup();
    this.formOpen.set(false);
    this.editingGroup.set(undefined);
    this.store.dispatch(GroupActions.refresh());
    const id = typeof result === 'number' ? result : result?.id;
    if (created && id && id > 0) {
      void this.router.navigate(this.groupsPath(id));
    }
  }

  addPatient(): void {
    if (this.group()) this.pickerOpen.set(true);
  }

  viewFhirResource(): void {
    const ids = this.ids();
    if (!ids) return;
    this.fhirResourceService.getGroupResource(ids.tenantId, ids.facilityId, ids.groupId).subscribe({
      next: (resource) => this.showJson('FHIR resource', resource),
      error: (err) => this.fail('FHIR resource failed', err),
    });
  }

  viewJson(): void {
    const group = this.group();
    if (group) this.showJson('JSON', JSON.stringify(group, null, 2));
  }

  refreshGroup(): void {
    const ids = this.ids();
    if (!ids) return;
    this.groupService.refreshGroup(ids.tenantId, ids.facilityId, ids.groupId).subscribe({
      next: (updated) => {
        this.store.dispatch(GroupActions.loadGroupSuccess({group: updated}));
        this.messageService.add({severity: 'success', summary: 'Group refreshed', life: 2500});
      },
      error: (err) => this.fail('Refresh failed', err),
    });
  }

  removeMember(row: MemberRow): void {
    const ids = this.ids();
    if (!ids || !row.patient?.id) return;
    this.groupService.removeMember(ids.tenantId, ids.facilityId, ids.groupId, row.patient.id).subscribe({
      next: (updated) => {
        this.store.dispatch(GroupActions.loadGroupSuccess({group: updated}));
        this.messageService.add({severity: 'success', summary: 'Member removed', life: 2500});
      },
      error: (err) => this.fail('Remove failed', err),
    });
  }

  characteristicLabel(c: NonNullable<EhrGroup['ehrGroupCharacteristics']>[number]): string {
    const parts = [c.codeSystem, c.codeValue, c.value].filter(Boolean);
    return parts.join(' · ') + (c.exclude ? ' (exclude)' : '');
  }

  private groupsPath(groupId?: number): unknown[] {
    const base = ['/t', this.tenantId(), 'f', this.facilityId(), 'groups'];
    return groupId ? [...base, groupId] : base;
  }

  /** The route's ids, when a group of this facility is picked. */
  private ids(): {tenantId: number; facilityId: number; groupId: number} | undefined {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const groupId = this.groupId();
    return this.group() && tenantId > 0 && facilityId > 0 ? {tenantId, facilityId, groupId} : undefined;
  }

  private showJson(title: string, text: string): void {
    this.jsonTitle.set(title);
    this.jsonText.set(text);
    this.jsonOpen.set(true);
  }

  private fail(summary: string, err: unknown): void {
    const detail = (err as {message?: string} | undefined)?.message ?? String(err);
    this.messageService.add({severity: 'error', summary, detail, life: 3500});
  }
}
