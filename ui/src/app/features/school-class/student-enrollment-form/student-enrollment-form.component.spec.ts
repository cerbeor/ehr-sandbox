import {of, throwError} from 'rxjs';
import {aGroup, ComponentHarness, renderComponent} from '../../../../testing';
import {EhrGroup, GroupMember} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {StudentEnrollmentFormComponent} from './student-enrollment-form.component';

describe('StudentEnrollmentFormComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(member?: GroupMember): Promise<ComponentHarness<StudentEnrollmentFormComponent>> {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['putEnrollment']);
    return renderComponent(StudentEnrollmentFormComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {groupId: 5, patientId: 9, member},
    });
  }

  it('asks for the enrollment, the grade period, the school year and an exit', async () => {
    const h = await render({patientId: 9, periodStart: '2026-09-01', exitReason: 'moved'});

    expect(h.queryAll<HTMLElement>('app-form-card h3').map((e) => e.textContent?.trim())).toEqual([
      'Enrollment',
      'Grade period',
      "Student's school year",
      'Exit',
    ]);
    expect(h.component.form().get('enrolledFrom')?.value).toEqual(new Date(2026, 8, 1));
    expect(h.component.form().get('exitReason')?.value).toBe('moved');
    expect(h.text('app-form-footer')).toContain('Save enrollment');
  });

  it("saves the enrollment for the student, and answers the class as saved", async () => {
    const h = await render();
    const saved = aGroup({id: 5});
    groupService.putEnrollment.and.returnValue(of(saved));
    let answered: EhrGroup | undefined;
    h.component.saved.subscribe((group) => (answered = group));
    h.component.form().patchValue({enrolledTo: new Date(2027, 0, 31), exitReason: 'transferred'});

    h.component.submit();

    const [tenantId, facilityId, groupId, patientId, member] = groupService.putEnrollment.calls.mostRecent().args;
    expect([tenantId, facilityId, groupId, patientId]).toEqual([1, 2, 5, 9]);
    expect(member.periodEnd).toEqual(new Date(2027, 0, 31));
    expect(member.periodStart).toBeUndefined();
    expect(member.exitReason).toBe('transferred');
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
