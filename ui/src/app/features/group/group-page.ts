import {computed, Directive, effect, inject, signal, viewChild} from '@angular/core';
import {JsonViewerDialogComponent} from '@cerbeor/sandbox-ui/ui';
import {Router} from '@angular/router';
import {Store} from '@ngrx/store';
import {MessageService} from 'primeng/api';
import {EhrGroup} from '../../core/models';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {selectGroupsLoading, selectPlainGroups, selectSchoolClasses} from '../../core/store/group/group.selectors';
import {selectRouteFacilityId, selectRouteGroupId, selectRouteTenantId} from '../../core/store/router.selectors';
import {GroupToolAction} from '../../shared/components/record-tools/record-tools.config';
import {facilityName, memberRows, MemberRow, registryName} from './group-view';

/**
 * What the groups dashboard, the one-group page and the school classes
 * dashboard share: the facility's groups (or its school classes), the one
 * named by the url (`groups/:groupId`, `school-classes/:groupId`), and its
 * actions with their dialogs (edit form, add-patient picker, JSON view).
 */
@Directive()
export abstract class GroupPage {
  protected readonly store = inject(Store);
  protected readonly router = inject(Router);
  protected readonly messageService = inject(MessageService);
  protected readonly groupService = inject(GroupService);
  private readonly fhirResourceService = inject(FhirResourceService);

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  /** The group in the url; -1 when none. */
  readonly groupId = this.store.selectSignal(selectRouteGroupId);
  /** The facility's groups, school classes left out, or only those on the school classes page. */
  readonly groups = this.store.selectSignal(this.listsSchoolClasses() ? selectSchoolClasses : selectPlainGroups);
  readonly loading = this.store.selectSignal(selectGroupsLoading);

  readonly group = computed<EhrGroup | undefined>(() => {
    const id = this.groupId();
    return id > 0 ? this.groups().find((g) => g.id === id) : undefined;
  });
  readonly members = computed<MemberRow[]>(() => memberRows(this.group()));
  readonly iisName = computed(() => {
    const group = this.group();
    return group ? registryName(group) : '';
  });
  readonly managingFacilityName = computed(() => {
    const group = this.group();
    return group ? facilityName(group) : '';
  });

  readonly formOpen = signal(false);
  readonly editingGroup = signal<EhrGroup | undefined>(undefined);
  readonly pickerOpen = signal(false);
  /** The library's JSON viewer, placed once in each page's template. */
  readonly jsonViewer = viewChild(JsonViewerDialogComponent);
  readonly jsonTitle = signal('JSON');
  /** The text last shown in the viewer. */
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

  onTool(action: GroupToolAction): void {
    switch (action) {
      case 'open':
        return this.openDetails();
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

  /** The group's own page (`groups/:groupId/details`). */
  openDetails(groupId = this.groupId()): void {
    if (groupId > 0) void this.router.navigate([...this.groupsPath(groupId), 'details']);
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

  /** A member's patient dashboard. */
  openPatient(member: MemberRow): void {
    void this.router.navigate(['/t', this.tenantId(), 'f', this.facilityId(), 'patients', member.id]);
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

  /**
   * Whether the page lists school classes rather than groups. A method, not
   * a field, so that it is known while this class's fields are set.
   */
  protected listsSchoolClasses(): boolean {
    return false;
  }

  protected groupsPath(groupId?: number): unknown[] {
    const base = ['/t', this.tenantId(), 'f', this.facilityId(), this.listsSchoolClasses() ? 'school-classes' : 'groups'];
    return groupId ? [...base, groupId] : base;
  }

  /** The route's ids, when the url's group is one of this facility's. */
  private ids(): {tenantId: number; facilityId: number; groupId: number} | undefined {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    const groupId = this.groupId();
    return this.group() && tenantId > 0 && facilityId > 0 ? {tenantId, facilityId, groupId} : undefined;
  }

  private showJson(title: string, text: string): void {
    this.jsonTitle.set(title);
    this.jsonText.set(text);
    this.jsonViewer()?.open(text);
  }

  private fail(summary: string, err: unknown): void {
    const detail = (err as {message?: string} | undefined)?.message ?? String(err);
    this.messageService.add({severity: 'error', summary, detail, life: 3500});
  }
}
