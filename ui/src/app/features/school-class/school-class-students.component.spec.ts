import {Router} from '@angular/router';
import {of} from 'rxjs';
import {aGroup, aHumanName, aPatient, ComponentHarness, renderComponent, resetFixtureIds} from '../../../testing';
import {SCHOOL_CLASS_CODE} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {MemberRow} from '../group/group-view';
import {SchoolClassStudentsComponent} from './school-class-students.component';

type Harness = ComponentHarness<SchoolClassStudentsComponent>;

describe('SchoolClassStudentsComponent', () => {
  const ada = aPatient({id: 31, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})]});
  const fifthGrade = aGroup({id: 11, name: '5th grade A', code: SCHOOL_CLASS_CODE, patientList: [ada], members: [{patientId: 31}]});

  let groupService: jasmine.SpyObj<GroupService>;

  async function render(): Promise<Harness> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['getSchoolClassMessage', 'putEnrollment']);
    groupService.getSchoolClassMessage.and.returnValue(of('MSH|message'));
    return renderComponent(SchoolClassStudentsComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {tenantId: 1, facilityId: 2, schoolClass: fifthGrade},
    });
  }

  function openStudent(h: Harness, name: string): void {
    h.queryAll<HTMLTableRowElement>('tbody tr').find((tr) => tr.textContent?.includes(name))!.click();
    h.detectChanges();
  }

  function tool(h: Harness, label: string): HTMLButtonElement {
    return h.queryAll<HTMLButtonElement>('sui-record-tools button').find((b) => (b.textContent?.trim() || b.getAttribute('aria-label')) === label)!;
  }

  it("lists the class's students, and hands Add student and Remove to the page", async () => {
    const h = await render();
    let added = false;
    let removed: MemberRow | undefined;
    h.component.add.subscribe(() => (added = true));
    h.component.remove.subscribe((row) => (removed = row));

    expect(h.text('tbody')).toContain('Ada Lovelace');
    h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.includes('Add student'))!.click();
    openStudent(h, 'Ada Lovelace');
    tool(h, 'Remove').click();

    expect(added).toBeTrue();
    expect(removed?.id).toBe(31);
  });

  it("edits a student's enrollment, then shows the class as saved", async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openStudent(h, 'Ada Lovelace');
    tool(h, 'Edit enrollment').click();
    h.detectChanges();

    expect(h.component.enrolling()?.id).toBe(31);
    expect(document.body.querySelector('app-student-enrollment-form')).not.toBeNull();
    expect(document.body.querySelector('.p-dialog-title')?.textContent).toContain('Enrollment of Ada Lovelace');

    const saved = aGroup({id: 11, code: SCHOOL_CLASS_CODE, patientList: [ada], members: [{patientId: 31, exitReason: '01908'}]});
    h.component.onEnrollmentSaved(saved);

    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: saved}));
    expect(h.component.enrolling()).toBeNull();
  });

  it("opens a student's patient dashboard from their row's Open patient tool", async () => {
    const h = await render();
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);

    openStudent(h, 'Ada Lovelace');
    tool(h, 'Open patient').click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'patients', 31]);
  });

  it("opens a student's school class message in a dialog from their row's Message tool", async () => {
    const h = await render();

    openStudent(h, 'Ada Lovelace');
    tool(h, 'Message').click();
    h.detectChanges();

    expect(h.component.messaging()?.id).toBe(31);
    expect(h.component.messagingContext()).toEqual({tenantId: 1, facilityId: 2, patientId: 31});
    expect(document.body.querySelector('.p-dialog-title')?.textContent).toContain('School class message – Ada Lovelace');
    expect(document.body.querySelector('.messaging-dialog app-message-composer')).not.toBeNull();
    expect(groupService.getSchoolClassMessage.calls.mostRecent().args).toEqual([1, 2, 31, 11]);
  });
});
