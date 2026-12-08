import {HttpTestingController} from '@angular/common/http/testing';
import {By} from '@angular/platform-browser';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {
  aGroup,
  aHumanName,
  anAcknowledgement,
  aPatient,
  aRegistry,
  ComponentHarness,
  renderComponent,
  resetFixtureIds,
} from '../../../testing';
import {EhrGroup} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {initialState as registryInitial} from '../../core/store/registry/registry.reducer';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {SchoolClassReportComponent} from './school-class-report.component';

describe('SchoolClassReportComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;
  const ack = anAcknowledgement();
  const ada = aPatient({id: 31, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], identifiers: [{type: 'MR', value: 'MRN-1'}]});
  const grace = aPatient({id: 32, names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})], identifiers: []});
  const fifthGrade = (patientList = [ada, grace], name = '5th grade A'): EhrGroup => aGroup({id: 5, name, patientList});

  async function render(schoolClass: EhrGroup = fifthGrade()): Promise<ComponentHarness<SchoolClassReportComponent>> {
    resetFixtureIds();
    const h = await renderComponent(SchoolClassReportComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {registry: {...registryInitial, selectedId: 4} as never},
      inputs: {tenantId: 1, facilityId: 2, schoolClass},
    });
    TestBed.inject(HttpTestingController).match('/ehr/registry').forEach((req) => req.flush([aRegistry({id: 4, name: 'IIS A'})]));
    h.detectChanges();
    return h;
  }

  function composer(h: ComponentHarness<SchoolClassReportComponent>): MessageComposerComponent {
    return h.fixture.debugElement.query(By.directive(MessageComposerComponent)).componentInstance;
  }

  beforeEach(() => {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['getSchoolClassMessage', 'postSchoolClassMessage']);
    groupService.getSchoolClassMessage.and.callFake((_t, _f, patientId) => of(`MSH|for ${patientId}`));
    groupService.postSchoolClassMessage.and.returnValue(of(ack));
  });

  it("prints the first student's message into the composer, the current IIS picked", async () => {
    const h = await render();

    expect(h.component.students().map((s) => s.label)).toEqual(['Ada Lovelace (MRN-1)', 'Grace Hopper']);
    expect(groupService.getSchoolClassMessage).toHaveBeenCalledWith(1, 2, 31, 5);
    expect(composer(h).hl7()).toBe('MSH|for 31');
    expect(composer(h).selectedRegistryId()).toBe(4);
    expect(h.text('.student')).toContain('One message per student: 2 in this class.');
    expect(h.text('app-message-composer')).toContain("The acknowledgment is stored with the student's feedback.");
  });

  it('prints the picked student’s message', async () => {
    const h = await render();

    h.component.studentId.set(32);
    h.detectChanges();

    expect(groupService.getSchoolClassMessage).toHaveBeenCalledWith(1, 2, 32, 5);
    expect(composer(h).hl7()).toBe('MSH|for 32');
  });

  it("sends the student's message as edited to the picked IIS, and shows the acknowledgment", async () => {
    const h = await render();
    h.component.studentId.set(32);
    h.detectChanges();
    composer(h).hl7.set('MSH|edited');

    composer(h).send();
    h.detectChanges();

    expect(groupService.postSchoolClassMessage).toHaveBeenCalledWith(1, 2, 32, 5, 'MSH|edited', 4);
    expect(composer(h).ack()).toBe(ack);
    expect(h.query('app-ack-display')).not.toBeNull();
  });

  it("shows the backend's reason when sending fails", async () => {
    groupService.postSchoolClassMessage.and.returnValue(throwError(() => ({error: 'SOAP Error: Connection refused'})));
    const h = await render();

    composer(h).send();

    expect(composer(h).error()).toBe('SOAP Error: Connection refused');
  });

  it('keeps the picked student when the class changes, and prints again', async () => {
    const h = await render();
    h.component.studentId.set(32);
    h.detectChanges();
    const printed = groupService.getSchoolClassMessage.calls.count();

    h.fixture.componentRef.setInput('schoolClass', fifthGrade([ada, grace], 'Edited'));
    h.detectChanges();

    expect(h.component.studentId()).toBe(32);
    expect(groupService.getSchoolClassMessage.calls.count()).toBeGreaterThan(printed);
    expect(groupService.getSchoolClassMessage.calls.mostRecent().args).toEqual([1, 2, 32, 5]);
  });

  it('picks the first student again when the picked one leaves the class', async () => {
    const h = await render();
    h.component.studentId.set(32);
    h.detectChanges();

    h.fixture.componentRef.setInput('schoolClass', fifthGrade([ada]));
    h.detectChanges();

    expect(h.component.studentId()).toBe(31);
    expect(composer(h).hl7()).toBe('MSH|for 31');
  });

  it('asks for students when the class has none', async () => {
    const h = await render(fifthGrade([]));

    expect(h.query('app-message-composer')).toBeNull();
    expect(h.text('.placeholder')).toContain('No students in this class');
    expect(groupService.getSchoolClassMessage).not.toHaveBeenCalled();
  });
});
