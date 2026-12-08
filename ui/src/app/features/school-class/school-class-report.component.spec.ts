import {HttpTestingController} from '@angular/common/http/testing';
import {By} from '@angular/platform-browser';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {aGroup, anAcknowledgement, aRegistry, ComponentHarness, renderComponent, resetFixtureIds} from '../../../testing';
import {EhrGroup} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {initialState as registryInitial} from '../../core/store/registry/registry.reducer';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {SchoolClassReportComponent} from './school-class-report.component';

describe('SchoolClassReportComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(schoolClass: EhrGroup = aGroup({id: 5})): Promise<ComponentHarness<SchoolClassReportComponent>> {
    resetFixtureIds();
    const h = await renderComponent(SchoolClassReportComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {registry: {...registryInitial, selectedId: 4} as never},
      inputs: {tenantId: 1, facilityId: 2, schoolClass},
    });
    TestBed.inject(HttpTestingController).expectOne('/ehr/registry').flush([aRegistry({id: 4, name: 'IIS A'})]);
    h.detectChanges();
    return h;
  }

  function composer(h: ComponentHarness<SchoolClassReportComponent>): MessageComposerComponent {
    return h.fixture.debugElement.query(By.directive(MessageComposerComponent)).componentInstance;
  }

  beforeEach(() => {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['getSchoolClassReport', 'postSchoolClassReport']);
    groupService.getSchoolClassReport.and.returnValue(of('MSH|first'));
    groupService.postSchoolClassReport.and.returnValue(of(anAcknowledgement()));
  });

  it('prints the class report into the composer, the current IIS picked', async () => {
    const h = await render();

    expect(groupService.getSchoolClassReport).toHaveBeenCalledWith(1, 2, 5);
    expect(composer(h).hl7()).toBe('MSH|first');
    expect(composer(h).selectedRegistryId()).toBe(4);
    expect(h.text('app-message-composer')).toContain('The acknowledgment is shown, not stored.');
  });

  it('sends the report as edited to the picked IIS, and shows the acknowledgment', async () => {
    const h = await render();
    composer(h).hl7.set('MSH|edited');

    composer(h).send();
    h.detectChanges();

    expect(groupService.postSchoolClassReport).toHaveBeenCalledWith(1, 2, 5, 'MSH|edited', 4);
    expect(composer(h).ack()).toEqual(anAcknowledgement());
    expect(h.query('app-ack-display')).not.toBeNull();
  });

  it("shows the backend's reason when sending fails", async () => {
    groupService.postSchoolClassReport.and.returnValue(throwError(() => ({error: 'SOAP Error: Connection refused'})));
    const h = await render();

    composer(h).send();

    expect(composer(h).error()).toBe('SOAP Error: Connection refused');
  });

  it('prints again when the class changes', async () => {
    const h = await render();
    const printed = groupService.getSchoolClassReport.calls.count();
    groupService.getSchoolClassReport.and.returnValue(of('MSH|with a student'));

    h.fixture.componentRef.setInput('schoolClass', aGroup({id: 5, name: 'Edited'}));
    h.detectChanges();

    expect(groupService.getSchoolClassReport.calls.count()).toBe(printed + 1);
    expect(composer(h).hl7()).toBe('MSH|with a student');
  });
});
