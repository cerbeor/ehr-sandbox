import {HttpErrorResponse} from '@angular/common/http';
import {of, Subject, throwError} from 'rxjs';
import {aGroup, ComponentHarness, renderComponent, resetFixtureIds} from '../../../testing';
import {EhrGroup} from '../../core/models';
import {GroupService} from '../../core/services/group.service';
import {SchoolClassReportComponent} from './school-class-report.component';

describe('SchoolClassReportComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(schoolClass: EhrGroup = aGroup({id: 5})): Promise<ComponentHarness<SchoolClassReportComponent>> {
    resetFixtureIds();
    return renderComponent(SchoolClassReportComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      inputs: {tenantId: 1, facilityId: 2, schoolClass},
    });
  }

  beforeEach(() => {
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['getSchoolClassReport']);
    groupService.getSchoolClassReport.and.returnValue(of('MSH|first'));
  });

  it('prints the class report, read only, with sending not available yet', async () => {
    const h = await render();

    expect(groupService.getSchoolClassReport).toHaveBeenCalledWith(1, 2, 5);
    expect(h.component.report()).toBe('MSH|first');
    expect(h.component.loading()).toBeFalse();
    const send = h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.includes('Report to IIS'));
    expect(send?.disabled).toBeTrue();
  });

  it('prints again when the class changes, dropping an answer still on its way', async () => {
    const slow = new Subject<string>();
    groupService.getSchoolClassReport.and.returnValue(slow);
    const h = await render();
    expect(h.component.loading()).toBeTrue();

    groupService.getSchoolClassReport.and.returnValue(of('MSH|with a student'));
    h.fixture.componentRef.setInput('schoolClass', aGroup({id: 5, name: 'Edited'}));
    h.detectChanges();
    slow.next('MSH|stale');

    expect(groupService.getSchoolClassReport).toHaveBeenCalledTimes(2);
    expect(h.component.report()).toBe('MSH|with a student');
  });

  it('prints again on demand', async () => {
    const h = await render();
    groupService.getSchoolClassReport.and.returnValue(of('MSH|again'));

    h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.includes('Print again'))!.click();

    expect(h.component.report()).toBe('MSH|again');
  });

  it("gives the backend's reason when the report cannot be printed", async () => {
    groupService.getSchoolClassReport.and.returnValue(throwError(() => new HttpErrorResponse({status: 500, error: 'Printer failed '})));
    const h = await render();
    h.detectChanges();

    expect(h.component.error()).toBe('The report could not be printed: Printer failed');
    expect(h.component.report()).toBe('');
    expect(h.text('p-message')).toContain('Printer failed');
  });

  it('copies the report', async () => {
    const h = await render();
    const write = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

    h.component.copy();

    expect(write).toHaveBeenCalledWith('MSH|first');
  });

  it('prints nothing for a class not saved yet', async () => {
    await render(aGroup({id: undefined}));
    expect(groupService.getSchoolClassReport).not.toHaveBeenCalled();
  });
});
