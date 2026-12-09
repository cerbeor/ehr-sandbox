import {of, throwError} from 'rxjs';
import {aGroup, ComponentHarness, renderComponent} from '../../../../testing';
import {EhrGroup, GroupMember} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {StudentEnrollmentFormComponent} from './student-enrollment-form.component';

describe('StudentEnrollmentFormComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(
    member?: GroupMember,
    extra: {adding?: boolean; groupId?: number} = {},
  ): Promise<ComponentHarness<StudentEnrollmentFormComponent>> {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['putEnrollment', 'addMember']);
    return renderComponent(StudentEnrollmentFormComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {groupId: 5, patientId: 9, member, ...extra},
    });
  }

  it('adds the student to the class, then saves their new membership', async () => {
    const h = await render({periodStart: '2026-09-01', periodEnd: '2027-06-15'}, {adding: true});
    const saved = aGroup({id: 5});
    groupService.addMember.and.returnValue(of(aGroup({id: 5})));
    groupService.putEnrollment.and.returnValue(of(saved));
    let answered: EhrGroup | undefined;
    h.component.saved.subscribe((group) => (answered = group));

    expect(h.text('app-form-footer')).toContain('Add to class');
    h.component.submit();

    expect(groupService.addMember).toHaveBeenCalledWith(1, 2, 5, 9);
    const member = groupService.putEnrollment.calls.mostRecent().args[4];
    expect(member.periodStart).toEqual(new Date(2026, 8, 1));
    expect(member.periodEnd).toEqual(new Date(2027, 5, 15));
    expect(answered).toBe(saved);
  });

  it('says so when the student cannot be added, saving nothing more', async () => {
    const h = await render(undefined, {adding: true});
    groupService.addMember.and.returnValue(throwError(() => ({})));

    h.component.submit();

    expect(groupService.putEnrollment).not.toHaveBeenCalled();
    expect(h.component.saveError()).toBe('Could not add the student');
  });

  it('cannot be submitted before a class is picked', async () => {
    const h = await render(undefined, {adding: true, groupId: -1});

    expect(h.query<HTMLButtonElement>('button[type=submit]')?.disabled).toBeTrue();
  });

  it('asks for the enrollment, the grade period, the school year and an exit', async () => {
    const h = await render({patientId: 9, periodStart: '2026-09-01', exitReason: '01908'});

    expect(h.queryAll<HTMLElement>('app-form-card h3').map((e) => e.textContent?.trim())).toEqual([
      'Enrollment',
      'Grade period',
      "Student's school year",
      'Exit',
    ]);
    expect(h.component.form().get('enrolledFrom')?.value).toEqual(new Date(2026, 8, 1));
    expect(h.component.form().get('exitReason')?.value).toBe('01908');
    expect(h.text('app-form-footer')).toContain('Save enrollment');
  });

  it("saves the enrollment for the student, and answers the class as saved", async () => {
    const h = await render();
    const saved = aGroup({id: 5});
    groupService.putEnrollment.and.returnValue(of(saved));
    let answered: EhrGroup | undefined;
    h.component.saved.subscribe((group) => (answered = group));
    h.component.form().patchValue({enrolledTo: new Date(2027, 0, 31), exitReason: '01909'});

    h.component.submit();

    const [tenantId, facilityId, groupId, patientId, member] = groupService.putEnrollment.calls.mostRecent().args;
    expect([tenantId, facilityId, groupId, patientId]).toEqual([1, 2, 5, 9]);
    expect(member.periodEnd).toEqual(new Date(2027, 0, 31));
    expect(member.periodStart).toBeUndefined();
    expect(member.exitReason).toBe('01909');
    expect(answered).toBe(saved);
    expect(h.component.saving()).toBeFalse();
  });

  it("shows the backend's reason when saving fails", async () => {
    const h = await render({patientId: 9});
    groupService.putEnrollment.and.returnValue(throwError(() => ({error: 'Not a member of the group'})));

    h.component.submit();
    h.detectChanges();

    expect(h.component.saveError()).toBe('Not a member of the group');
    expect(h.text('p-message')).toContain('Not a member of the group');
  });

  it('cancels', async () => {
    const h = await render();
    let cancelled = false;
    h.component.cancelled.subscribe(() => (cancelled = true));

    h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === 'Cancel')!.click();

    expect(cancelled).toBeTrue();
  });
});
