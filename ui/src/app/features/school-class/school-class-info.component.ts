import {ChangeDetectionStrategy, Component, computed, input} from '@angular/core';
import {EhrGroup} from '../../core/models';
import {gradeLabel, kindLabel, schoolYearLabel, toSchoolClass} from './school-class.model';

/** A school class's details: the school, the class, its year and identifiers. */
@Component({
  selector: 'app-school-class-info',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = schoolClass();
    <dl class="details">
      <div class="detail"><dt>Name</dt><dd>{{ c.name || '—' }}</dd></div>
      <div class="detail"><dt>Kind</dt><dd>{{ kind() || '—' }}</dd></div>
      <div class="detail"><dt>School</dt><dd>{{ c.schoolName || '—' }}</dd></div>
      <div class="detail"><dt>School identifier</dt><dd>{{ c.schoolId || '—' }}</dd></div>
      <div class="detail"><dt>Grade</dt><dd>{{ grade() || '—' }}</dd></div>
      <div class="detail"><dt>School year</dt><dd>{{ year() || '—' }}</dd></div>
      <div class="detail"><dt>Section</dt><dd>{{ c.section || '—' }}</dd></div>
      <div class="detail"><dt>Teacher</dt><dd>{{ c.teacher || '—' }}</dd></div>
      @if (c.description) {
        <div class="detail detail--full"><dt>Description</dt><dd>{{ c.description }}</dd></div>
      }
      @if (c.identifiers?.length) {
        <div class="detail detail--full">
          <dt>Identifiers</dt>
          <dd>
            @for (id of c.identifiers; track $index) {
              <span class="identifier">{{ id.type ?? '' }} {{ id.value ?? '' }} <span class="muted">{{ id.system ?? '' }}</span></span>
            }
          </dd>
        </div>
      }
    </dl>
  `,
  styles: `
    .details { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem 1rem; margin: 0; padding: 1rem; }
    .detail { display: flex; flex-direction: column; gap: 2px; }
    .detail--full { grid-column: 1 / -1; }
    .detail dt { font-size: 0.72rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--app-text-muted); }
    .detail dd { margin: 0; font-size: 0.88rem; }
    .identifier { display: inline-flex; gap: 0.35rem; font-size: 0.85rem; }
    .muted { color: var(--app-text-muted); }
    @media (max-width: 992px) { .details { grid-template-columns: 1fr; } }
  `,
})
export class SchoolClassInfoComponent {
  readonly group = input.required<EhrGroup>();
  readonly schoolClass = computed(() => toSchoolClass(this.group()));
  readonly kind = computed(() => kindLabel(this.schoolClass()));
  readonly grade = computed(() => gradeLabel(this.schoolClass().grade));
  readonly year = computed(() => schoolYearLabel(this.schoolClass().yearStart, this.schoolClass().yearEnd));
}
