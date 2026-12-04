import {ChangeDetectionStrategy, Component, input, output} from '@angular/core';
import {TagModule} from 'primeng/tag';

/**
 * A record's issue count in a table cell: a button that asks for those issues
 * (the host opens an IssuesDialogComponent). Its click stays off the row, so
 * the row is not selected too. No issues: a muted dash.
 */
@Component({
  selector: 'app-issues-badge',
  standalone: true,
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (count() > 0) {
      <button
        type="button"
        class="issues-badge"
        [attr.aria-label]="'Show the ' + count() + (count() === 1 ? ' issue' : ' issues')"
        [title]="'Show ' + (count() === 1 ? 'this issue' : 'these issues')"
        (click)="$event.stopPropagation(); open.emit()"
      >
        <p-tag [value]="'' + count()" severity="warn" [rounded]="true" icon="pi pi-exclamation-triangle" />
      </button>
    } @else {
      <span class="muted">—</span>
    }
  `,
  styles: `
    .issues-badge {
      display: inline-flex;
      padding: 0;
      border: 0;
      border-radius: 999px;
      background: none;
      cursor: pointer;
    }
    .issues-badge:hover { filter: brightness(0.95); }
    .issues-badge:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 2px; }
    .muted { color: var(--app-text-muted); }
  `,
})
export class IssuesBadgeComponent {
  readonly count = input(0);
  readonly open = output<void>();
}
