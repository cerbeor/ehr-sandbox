import {renderComponent} from '../../../../testing';
import {Revision} from '../../../core/models';
import {HistoryTableComponent} from './history-table.component';

describe('HistoryTableComponent', () => {
  it("searches the whole revision, not only its author and type", async () => {
    const revision = {
      revisionNumber: 7,
      revisionInstant: '2026-08-09T10:00:00Z',
      metadata: {revisionType: 'UPDATE', delegate: {user: 'grace', immunizationRegistryId: 'iis-2'}},
      entity: {nameFirst: 'Ada'},
    } as unknown as Revision<unknown>;
    const h = await renderComponent(HistoryTableComponent, {inputs: {revisions: [revision]}});

    const row = h.component.rows()[0];
    expect(row.searchText).toContain('grace');
    expect(row.searchText).toContain('iis-2');
    expect(row.searchText).toContain('Ada');
    expect(row.searchText).toContain('2026-08-09');
  });
});
