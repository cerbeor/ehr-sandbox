import {aGroup, aHumanName, aPatient, ComponentHarness, renderComponent} from '../../../testing';
import {EhrGroup} from '../../core/models';
import {GroupMembersComponent, MemberRow, memberRows} from './group-view';

describe('group-view', () => {
  const ada = aPatient({id: 4, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], identifiers: [{type: 'MR', value: 'MRN-4'}]});
  const grace = aPatient({id: 9, names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})], identifiers: []});
  const schoolClass: EhrGroup = aGroup({
    id: 5,
    patientList: [ada, grace],
    members: [
      {patientId: 4, periodStart: '2026-09-01', periodEnd: '2027-06-15'},
      {patientId: 9, inactive: true, exitReason: '01909'},
    ],
  });

  it("gives each member row its membership, enrollment period and status", () => {
    const [adaRow, graceRow] = memberRows(schoolClass);

    expect(adaRow.member?.patientId).toBe(4);
    expect(adaRow.enrolled).toEqual(new Date(2026, 8, 1));
    expect(adaRow.enrolledTo).toEqual(new Date(2027, 5, 15));
    expect(adaRow.status).toBe('');
    expect(graceRow.status).toBe('Transferred to a public school in a different state');
    expect(graceRow.searchText).toContain('Transferred to a public school in a different state');
    expect(memberRows(aGroup({patientList: [ada], members: [{patientId: 4, inactive: true}]}))[0].status).toBe('Inactive');
    expect(memberRows(aGroup({patientList: [ada]}))[0].member).toBeUndefined();
  });

  describe('GroupMembersComponent', () => {
    async function render(kind: 'group' | 'schoolClass', openable = true): Promise<ComponentHarness<GroupMembersComponent>> {
      return renderComponent(GroupMembersComponent, {inputs: {members: memberRows(schoolClass), kind, openable}});
    }

    function toolLabels(h: ComponentHarness<GroupMembersComponent>): string[] {
      return h.queryAll<HTMLButtonElement>('sui-record-tools button').map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '');
    }

    function openRow(h: ComponentHarness<GroupMembersComponent>, name: string): void {
      h.queryAll<HTMLTableRowElement>('tbody tr').find((tr) => tr.textContent?.includes(name))!.click();
      h.detectChanges();
    }

    function tool(h: ComponentHarness<GroupMembersComponent>, label: string): HTMLButtonElement {
      return h.queryAll<HTMLButtonElement>('sui-record-tools button').find((b) => b.textContent?.trim() === label)!;
    }

    it("shows a school class's enrollments, without inline buttons", async () => {
      const h = await render('schoolClass');

      expect(h.queryAll<HTMLElement>('th').map((th) => th.textContent?.trim()).filter(Boolean)).toEqual(['MRN', 'Name', 'Enrolled', 'Status']);
      expect(h.text('tbody')).toContain('Sep 1, 2026 – Jun 15, 2027');
      expect(h.text('tbody')).toContain('Transferred to a public school in a different state');
      expect(h.query('tbody button[aria-label^="Remove"]')).toBeNull();
    });

    it("opens a student's row on their tools, each emitting the student", async () => {
      const h = await render('schoolClass');
      const emitted: string[] = [];
      h.component.open.subscribe((row) => emitted.push(`open ${row.id}`));
      h.component.message.subscribe((row) => emitted.push(`message ${row.id}`));
      h.component.edit.subscribe((row) => emitted.push(`edit ${row.id}`));
      h.component.remove.subscribe((row: MemberRow) => emitted.push(`remove ${row.id}`));

      openRow(h, 'Grace Hopper');
      h.query<HTMLButtonElement>('sui-record-tools button[aria-label="Open patient"]')!.click();
      for (const label of ['Message', 'Edit enrollment', 'Remove']) tool(h, label).click();

      expect(emitted).toEqual(['open 9', 'message 9', 'edit 9', 'remove 9']);
    });

    it("keeps a plain group's members to their MRN and name, without enrollment or inline buttons", async () => {
      const h = await render('group');

      expect(h.queryAll<HTMLElement>('th').map((th) => th.textContent?.trim()).filter(Boolean)).toEqual(['MRN', 'Name']);
      expect(h.query('tbody button[aria-label^="Remove"]')).toBeNull();
      expect(h.query('sui-record-tools')).toBeNull();
    });

    it("opens a group member's row on Open patient and Remove, each emitting the member", async () => {
      const h = await render('group');
      const emitted: string[] = [];
      h.component.open.subscribe((row) => emitted.push(`open ${row.id}`));
      h.component.remove.subscribe((row: MemberRow) => emitted.push(`remove ${row.id}`));

      openRow(h, 'Grace Hopper');
      expect(h.queryAll('sui-record-tools').length).toBe(1);
      expect(tool(h, 'Message')).toBeUndefined();
      h.query<HTMLButtonElement>('sui-record-tools button[aria-label="Open patient"]')!.click();
      tool(h, 'Remove').click();

      expect(emitted).toEqual(['open 9', 'remove 9']);
    });

    for (const kind of ['group', 'schoolClass'] as const) {
      it(`leaves Open patient out of a ${kind}'s rows when the host is not openable`, async () => {
        const h = await render(kind, false);
        openRow(h, 'Grace Hopper');

        expect(toolLabels(h)).not.toContain('Open patient');
        expect(tool(h, 'Remove')).toBeDefined();
      });
    }
  });
});
