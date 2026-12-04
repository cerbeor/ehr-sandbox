import {ChangeDetectionStrategy, Component, input} from '@angular/core';
import {TooltipModule} from 'primeng/tooltip';

/** A state's colour role: the fixed status palette, or a neutral grey for states that are not a verdict. */
export type SegmentTone = 'good' | 'warning' | 'serious' | 'critical' | 'neutral' | 'faint';

export interface SummarySegment {
  key: string;
  label: string;
  icon: string;
  tone: SegmentTone;
  count: number;
}

export interface SummaryBar {
  title: string;
  /** What the counts are, for the tooltips ("messages", "issues"). */
  unit: string;
  total: number;
  segments: SummarySegment[];
}

/** A bar from its parts: the total counts them all, the bar shows only those with a count. */
export function summaryBar(title: string, unit: string, segments: SummarySegment[]): SummaryBar {
  return {
    title,
    unit,
    total: segments.reduce((total, s) => total + s.count, 0),
    segments: segments.filter((s) => s.count > 0),
  };
}

/** Issues by severity, in the status colours for errors and warnings, greys for the rest. */
export function issuesBar(counts: {errors: number; warnings: number; notices: number; infos: number; other?: number}): SummaryBar {
  return summaryBar('Issues', 'issues', [
    {key: 'errors', label: 'Errors', icon: 'pi pi-times-circle', tone: 'critical', count: counts.errors},
    {key: 'warnings', label: 'Warnings', icon: 'pi pi-exclamation-triangle', tone: 'warning', count: counts.warnings},
    {key: 'notices', label: 'Notices', icon: 'pi pi-info-circle', tone: 'neutral', count: counts.notices},
    {key: 'infos', label: 'Informational', icon: 'pi pi-info', tone: 'faint', count: counts.infos},
    {key: 'other', label: 'Other', icon: 'pi pi-question-circle', tone: 'faint', count: counts.other ?? 0},
  ]);
}

/**
 * Counts split into parts, as segmented bars (the old UI's pie charts): each
 * part a block sized by its share, its count on it where it fits, and a legend
 * that names it with an icon (colour never alone). The table under it is the
 * table view. Bars with nothing to count are left out.
 */
@Component({
  selector: 'app-summary-bars',
  standalone: true,
  imports: [TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (bar of bars(); track bar.title) {
      @if (bar.total > 0) {
        <div class="summary-bar">
          <div class="bar-head">
            <span class="bar-title">{{ bar.title }}</span>
            <span class="bar-total">{{ bar.total }}</span>
          </div>
          <div class="segments" role="img" [attr.aria-label]="ariaLabel(bar)">
            @for (segment of bar.segments; track segment.key) {
              <span
                [class]="'segment tone-' + segment.tone"
                [style.flex-grow]="segment.count"
                [pTooltip]="segment.label + ': ' + segment.count + ' of ' + bar.total + ' ' + bar.unit"
                tooltipPosition="top"
              >
                @if (segment.count / bar.total >= 0.1) {
                  {{ segment.count }}
                }
              </span>
            }
          </div>
          <ul class="legend">
            @for (segment of bar.segments; track segment.key) {
              <li>
                <i [class]="segment.icon + ' legend-icon tone-' + segment.tone" aria-hidden="true"></i>
                {{ segment.label }} <span class="legend-count">{{ segment.count }}</span>
              </li>
            }
          </ul>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem 1rem;
      padding: 0.6rem 0.75rem 0.5rem;
      border-bottom: 1px solid var(--app-border);
      /* The fixed status palette (same in both schemes); greys for what is not a verdict. */
      --status-good: #0aac23;
      --status-warning: #fbb315;
      --status-serious: #f18a59;
      --status-critical: #dc3c3d;
      --status-neutral: var(--p-surface-500);
      --status-faint: var(--p-surface-300);
    }
    .summary-bar { min-width: 0; }
    .summary-bar:only-child { grid-column: 1 / -1; }
    .bar-head { display: flex; align-items: baseline; gap: 0.4rem; margin-bottom: 0.3rem; }
    .bar-title { font-size: 0.75rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--app-text-muted); }
    .bar-total { font-size: 0.75rem; color: var(--app-text-muted); }
    .segments { display: flex; gap: 2px; height: 1.25rem; }
    .segment {
      flex-basis: 0;
      min-width: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.7rem;
      font-weight: 650;
      color: #ffffff;
      overflow: hidden;
    }
    .segment:first-child { border-radius: 4px 0 0 4px; }
    .segment:last-child { border-radius: 0 4px 4px 0; }
    .segment:only-child { border-radius: 4px; }
    .segment.tone-warning, .segment.tone-faint { color: #0b0b0b; }
    .segment.tone-good { background: var(--status-good); }
    .segment.tone-warning { background: var(--status-warning); }
    .segment.tone-serious { background: var(--status-serious); }
    .segment.tone-critical { background: var(--status-critical); }
    .segment.tone-neutral { background: var(--status-neutral); }
    .segment.tone-faint { background: var(--status-faint); }
    .legend { display: flex; flex-wrap: wrap; gap: 0.15rem 0.75rem; margin: 0.35rem 0 0; padding: 0; list-style: none; font-size: 0.75rem; }
    .legend li { display: inline-flex; align-items: center; gap: 0.3rem; }
    .legend-icon { font-size: 0.75rem; }
    .legend-icon.tone-good { color: var(--status-good); }
    .legend-icon.tone-warning { color: var(--status-warning); }
    .legend-icon.tone-serious { color: var(--status-serious); }
    .legend-icon.tone-critical { color: var(--status-critical); }
    .legend-icon.tone-neutral { color: var(--status-neutral); }
    .legend-icon.tone-faint { color: var(--status-faint); }
    .legend-count { font-weight: 650; }
    @container dashboard-panel (max-width: 26rem) {
      :host { grid-template-columns: 1fr; }
    }
  `,
})
export class SummaryBarsComponent {
  readonly bars = input.required<SummaryBar[]>();

  ariaLabel(bar: SummaryBar): string {
    return `${bar.title}: ` + bar.segments.map((s) => `${s.count} ${s.label.toLowerCase()}`).join(', ');
  }
}
