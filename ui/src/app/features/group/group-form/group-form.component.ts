import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {FormGroup, FormsModule, ReactiveFormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {SelectModule} from 'primeng/select';
import {TooltipModule} from 'primeng/tooltip';
import {EhrGroup, ImmunizationRegistry} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {RegistryActions} from '../../../core/store/registry/registry.actions';
import {selectAllRegistries, selectRegistryEntities} from '../../../core/store/registry/registry.selectors';
import {FormEngineService} from '../../../shared/forms/form-engine.service';
import {EntityFormComponent} from '../../../shared/forms/entity-form.component';
import {FormFooterComponent} from '../../../shared/forms/form-footer.component';
import {GROUP_FORM_CONFIG} from './group-form.config';

/** The id of a group's registry, sent by the API as an object or, in edited JSON, maybe as an id. */
function registryIdOf(registry: unknown): number | null {
  const id = registry && typeof registry === 'object' ? (registry as ImmunizationRegistry).id : registry;
  const parsed = Number(id);
  return id != null && id !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

@Component({
  selector: 'app-group-form',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    ButtonModule,
    MessageModule,
    SelectModule,
    TooltipModule,
    EntityFormComponent,
    FormFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="group-form" [formGroup]="form()" (ngSubmit)="submit()">
      <div class="form-dialog-body">
        <app-entity-form [allowRandom]="isCreating()" (fillRandom)="fillRandom()" [config]="config" [form]="form()" [liftRequired]="liftRequired()" (jsonChange)="applyJson($event)" />
        @if (saveError(); as error) {
          <p-message severity="error" [text]="error" styleClass="full-width" />
        }
      </div>
      <app-form-footer [(liftRequired)]="liftRequired">
        <ng-container actions>
          <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="cancelled.emit()" />
          @if (isCreating()) {
            <p-select
              class="registry-select"
            size="small"
              [options]="registryOptions()"
              optionLabel="name"
              optionValue="id"
              [ngModel]="registryId()"
              [ngModelOptions]="{standalone: true}"
              (ngModelChange)="registryId.set($event ?? null)"
              placeholder="Remote IIS"
              ariaLabel="Remote IIS"
              [showClear]="true"
              emptyMessage="No IIS connection: add one in Settings"
              pTooltip="The IIS the group is also created on. None keeps it in the EHR only."
              tooltipPosition="top"
              appendTo="body"
            />
          } @else {
            <span
              class="registry-fixed"
              pTooltip="Set when the group is created: the backend cannot move a group to another IIS."
              tooltipPosition="top"
            >
              <i class="pi pi-server"></i>{{ registryName() }}
            </span>
          }
          <p-button type="submit" [label]="group() ? 'Save changes' : 'Create group'" icon="pi pi-check" [loading]="saving()" />
        </ng-container>
      </app-form-footer>
    </form>
  `,
  styleUrl: './group-form.component.scss',
})
export class GroupFormComponent {
  private readonly store = inject(Store);
  private readonly engine = inject(FormEngineService);
  private readonly groupService = inject(GroupService);

  readonly group = input<EhrGroup | undefined>(undefined);
  readonly saved = output<EhrGroup | number>();
  readonly cancelled = output<void>();

  readonly config = GROUP_FORM_CONFIG;
  readonly isCreating = computed(() => this.group() === undefined);
  readonly saving = signal(false);
  readonly liftRequired = signal(false);
  readonly saveError = signal<string | null>(null);

  /** The tenant and facility, when not the url's (the group steps tutorial has none in its url). */
  readonly tenantId = input<number | undefined>(undefined);
  readonly facilityId = input<number | undefined>(undefined);
  private readonly routeTenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly routeFacilityId = this.store.selectSignal(selectRouteFacilityId);
  protected readonly effectiveTenantId = computed(() => this.tenantId() ?? this.routeTenantId());
  protected readonly effectiveFacilityId = computed(() => this.facilityId() ?? this.routeFacilityId());
  private readonly registries = this.store.selectSignal(selectAllRegistries);
  private readonly registryEntities = this.store.selectSignal(selectRegistryEntities);

  readonly registryOptions = computed(() =>
    this.registries().map((r) => ({id: r.id, name: r.name || `Registry ${r.id}`})),
  );
  /**
   * The remote IIS, picked beside the save button as in the old UI, only for
   * a new group, which starts with none. An edited group keeps its own: the
   * backend's update cannot move a group to another IIS (it would leave the
   * EHR's copy on the old one, or duplicate it), so it is shown, not picked.
   */
  /** The IIS a new group starts linked to (the group steps tutorial passes the current one). */
  readonly defaultRegistryId = input<number | null | undefined>(undefined);
  readonly registryId = linkedSignal<number | null>(() =>
    this.isCreating() ? (this.defaultRegistryId() ?? null) : registryIdOf(this.group()?.immunizationRegistry),
  );
  readonly registryName = computed(() => {
    const id = this.registryId();
    if (!id) return 'No remote IIS';
    const known = this.registryEntities()[id] ?? (this.group()?.immunizationRegistry as ImmunizationRegistry | undefined);
    return known?.name || `Registry ${id}`;
  });

  readonly form = linkedSignal<EhrGroup | undefined, FormGroup>({
    source: () => this.group(),
    computation: (group) => this.engine.build(this.config, group ?? {}),
  });

  constructor() {
    // The IIS select's options, even when the user lands directly on /groups.
    this.store.dispatch(RegistryActions.loadRegistries());
    effect(() => {
      this.engine.reset(this.form(), this.config, this.group() ?? {});
    });
  }

  /** Random groups come without an IIS: the pick stays as it is. */
  fillRandom(): void {
    const tid = this.effectiveTenantId();
    const fid = this.effectiveFacilityId();
    if (tid <= 0 || fid <= 0) return;
    this.groupService.getRandom(tid, fid).subscribe((random) => {
      this.engine.reset(this.form(), this.config, random);
    });
  }

  /** Edited JSON fills the form, and picks a new group's IIS when it names one. */
  applyJson(value: Record<string, unknown>): void {
    this.engine.reset(this.form(), this.config, value as Partial<EhrGroup>);
    if (this.isCreating() && 'immunizationRegistry' in value) {
      this.registryId.set(registryIdOf(value['immunizationRegistry']));
    }
  }

  /**
   * The backend creates or updates the group on the IIS with the registry from
   * the request body (its url and credentials), so the whole registry goes,
   * not its id.
   */
  private pickedRegistry(): ImmunizationRegistry | undefined {
    const id = this.registryId();
    if (!id) return undefined;
    const own = this.group()?.immunizationRegistry;
    return this.registryEntities()[id] ?? (own && typeof own === 'object' ? own : ({id} as ImmunizationRegistry));
  }

  submit(): void {
    if (this.form().invalid) {
      this.form().markAllAsTouched();
      return;
    }
    const value = {
      ...this.engine.toEntity<EhrGroup>(this.form(), this.config),
      immunizationRegistry: this.pickedRegistry(),
    } as EhrGroup;
    const existing = this.group();
    this.saving.set(true);
    this.saveError.set(null);
    const tid = this.effectiveTenantId();
    const fid = this.effectiveFacilityId();

    // The backend answers a failed IIS call as plain text (e.g. the IIS is
    // unreachable): show it rather than the generic HTTP status line.
    const onError = (error: { error?: { message?: string } | string; message?: string }) => {
      this.saving.set(false);
      const body = error?.error;
      const reason = typeof body === 'string' ? body.trim() : body?.message;
      this.saveError.set(reason || error?.message || 'Could not save the group');
    };

    if (existing?.id) {
      this.groupService.putGroup(tid, fid, {...value, id: existing.id}).subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.saved.emit(saved);
        },
        error: onError,
      });
      return;
    }
    this.groupService.postGroup(tid, fid, value).subscribe({
      next: (response) => {
        this.saving.set(false);
        this.saved.emit(Number(response.body));
      },
      error: onError,
    });
  }
}

