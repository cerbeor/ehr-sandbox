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
    async function render(kind: 'group' | 'schoolClass'): Promise<ComponentHarness<GroupMembersComponent>> {
      return renderComponent(GroupMembersComponent, {inputs: {members: memberRows(schoolClass), kind}});
    }

    it("shows a school class's enrollments, and edits one", async () => {
      const h = await render('schoolClass');
      let edited: MemberRow | undefined;
      h.component.edit.subscribe((row) => (edited = row));

      expect(h.queryAll<HTMLElement>('th').map((th) => th.textContent?.trim())).toEqual(['MRN', 'Name', 'Enrolled', 'Status', '']);
      expect(h.text('tbody')).toContain('Sep 1, 2026 – Jun 15, 2027');
      expect(h.text('tbody')).toContain('Transferred to a public school in a different state');
      h.query<HTMLButtonElement>('button[aria-label="Edit the enrollment of Grace Hopper"]')!.click();

      expect(edited?.id).toBe(9);
    });

    it("keeps a plain group's members to their MRN and name, without enrollment", async () => {
      const h = await render('group');

      expect(h.queryAll<HTMLElement>('th').map((th) => th.textContent?.trim())).toEqual(['MRN', 'Name', '']);
      expect(h.query('button[aria-label^="Edit the enrollment"]')).toBeNull();
    });
  });
});
