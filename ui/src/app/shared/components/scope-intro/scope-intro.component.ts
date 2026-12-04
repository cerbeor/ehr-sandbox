import {ChangeDetectionStrategy, Component, computed, input, linkedSignal} from '@angular/core';
import {ButtonModule} from 'primeng/button';

/** The level of the data hierarchy a page is about; each has its own colour. */
export type ScopeLevel = 'tenant' | 'facility' | 'patient' | 'group';

const LEVEL_LABELS: Record<ScopeLevel, string> = {
  tenant: 'Tenant level',
  facility: 'Facility level',
  patient: 'Patient level',
  group: 'Group',
};

export interface ScopeFact {
  label: string;
  value: string | number;
}

const STORAGE_PREFIX = 'ehr.scope-intro.';

/**
 * Explanation panel at the top of a page, tinted with its level's colour
 * (tenant: purple, facility: teal) so pages that share a layout still read
 * as different levels. The text is projected; `facts` are short counts.
 * Folding it keeps a "What is …?" button and is remembered per `storageKey`.
 *
 * ```html
 * <app-scope-intro level="tenant" storageKey="tenants" title="Tenants" icon="pi pi-building" question="What is a tenant?">
 *   A tenant is …
 * </app-scope-intro>
 * ```
 */
@Component({
  selector: 'app-scope-intro',
  imports: [ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {'[class]': "'scope-' + level()"},
  template: `
    @if (open()) {
      <section class="intro" [attr.aria-label]="title()">
        <span class="scope-badge"><i [class]="icon()"></i></span>
        <div class="text">
          <span class="eyebrow">{{ levelLabel() }}</span>
          <h2>{{ title() }}</h2>
          <p><ng-content /></p>
        </div>
        @if (facts().length) {
          <dl class="facts">
            @for (fact of facts(); track fact.label) {
              <div class="fact">
                <dt>{{ fact.label }}</dt>
                <dd>{{ fact.value }}</dd>
              </div>
            }
          </dl>
        }
        <p-button
          class="fold"
          icon="pi pi-angle-up"
          [rounded]="true"
          [text]="true"
          size="small"
          severity="secondary"
          ariaLabel="Hide this explanation"
          (onClick)="setOpen(false)"
        />
      </section>
    } @else {
      <button type="button" class="unfold" (click)="setOpen(true)">
        <i [class]="icon()"></i>
        {{ question() }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .intro {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 1rem 1.25rem;
      padding: 1rem 3rem 1rem 1rem;
      border: 1px solid var(--scope-border);
      border-left: 4px solid var(--scope-color);
      border-radius: 0.6rem;
      background: var(--scope-soft);
    }
    .text {
      flex: 1 1 22rem;
      min-width: 0;
    }
    .eyebrow {
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--scope-ink);
    }
    h2 {
      margin: 0.1rem 0 0.35rem;
      font-size: 1rem;
      font-weight: 650;
    }
    p {
      margin: 0;
      font-size: 0.85rem;
      line-height: 1.55;
      color: var(--app-text);
    }
    .facts {
      display: flex;
      gap: 0.75rem;
      margin: 0;
    }
    .fact {
      min-width: 5.5rem;
      padding: 0.5rem 0.75rem;
      border: 1px solid var(--scope-border);
      border-radius: 0.5rem;
      background: var(--app-surface);
    }
    dt {
      font-size: 0.72rem;
      color: var(--app-text-muted);
    }
    dd {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 650;
      color: var(--scope-ink);
    }
    .fold {
      position: absolute;
      top: 0.5rem;
      right: 0.5rem;
    }
    .unfold {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.3rem 0.75rem;
      border: 1px solid var(--scope-border);
      border-radius: 999px;
      background: var(--scope-soft);
      color: var(--scope-ink);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
    }
    .unfold:hover {
      border-color: var(--scope-color);
    }
  `,
})
export class ScopeIntroComponent {
  readonly level = input.required<ScopeLevel>();
  readonly title = input.required<string>();
  readonly icon = input('pi pi-info-circle');
  /** Label of the folded button, e.g. "What is a tenant?". */
  readonly question = input('About this page');
  readonly facts = input<ScopeFact[]>([]);
  /** Remembers the folded state; unset means it always starts open. */
  readonly storageKey = input<string | undefined>(undefined);

  readonly levelLabel = computed(() => LEVEL_LABELS[this.level()]);
  readonly open = linkedSignal(() => readFolded(this.storageKey()) !== true);

  setOpen(open: boolean): void {
    this.open.set(open);
    const key = this.storageKey();
    if (key) {
      try {
        window.localStorage.setItem(STORAGE_PREFIX + key, open ? 'open' : 'folded');
      } catch {
        // Storage blocked (private mode): the choice lasts for this page only.
      }
    }
  }
}

function readFolded(key: string | undefined): boolean {
  if (!key) {
    return false;
  }
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + key) === 'folded';
  } catch {
    return false;
  }
}
