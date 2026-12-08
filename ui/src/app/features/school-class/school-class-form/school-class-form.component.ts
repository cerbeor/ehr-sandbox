import {ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal} from '@angular/core';
import {FormGroup, ReactiveFormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {EhrGroup} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {EntityFormComponent} from '../../../shared/forms/entity-form.component';
import {FormEngineService} from '../../../shared/forms/form-engine.service';
import {FormFooterComponent} from '../../../shared/forms/form-footer.component';
import {SchoolClass, toSchoolClass, toSchoolClassGroup} from '../school-class.model';
import {randomSchoolClass} from '../school-class.random';
import {SCHOOL_CLASS_FORM_CONFIG} from './school-class-form.config';

/**
 * The school class form: the group form's alternative. It edits a
 * SchoolClass and saves it as a group with the reserved code, through the
 * same group endpoints, never linked to an IIS (no remote IIS picker).
 */
@Component({
  selector: 'app-school-class-form',
  standalone: true,
  imports: [ReactiveFormsModule, ButtonModule, MessageModule, EntityFormComponent, FormFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form()" (ngSubmit)="submit()">
      <div class="form-dialog-body">
        <app-entity-form [allowRandom]="isCreating()" (fillRandom)="fillRandom()" [config]="config" [form]="form()" [liftRequired]="liftRequired()" (jsonChange)="applyJson($event)" />
        @if (saveError(); as error) {
          <p-message severity="error" [text]="error" styleClass="full-width" />
        }
      </div>
      <app-form-footer [(liftRequired)]="liftRequired">
        <ng-container actions>
          <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="cancelled.emit()" />
          <p-button type="submit" [label]="isCreating() ? 'Create class' : 'Save changes'" icon="pi pi-check" [loading]="saving()" />
        </ng-container>
      </app-form-footer>
    </form>
  `,
})
export class SchoolClassFormComponent {
  private readonly store = inject(Store);
  private readonly engine = inject(FormEngineService);
  private readonly groupService = inject(GroupService);

  /** The class to edit; none creates one. */
  readonly schoolClass = input<EhrGroup | undefined>(undefined);
  readonly saved = output<EhrGroup | number>();
  readonly cancelled = output<void>();

  readonly config = SCHOOL_CLASS_FORM_CONFIG;
  readonly isCreating = computed(() => this.schoolClass() === undefined);
  readonly saving = signal(false);
  readonly liftRequired = signal(false);
  readonly saveError = signal<string | null>(null);

  private readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly form = linkedSignal<EhrGroup | undefined, FormGroup>({
    source: () => this.schoolClass(),
    computation: (group) => this.engine.build(this.config, toSchoolClass(group)),
  });

  constructor() {
    effect(() => {
      this.engine.reset(this.form(), this.config, toSchoolClass(this.schoolClass()));
    });
  }

  /** A random class: its school, grade, teacher and the current school year. */
  fillRandom(): void {
    this.engine.reset(this.form(), this.config, randomSchoolClass());
  }

  applyJson(value: Record<string, unknown>): void {
    this.engine.reset(this.form(), this.config, value as Partial<SchoolClass>);
  }

  submit(): void {
    if (this.form().invalid) {
      this.form().markAllAsTouched();
      return;
    }
    const existing = this.schoolClass();
    const group = toSchoolClassGroup(this.engine.toEntity<SchoolClass>(this.form(), this.config), existing);
    const tid = this.tenantId();
    const fid = this.facilityId();
    this.saving.set(true);
    this.saveError.set(null);
    const onError = (error: {error?: {message?: string} | string; message?: string}) => {
      this.saving.set(false);
      const body = error?.error;
      const reason = typeof body === 'string' ? body.trim() : body?.message;
      this.saveError.set(reason || error?.message || 'Could not save the class');
    };
    if (existing?.id) {
      this.groupService.putGroup(tid, fid, group).subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.saved.emit(saved);
        },
        error: onError,
      });
      return;
    }
    this.groupService.postGroup(tid, fid, group).subscribe({
      next: (response) => {
        this.saving.set(false);
        this.saved.emit(Number(response.body));
      },
      error: onError,
    });
  }
}
