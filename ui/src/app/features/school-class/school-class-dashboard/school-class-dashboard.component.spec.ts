import {Router} from '@angular/router';
import {of} from 'rxjs';
import {aGroup, aHumanName, aPatient, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {SCHOOL_CLASS_CODE} from '../../../core/models';
import {FhirResourceService} from '../../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../../core/services/group.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {adapter as groupAdapter, initialState as groupInitial} from '../../../core/store/group/group.reducer';
import {SCHOOL_CLASS_SYSTEM} from '../school-class.model';
import {SchoolClassDashboardComponent} from './school-class-dashboard.component';

type Harness = ComponentHarness<SchoolClassDashboardComponent>;

describe('SchoolClassDashboardComponent', () => {
  const ada = aPatient({id: 31, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})]});
  const fifthGrade = aGroup({
    id: 11,
    name: '5th grade A',
    code: SCHOOL_CLASS_CODE,
    patientList: [ada],
    ehrGroupCharacteristics: [
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'class-kind', value: 'homeroom'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'grade', value: '05'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'school-name', value: 'Lincoln Elementary'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'teacher', value: 'Ms. Rivera'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'school-year', periodStart: '2026-09-01' as never, periodEnd: '2027-06-15' as never},
    ],
  });
  const spanish = aGroup({
    id: 12,
    name: 'Spanish 1',
    code: SCHOOL_CLASS_CODE,
    ehrGroupCharacteristics: [
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'class-kind', value: 'course'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'subject', value: 'Spanish'},
    ],
  });
  const cohort = aGroup({id: 13, name: 'Asthma cohort'});

  let groupService: jasmine.SpyObj<GroupService>;
  let fhirResources: jasmine.SpyObj<FhirResourceService>;

  async function render(groupId?: number): Promise<Harness> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['removeMember', 'postGroup', 'putGroup', 'getSchoolClassMessage']);
    groupService.getSchoolClassMessage.and.returnValue(of('MSH|message'));
    fhirResources = jasmine.createSpyObj<FhirResourceService>('FhirResourceService', ['getGroupResource']);
    return renderComponent(SchoolClassDashboardComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: FhirResourceService, useValue: fhirResources},
      ],
      state: {
        route: {tenantId: 1, facilityId: 2, groupId},
        group: groupAdapter.setAll([fifthGrade, spanish, cohort], groupInitial),
      },
    });
  }

  /** Opens a student's row in the students table on its tools. */
  function openStudent(h: Harness, name: string): void {
    h.queryAll<HTMLTableRowElement>('app-group-members tbody tr').find((tr) => tr.textContent?.includes(name))!.click();
    h.detectChanges();
  }

  function studentTool(h: Harness, label: string): HTMLButtonElement {
    return h.queryAll<HTMLButtonElement>('app-group-members sui-record-tools button').find((b) => b.textContent?.trim() === label)!;
  }

  function navigateSpy(h: Harness): jasmine.Spy {
    return spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);
  }

  function panelTitles(h: Harness): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  it("lists the facility's school classes only, with their school data", async () => {
    const h = await render();

    expect(panelTitles(h)).toEqual(['Classes', 'Students', 'Class details', 'Report to IIS']);
    expect(h.component.rows().map((r) => [r.name, r.kind, r.grade, r.school, r.year, r.teacher, r.members])).toEqual([
      ['5th grade A', 'Homeroom', 'Grade 5', 'Lincoln Elementary', '2026–2027', 'Ms. Rivera', 1],
      ['Spanish 1', 'Course: Spanish', '', '', '', '', 0],
    ]);
  });

  it('picks a class in its own url, and un-picks it', async () => {
    const h = await render(11);
    const navigate = navigateSpy(h);

    h.component.select(h.component.rows()[1]);
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'school-classes', 12]);

    h.component.select(h.component.rows()[0]);
    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'school-classes']);
  });

  it("shows the picked class's students, details and report", async () => {
    const h = await render(11);

    expect(h.component.members().map((m) => m.name)).toEqual(['Ada Lovelace']);
    expect(h.text('app-group-members tbody')).toContain('Ada Lovelace');
    expect(h.text('app-school-class-info')).toContain('Lincoln Elementary');
    expect(h.text('app-school-class-info')).toContain('Grade 5');
    expect(groupService.getSchoolClassMessage).toHaveBeenCalledWith(1, 2, 31, 11);
  });

  it('speaks of students and the class in its students table', async () => {
    const h = await render(12);
    expect(h.text('app-group-members')).toContain('No students in this class');
    expect(h.query<HTMLInputElement>('.panel--members input')?.placeholder).toBe('Search students');
    expect(h.text('.panel--members')).toContain('Add student');
  });

  it("edits a student's enrollment, then shows the class as saved", async () => {
    const h = await render(11);
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openStudent(h, 'Ada Lovelace');
    studentTool(h, 'Edit enrollment').click();
    h.detectChanges();

    expect(h.component.enrolling()?.id).toBe(31);
    expect(document.body.querySelector('app-student-enrollment-form')).not.toBeNull();
    expect(document.body.querySelector('.p-dialog-title')?.textContent).toContain('Enrollment of Ada Lovelace');

    const saved = aGroup({id: 11, code: SCHOOL_CLASS_CODE, patientList: [ada], members: [{patientId: 31, exitReason: '01908'}]});
    h.component.onEnrollmentSaved(saved);

    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: saved}));
    expect(h.component.enrolling()).toBeNull();
  });

  it("opens a student's row on Open patient, Message, Edit enrollment and Remove", async () => {
    const h = await render(11);

    openStudent(h, 'Ada Lovelace');

    expect(h.queryAll<HTMLButtonElement>('app-group-members sui-record-tools button').map((b) => b.textContent?.trim() || b.getAttribute('aria-label'))).toEqual([
      'Open patient',
      'Message',
      'Edit enrollment',
      'Remove',
    ]);
  });

  it("opens a student's patient dashboard from their row's Open patient tool", async () => {
    const h = await render(11);
    const navigate = navigateSpy(h);

    openStudent(h, 'Ada Lovelace');
    h.query<HTMLButtonElement>('app-group-members sui-record-tools button[aria-label="Open patient"]')!.click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'patients', 31]);
  });

  it("opens a student's school class message in a dialog from their row's Message tool", async () => {
    const h = await render(11);
    const printed = groupService.getSchoolClassMessage.calls.count();

    openStudent(h, 'Ada Lovelace');
    studentTool(h, 'Message').click();
    h.detectChanges();

    expect(h.component.messaging()?.id).toBe(31);
    expect(h.component.messagingContext()).toEqual({tenantId: 1, facilityId: 2, patientId: 31});
    expect(document.body.querySelector('.p-dialog-title')?.textContent).toContain('School class message – Ada Lovelace');
    expect(document.body.querySelector('.messaging-dialog app-message-composer')).not.toBeNull();
    expect(groupService.getSchoolClassMessage.calls.count()).toBeGreaterThan(printed);
    expect(groupService.getSchoolClassMessage.calls.mostRecent().args).toEqual([1, 2, 31, 11]);
  });

  it("removes a student from their row's Remove tool", async () => {
    const h = await render(11);
    const emptied = aGroup({id: 11, code: SCHOOL_CLASS_CODE, patientList: []});
    groupService.removeMember.and.returnValue(of(emptied));
    const dispatch = spyOn(h.store, 'dispatch').and.callThrough();

    openStudent(h, 'Ada Lovelace');
    studentTool(h, 'Remove').click();

    expect(groupService.removeMember).toHaveBeenCalledWith(1, 2, 11, 31);
    expect(dispatch).toHaveBeenCalledWith(GroupActions.loadGroupSuccess({group: emptied}));
  });

  it('does not show an ordinary group as a class', async () => {
    const h = await render(13);

    expect(h.component.group()).toBeUndefined();
    expect(h.component.pickHint()).toBe('This class is not in this facility.');
  });

  it('opens the school class form, to create or to edit', async () => {
    const h = await render(12);

    h.component.create();
    h.detectChanges();
    expect(h.component.editingGroup()).toBeUndefined();
    expect(document.body.querySelector('app-school-class-form')).not.toBeNull();

    h.component.onTool('edit');
    expect(h.component.editingGroup()).toBe(spanish);
  });

  it('opens a created class in its url', async () => {
    const h = await render();
    const navigate = navigateSpy(h);
    h.component.create();

    h.component.onSaved(14);

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'school-classes', 14]);
  });

  it('shows the class as a FHIR Group', async () => {
    const h = await render(11);
    fhirResources.getGroupResource.and.returnValue(of('{"resourceType":"Group"}'));

    h.component.onTool('fhir');

    expect(fhirResources.getGroupResource).toHaveBeenCalledWith(1, 2, 11);
    expect(h.component.jsonText()).toBe('{"resourceType":"Group"}');
  });
});
