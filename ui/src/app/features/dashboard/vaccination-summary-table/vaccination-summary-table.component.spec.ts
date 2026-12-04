import {aVaccinationEvent, renderComponent, resetFixtureIds} from '../../../../testing';
import {initialState as codeMapsInitial} from '../../../core/store/code-maps/code-maps.reducer';
import {VaccinationSummaryTableComponent} from './vaccination-summary-table.component';

describe('VaccinationSummaryTableComponent', () => {
  beforeEach(() => resetFixtureIds());

  it('flattens every column so each sorts on the value displayed', async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {
        vaccinations: [
          aVaccinationEvent({
            id: 4,
            vaccine: {
              administeredDate: '2024-06-01' as unknown as Date,
              vaccineCvxCode: '08',
              lotNumber: 'LOT-123',
              completionStatus: 'CP',
            },
            feedbacksCount: 2,
          }),
        ],
        canEdit: true,
      },
    });

    const [row] = h.component.rows();

    expect(row.cvx).toBe('08');
    expect(row.lot).toBe('LOT-123');
    expect(row.status).toBe('CP');
    expect(row.issues).toBe(2);
    // Date-only values must not drift to the previous day.
    expect(row.administeredDate?.getDate()).toBe(1);
  });

  it('searches the whole record, its CVX name and the date as shown, as the old UI did', async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {
        vaccinations: [
          aVaccinationEvent({
            id: 1,
            vaccine: {administeredDate: '2026-08-09' as never, vaccineCvxCode: '140', lotNumber: 'LOT-A', bodySite: 'LA'},
          }),
          aVaccinationEvent({id: 2, vaccine: {administeredDate: '2025-08-03' as never, vaccineCvxCode: '08', lotNumber: 'LOT-B'}}),
        ],
        canEdit: true,
      },
      state: {
        codeMaps: {
          ...codeMapsInitial,
          codeBaseMap: {VACCINATION_CVX_CODE: {'140': {value: '140', label: 'Influenza, seasonal, injectable'}}},
        },
      },
    });
    const search = h.query<HTMLInputElement>('input[type="search"]')!;
    expect(search.placeholder).toBe('Search immunizations');
    const visibleRows = () => h.queryAll<HTMLElement>('tbody tr').length;

    const cases = [
      ['Aug 9, 2026', 1],
      ['2025-08-03', 1],
      ['lot-b', 1],
      // Not shown in the table, but in the record (body site), as the old UI searched.
      ['LA', 1],
      // The CVX name, from the code maps.
      ['INFLUENZA', 1],
      // A key is not a value: "lotNumber" is in every record but matches none.
      ['lotNumber', 0],
      ['Aug', 2],
    ] as const;
    for (const [text, count] of cases) {
      search.value = text;
      search.dispatchEvent(new Event('input'));
      // PrimeNG filters after its 300 ms filterDelay.
      await new Promise((resolve) => setTimeout(resolve, 350));
      h.detectChanges();
      expect(visibleRows()).withContext(text).toBe(count === 0 ? 1 : count);
      if (count === 0) expect(h.text('tbody')).toContain('No match for this search.');
    }
  });

  it('declares a sortable field for every visible column', async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {vaccinations: [aVaccinationEvent({id: 1})], canEdit: true},
    });

    const headers = h.queryAll<HTMLElement>('thead th');
    // PrimeNG marks a pSortableColumn header with this class and aria-sort.
    const sortable = h.queryAll<HTMLElement>('thead th.p-datatable-sortable-column');

    expect(sortable.length).toBe(headers.length - 1);
    expect(sortable.every((th) => th.hasAttribute('aria-sort'))).toBeTrue();
    expect(h.component.columns.map((column) => column.field)).toEqual([
      'administeredDate',
      'cvx',
      'lot',
      'status',
      'issues',
    ]);
  });

  it('withdraws populate once the patient has immunizations', async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {vaccinations: [aVaccinationEvent({id: 1})], canEdit: true},
    });

    expect(h.component.canPopulate()).toBeFalse();
    expect(h.component.populateTooltip()).toContain('no immunizations');
  });

  it('emits a tool request carrying the row it came from', async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {vaccinations: [aVaccinationEvent({id: 11})], canEdit: true},
    });
    const requests: string[] = [];
    h.component.toolSelect.subscribe((request) =>
      requests.push(`${request.action}:${request.vaccination.id}`),
    );

    h.queryAll<HTMLButtonElement>('button[aria-label="Toggle actions"]')[0]?.click();
    h.detectChanges();
    h.queryAll<HTMLButtonElement>('sui-record-tools button')
      .find((b) => b.getAttribute('aria-label') === 'HL7v2')
      ?.click();

    expect(requests).toEqual(['hl7:11']);
  });

  it("opens an immunization's issues from their count", async () => {
    const h = await renderComponent(VaccinationSummaryTableComponent, {
      inputs: {vaccinations: [aVaccinationEvent({id: 11, feedbacksCount: 2, vaccine: {vaccineCvxCode: '140'}})]},
    });

    h.click('button.issues-badge');

    expect(h.component.issuesTarget()).toEqual({label: 'Immunization CVX 140', vaccinationId: 11});
  });
});
