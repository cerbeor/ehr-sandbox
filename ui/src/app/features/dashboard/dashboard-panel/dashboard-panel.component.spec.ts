import {Component, signal} from '@angular/core';
import {DataColumn, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {renderComponent} from '../../../../testing/component.harness';
import {DashboardPanelComponent} from './dashboard-panel.component';

@Component({
  imports: [DashboardPanelComponent, DataTableComponent],
  template: `
    <app-dashboard-panel title="Things" icon="pi pi-box" [count]="2">
      <button actions class="refresh">Refresh</button>
      @if (shown()) {
        <sui-data-table [rows]="rows" [columns]="columns" [searchFields]="['name']" searchPlaceholder="Search things">
          <button toolbar class="new">New</button>
        </sui-data-table>
      }
    </app-dashboard-panel>
  `,
})
class PanelWithTable {
  readonly columns: DataColumn[] = [{field: 'name', header: 'Name'}];
  readonly rows = [
    {id: 1, name: 'Alpha'},
    {id: 2, name: 'Beta'},
  ];
  readonly shown = signal(true);
}

describe('DashboardPanelComponent', () => {
  it("puts a table's buttons and search box in its header, at the right, before its own actions", async () => {
    const h = await renderComponent(PanelWithTable);
    h.detectChanges();

    const header = h.query<HTMLElement>('.panel-header')!;
    const order = [...header.querySelectorAll('h2, .panel-spacer, .new, input[type="search"], .refresh')].map(
      (el) => el.className.split(' ').find((c) => ['panel-spacer', 'new', 'refresh'].includes(c)) ?? el.tagName,
    );
    expect(order).toEqual(['H2', 'panel-spacer', 'new', 'INPUT', 'refresh']);
    expect(h.query('.panel-body .table-toolbar')).toBeNull();
    expect(h.queryAll('.panel-body tbody tr').length).toBe(2);
  });

  it('gives no button focus when the page loads', async () => {
    const h = await renderComponent(PanelWithTable);
    h.detectChanges();

    expect(h.query('.panel-header .new')?.hasAttribute('autofocus')).toBeFalse();
  });

  it('drops the toolbar from its header when the table goes away', async () => {
    const h = await renderComponent(PanelWithTable);
    h.detectChanges();
    h.component.shown.set(false);
    h.detectChanges();

    expect(h.query('.panel-header .table-toolbar')).toBeNull();
    expect(h.query('.panel-header .refresh')).not.toBeNull();
  });
});
