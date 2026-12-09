import {Router} from '@angular/router';
import {MockStore} from '@ngrx/store/testing';
import {MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aGroup, aHumanName, aPatient, appStateFactory, ComponentHarness, renderComponent, resetFixtureIds} from '../../../testing';
import {SCHOOL_CLASS_CODE} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {GroupActions} from '../../core/store/group/group.actions';
import {adapter as groupAdapter, initialState as groupInitial} from '../../core/store/group/group.reducer';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {adapter as patientAdapter, initialState as patientInitial} from '../../core/store/patient/patient.reducer';
import {SCHOOL_CLASS_SYSTEM} from '../school-class/school-class.model';
import {SchoolStudentsComponent, studentClasses} from './school-students.component';

type Harness = ComponentHarness<SchoolStudentsComponent>;

describe('SchoolStudentsComponent', () => {
  const ada = aPatient({id: 31, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], identifiers: [{type: 'MR', value: 'MRN-31'}]});
  const grace = aPatient({id: 32, names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})]});
  const alan = aPatient({id: 33, names: [aHumanName({nameFirst: 'Alan', nameLast: 'Turing'})]});
  const fifthGrade = aGroup({
    id: 11,
    name: '5th grade A',
    code: SCHOOL_CLASS_CODE,
    patientList: [ada, grace],
    members: [{patientId: 31}, {patientId: 32, inactive: true, exitReason: '73064'}],
    ehrGroupCharacteristics: [
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'grade', value: '05'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'school-year', periodStart: '2026-09-01' as never, periodEnd: '2027-06-15' as never},
    ],
  });
  const spanish = aGroup({id: 12, name: 'Spanish 1', code: SCHOOL_CLASS_CODE, patientList: [ada]});
  const music = aGroup({id: 14, name: 'Music', code: SCHOOL_CLASS_CODE});
  const cohort = aGroup({id: 13, name: 'Asthma cohort', patientList: [alan]});

  let groupService: jasmine.SpyObj<GroupService>;

  async function render(): Promise<Harness> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['addMember', 'putEnrollment', 'removeMember', 'getGroup', 'getSchoolClassMessage', 'postGroup']);
    groupService.getSchoolClassMessage.and.callFake((_t, _f, patientId, groupId) => of(`MSH|${patientId} in ${groupId}`));
    return renderComponent(SchoolStudentsComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {
        route: {tenantId: 1, facilityId: 2},
        patient: patientAdapter.setAll([ada, grace, alan], patientInitial),
        group: groupAdapter.setAll([fifthGrade, spanish, music, cohort], groupInitial),
      },
    });
  }

  function names(h: Harness): string[] {
    return h.component.rows().map((row) => row.name);
  }

  function openRow(h: Harness, name: string): void {
    h.queryAll<HTMLTableRowElement>('tbody tr').find((tr) => tr.textContent?.includes(name))!.click();
    h.detectChanges();
  }

  function tool(h: Harness, label: string): HTMLButtonElement {
    return h.queryAll<HTMLButtonElement>('sui-record-tools button').find((b) => (b.textContent?.trim() || b.getAttribute('aria-label')) === label)!;
  }

  it("lists the facility's students with their school classes, not the patients in none", async () => {
    const h = await render();

    expect(names(h)).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(h.component.rows()[0].classNames).toBe('5th grade A, Spanish 1');
    expect(h.text('tbody')).toContain('Spanish 1');
    expect(h.text('tbody')).not.toContain('Asthma cohort');
    expect(h.text('tbody')).toContain('MRN-31');
  });

  it('lists every patient once All patients is ticked', async () => {
    const h = await render();

    h.component.showAll.set(true);
    h.detectChanges();

    expect(names(h)).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing']);
    expect(h.text('tbody')).toContain('No class');
  });

  it('loads the facility patients and school classes', async () => {
    const dispatch = spyOn(MockStore.prototype, 'dispatch').and.callThrough();

    await render();

    expect(dispatch).toHaveBeenCalledWith(PatientActions.loadPatients({tenantId: 1, facilityId: 2}));
    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroups({tenantId: 1, facilityId: 2}));
  });

  it("gives a student's classes their grade, year and status, by name", () => {
    const classes = studentClasses(grace, [spanish, fifthGrade]);

    expect(classes.map((c) => c.name)).toEqual(['5th grade A']);
    expect(classes[0].detail).toBe('Grade 5 · 2026–2027');
    expect(classes[0].status).toBe('Died');
    expect(studentClasses(ada, [spanish, fifthGrade]).map((c) => c.name)).toEqual(['5th grade A', 'Spanish 1']);
    expect(studentClasses(alan, [spanish, fifthGrade])).toEqual([]);
  });

  it("opens a student's row on Open patient, Add to class and Message, and opens their patient dashboard", async () => {
    const h = await render();
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);

    openRow(h, 'Grace Hopper');
    expect(h.queryAll<HTMLButtonElement>('sui-record-tools button').map((b) => b.textContent?.trim() || b.getAttribute('aria-label'))).toEqual([
      'Open patient',
      'Add to class',
      'Message',
    ]);
    tool(h, 'Open patient').click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'patients', 32]);
  });

  it("adds a student to a class through the enrollment form, starting from the class's school year", async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openRow(h, 'Grace Hopper');
    tool(h, 'Add to class').click();
    h.detectChanges();

    expect(document.body.querySelector('.p-dialog-title')?.textContent).toContain('Add Grace Hopper to a class');
    expect(h.component.otherClasses().map((c) => c.label)).toEqual(['Music', 'Spanish 1']);
    expect(document.body.querySelector('.form-dialog app-student-enrollment-form')).not.toBeNull();
    expect(h.component.newMembership()).toBeUndefined();

    h.component.classToAdd.set(14);
    expect(h.component.newMembership()).toEqual({periodStart: undefined, periodEnd: undefined});
    h.component.adding.set(h.component.rows()[0]);
    h.component.classToAdd.set(11);
    expect(h.component.newMembership()).toEqual({periodStart: new Date(2026, 8, 1), periodEnd: new Date(2027, 5, 15)});

    const updated = aGroup({...music, patientList: [grace]});
    h.component.onAdded(updated, h.component.rows()[1]);

    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: updated}));
    expect(h.component.adding()).toBeNull();
  });

  it("shows each class's grade, year and status in its tag's tooltip", async () => {
    const h = await render();
    const [adaClasses, graceClasses] = h.component.rows().map((row) => row.classes);

    expect(h.component.classTooltip(adaClasses[0])).toBe('Grade 5 · 2026–2027');
    expect(h.component.classTooltip(adaClasses[1])).toBe('Spanish 1');
    expect(h.component.classTooltip(graceClasses[0])).toBe('Grade 5 · 2026–2027 · Died');
  });

  it('says how to get students when none are in a class', async () => {
    const h = await render();
    h.store.setState(appStateFactory({route: {tenantId: 1, facilityId: 2}, patient: patientAdapter.setAll([alan], patientInitial)}));
    h.detectChanges();

    expect(h.text('tbody')).toContain('No students yet');
    h.component.showAll.set(true);
    expect(h.component.emptyMessage()).toBe('No patients in this facility.');
  });

  it('makes a new class from the Add to class dialog, then comes back to it with the class picked', async () => {
    const h = await render();
    const created = aGroup({id: 21, name: 'Art club', code: SCHOOL_CLASS_CODE});
    groupService.getGroup.and.returnValue(of(created));
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    h.component.onTool('addToClass', h.component.rows()[1]);
    h.detectChanges();
    [...document.body.querySelectorAll<HTMLButtonElement>('.p-dialog button')].find((b) => b.textContent?.trim() === 'New class')!.click();
    h.detectChanges();

    expect(h.component.adding()).toBeNull();
    expect(h.component.creatingClassFor()?.id).toBe(32);
    expect(document.body.querySelector('.form-dialog app-school-class-form')).not.toBeNull();
    expect(document.body.textContent).toContain('New class for Grace Hopper');

    // The form posts the class; the API answers its id.
    h.component.onClassCreated(21);

    expect(groupService.getGroup).toHaveBeenCalledWith(1, 2, 21);
    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: created}));
    expect(h.component.creatingClassFor()).toBeNull();
    expect(h.component.adding()?.id).toBe(32);
    expect(h.component.classToAdd()).toBe(21);
    expect(groupService.addMember).not.toHaveBeenCalled();
  });

  it('goes back to the Add to class dialog when the new class is cancelled', async () => {
    const h = await render();

    h.component.newClassFor(h.component.rows()[1]);
    h.component.cancelNewClass();

    expect(h.component.creatingClassFor()).toBeNull();
    expect(h.component.adding()?.id).toBe(32);
  });

  it('lists the classes again when a new class answers no id', async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    h.component.newClassFor(h.component.rows()[1]);
    h.component.onClassCreated(Number.NaN);

    expect(groupService.getGroup).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(GroupActions.refresh());
    expect(h.component.adding()?.id).toBe(32);
  });

  it('lists the classes again when the new class cannot be read back', async () => {
    const h = await render();
    groupService.getGroup.and.returnValue(throwError(() => new Error('gone')));
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    h.component.newClassFor(h.component.rows()[1]);
    h.component.onClassCreated(21);

    expect(dispatch).toHaveBeenCalledWith(GroupActions.refresh());
    expect(h.component.adding()?.id).toBe(32);
  });

  it('says so when the student is in every class', async () => {
    const h = await render();
    h.store.setState(
      appStateFactory({
        route: {tenantId: 1, facilityId: 2},
        patient: patientAdapter.setAll([ada, grace, alan], patientInitial),
        group: groupAdapter.setAll([fifthGrade, spanish], groupInitial),
      }),
    );
    h.detectChanges();

    h.component.onTool('addToClass', h.component.rows()[0]);
    h.detectChanges();

    expect(document.body.textContent).toContain('Ada Lovelace is already in every school class of this facility.');
    expect([...document.body.querySelectorAll('.p-dialog button')].map((b) => b.textContent?.trim())).toContain('New class');
    expect(document.body.querySelector<HTMLButtonElement>('.p-dialog button[type=submit]')?.disabled).toBeTrue();
  });

  it("lists a student's classes in their opened row, with each membership", async () => {
    const h = await render();
    h.store.setState(
      appStateFactory({
        route: {tenantId: 1, facilityId: 2},
        patient: patientAdapter.setAll([ada, grace, alan], patientInitial),
        group: groupAdapter.setAll(
          [aGroup({...fifthGrade, members: [{patientId: 31, periodStart: '2026-09-01', periodEnd: '2027-06-15'}, {patientId: 32}]}), spanish],
          groupInitial,
        ),
      }),
    );
    h.detectChanges();

    openRow(h, 'Ada Lovelace');
    const lines = h.queryAll<HTMLTableRowElement>('table.memberships tbody tr').map((tr) => tr.textContent?.replace(/\s+/g, ' ').trim());

    expect(lines.length).toBe(2);
    expect(lines[0]).toContain('5th grade A Grade 5 · 2026–2027');
    expect(lines[0]).toContain('Sep 1, 2026 – Jun 15, 2027');
    expect(lines[0]).toContain('Enrolled');
    expect(lines[1]).toContain('Spanish 1');
    expect(h.query('button[aria-label="Edit the membership of Ada Lovelace in Spanish 1"]')).not.toBeNull();
    expect(h.query('button[aria-label="Remove Ada Lovelace from Spanish 1"]')).not.toBeNull();
  });

  it("opens one of a student's classes on its own dashboard", async () => {
    const h = await render();
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);

    openRow(h, 'Ada Lovelace');
    h.query<HTMLButtonElement>('button[aria-label="Open Spanish 1"]')!.click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'school-classes', 12, 'details']);
  });

  it("edits a student's membership in one of their classes", async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openRow(h, 'Grace Hopper');
    h.query<HTMLButtonElement>('button[aria-label="Edit the membership of Grace Hopper in 5th grade A"]')!.click();
    h.detectChanges();

    expect(h.component.editing()?.schoolClass.id).toBe(11);
    expect(h.component.editing()?.schoolClass.member).toEqual({patientId: 32, inactive: true, exitReason: '73064'});
    expect(document.body.querySelector('.form-dialog .p-dialog-title')?.textContent).toContain('Membership of Grace Hopper in 5th grade A');
    expect(document.body.querySelector('.form-dialog app-student-enrollment-form')).not.toBeNull();

    const saved = aGroup({...fifthGrade, members: [{patientId: 32}]});
    h.component.onMembershipSaved(saved);

    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: saved}));
    expect(h.component.editing()).toBeNull();
  });

  it('removes a student from one of their classes', async () => {
    const h = await render();
    const left = aGroup({...spanish, patientList: []});
    groupService.removeMember.and.returnValue(of(left));
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openRow(h, 'Ada Lovelace');
    h.query<HTMLButtonElement>('button[aria-label="Remove Ada Lovelace from Spanish 1"]')!.click();

    expect(groupService.removeMember).toHaveBeenCalledWith(1, 2, 12, 31);
    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: left}));
  });

  it('says why a student could not be removed', async () => {
    const h = await render();
    groupService.removeMember.and.returnValue(throwError(() => ({message: 'Not allowed'})));
    const toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');

    h.component.removeFromClass(h.component.rows()[0], h.component.rows()[0].classes[1]);

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'error', summary: 'Remove failed', detail: 'Not allowed'}));
  });

  it("prints and sends a student's school class message for the class picked", async () => {
    const h = await render();

    openRow(h, 'Ada Lovelace');
    tool(h, 'Message').click();
    h.detectChanges();

    expect(document.body.querySelector('.messaging-dialog .p-dialog-title')?.textContent).toContain('School class message – Ada Lovelace');
    expect(document.body.querySelector('.messaging-dialog app-message-composer')).not.toBeNull();
    expect(groupService.getSchoolClassMessage.calls.mostRecent().args).toEqual([1, 2, 31, 11]);

    h.component.messageClassId.set(12);
    h.detectChanges();

    expect(groupService.getSchoolClassMessage.calls.mostRecent().args).toEqual([1, 2, 31, 12]);
  });

  it('asks for a class before a message for a patient in none', async () => {
    const h = await render();
    h.component.showAll.set(true);
    h.detectChanges();

    h.component.onTool('message', h.component.rows()[2]);
    h.detectChanges();

    expect(document.body.textContent).toContain('Alan Turing is in no school class: add them to one first.');
    expect(groupService.getSchoolClassMessage).not.toHaveBeenCalled();
  });
});
