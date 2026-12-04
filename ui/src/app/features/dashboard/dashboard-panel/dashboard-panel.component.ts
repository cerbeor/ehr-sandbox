import {ChangeDetectionStrategy, Component, input, viewChild, ViewContainerRef} from '@angular/core';
import {ProgressBarModule} from 'primeng/progressbar';
import {DataTableToolbarHost} from '@cerbeor/sandbox-ui/ui';

/**
 * Framed dashboard tile with a header, optional count and action slot. A data
 * table inside shows its toolbar (buttons and search box) in the header, at
 * the right, rather than above its rows: the panel is its DataTableToolbarHost.
 */
@Component({
  selector: 'app-dashboard-panel',
  standalone: true,
  imports: [ProgressBarModule],
  providers: [{provide: DataTableToolbarHost, useExisting: DashboardPanelComponent}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <header class="panel-header">
        <i [class]="icon()"></i>
        <h2>{{ title() }}</h2>
        @if (count() !== undefined) {
          <span class="panel-count">{{ count() }}</span>
        }
        <span class="panel-spacer"></span>
        <!-- The toolbars of the data tables inside (DataTableToolbarHost). -->
        <ng-container #tableToolbars />
        <ng-content select="[actions]" />
      </header>

      <div class="panel-progress">
        @if (loading()) {
          <p-progressbar mode="indeterminate" [style]="{ height: '2px' }" />
        }
      </div>

      <div class="panel-body">
        <ng-content />
      </div>
    </section>
  `,
  styleUrl: './dashboard-panel.component.scss',
})
export class DashboardPanelComponent extends DataTableToolbarHost {
  readonly title = input.required<string>();
  readonly icon = input('pi pi-circle');
  readonly count = input<number | undefined>(undefined);
  readonly loading = input(false);

  private readonly tableToolbars = viewChild.required('tableToolbars', {read: ViewContainerRef});

  /** The data tables inside show their toolbar here, in the header at the right. */
  toolbarContainer(): ViewContainerRef {
    return this.tableToolbars();
  }
}
