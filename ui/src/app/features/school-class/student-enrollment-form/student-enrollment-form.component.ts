import {ChangeDetectionStrategy, Component, effect, inject, input, linkedSignal, output, signal} from '@angular/core';
import {FormGroup, ReactiveFormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {EhrGroup, GroupMember} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {EntityFormComponent} from '../../../shared/forms/entity-form.component';
import {FormEngineService} from '../../../shared/forms/form-engine.service';
import {FormFooterComponent} from '../../../shared/forms/form-footer.component';
import {StudentEnrollment, toGroupMember, toStudentEnrollment} from '../school-class.model';
import {STUDENT_ENROLLMENT_FORM_CONFIG} from './student-enrollment-form.config';

/**
 * A student's enrollment in a school class: its period, the grade period,
 * the student's own school year and an exit reason, saved through
 * `PUT …/groups/:g/$enrollment?patientId=`.
 */
@Component({
  selector: 'app-student-enrollment-form',
  standalone: true,
  imports: [ReactiveFormsModule, ButtonModule, MessageModule, EntityFormComponent, FormFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form()" (ngSubmit)="submit()">
      <div class="form-dialog-body">
        <app-entity-form [config]="config" [form]="form()" [liftRequired]="liftRequired()" (jsonChange)="applyJson($event)" />
        @if (saveError(); as error) {
          <p-message severity="error" [text]="error" styleClass="full-width" />
        }
      </div>
      <app-form-footer [(liftRequired)]="liftRequired">
        <ng-container actions>
          <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="cancelled.emit()" />
          <p-button type="submit" label="Save enrollment" icon="pi pi-check" [loading]="saving()" />
        </ng-container>
      </app-form-footer>
    </form>
  `,
})
export class StudentEnrollmentFormComponent {
  private readonly store = inject(Store);
  private readonly engine = inject(FormEngineService);
  private readonly groupService = inject(GroupService);

  readonly groupId = input.required<number>();
  readonly patientId = input.required<number>();
  /** The student's membership as it is; none for a member the group does not list yet. */
  readonly member = input<GroupMember | undefined>(undefined);
  /** The class as saved. */
  readonly saved = output<EhrGroup>();
  readonly cancelled = output<void>();

  readonly config = STUDENT_ENROLLMENT_FORM_CONFIG;
  readonly saving = signal(false);
  readonly liftRequired = signal(false);
  readonly saveError = signal<string | null>(null);

  private readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);

  readonly form = linkedSignal<GroupMember | undefined, FormGroup>({
    source: () => this.member(),
    computation: (member) => this.engine.build(this.config, toStudentEnrollment(member)),
  });

  constructor() {
    effect(() => {
      this.engine.reset(this.form(), this.config, toStudentEnrollment(this.member()));
    });
  }

  applyJson(value: Record<string, unknown>): void {
    this.engine.reset(this.form(), this.config, value as Partial<StudentEnrollment>);
  }

  submit(): void {
    if (this.form().invalid) {
      this.form().markAllAsTouched();
      return;
    }
    const member = toGroupMember(this.engine.toEntity<StudentEnrollment>(this.form(), this.config));
    this.saving.set(true);
    this.saveError.set(null);
    this.groupService.putEnrollment(this.tenantId(), this.facilityId(), this.groupId(), this.patientId(), member).subscribe({
      next: (group) => {
        this.saving.set(false);
        this.saved.emit(group);
      },
      error: (error: {error?: {message?: string} | string; message?: string}) => {
        this.saving.set(false);
        const body = error?.error;
        const reason = typeof body === 'string' ? body.trim() : body?.message;
        this.saveError.set(reason || error?.message || 'Could not save the enrollment');
      },
    });
  }
}
