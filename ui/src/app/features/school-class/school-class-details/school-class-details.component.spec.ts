import {Router} from '@angular/router';
import {of} from 'rxjs';
import {aGroup, aHumanName, aPatient, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {SCHOOL_CLASS_CODE} from '../../../core/models';
import {FhirResourceService} from '../../../core/services/fhir/fhir-resource.service';
import {GroupService} from '../../../core/services/group.service';
import {adapter as groupAdapter, initialState as groupInitial} from '../../../core/store/group/group.reducer';
import {SCHOOL_CLASS_SYSTEM} from '../school-class.model';
import {SchoolClassDetailsComponent} from './school-class-details.component';

type Harness = ComponentHarness<SchoolClassDetailsComponent>;

describe('SchoolClassDetailsComponent', () => {
  const ada = aPatient({id: 31, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})]});
  const fifthGrade = aGroup({
    id: 11,
    name: '5th grade A',
    code: SCHOOL_CLASS_CODE,
    patientList: [ada],
    ehrGroupCharacteristics: [
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'grade', value: '05'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'school-name', value: 'Lincoln Elementary'},
      {codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'school-year', periodStart: '2026-09-01' as never, periodEnd: '2027-06-15' as never},
    ],
  });
  const cohort = aGroup({id: 13, name: 'Asthma cohort'});

  let groupService: jasmine.SpyObj<GroupService>;
  let fhirResources: jasmine.SpyObj<FhirResourceService>;

  async function render(groupId: number): Promise<Harness> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['removeMember', 'getSchoolClassMessage', 'putGroup']);
    groupService.getSchoolClassMessage.and.returnValue(of('MSH|message'));
    fhirResources = jasmine.createSpyObj<FhirResourceService>('FhirResourceService', ['getGroupResource']);
    return renderComponent(SchoolClassDetailsComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: FhirResourceService, useValue: fhirResources},
      ],
      state: {
        route: {tenantId: 1, facilityId: 2, groupId},
        group: groupAdapter.setAll([fifthGrade, cohort], groupInitial),
      },
    });
  }

  function panelTitles(h: Harness): string[] {
    return h.queryAll<HTMLElement>('app-dashboard-panel h2').map((e) => e.textContent?.trim() ?? '');
  }

  it("shows the class with the school classes dashboard's cards, its actions in place of the classes table", async () => {
    const h = await render(11);

    expect(h.text('h1')).toBe('5th grade A');
    expect(h.queryAll<HTMLElement>('.page-title p-tag').map((t) => t.textContent?.trim())).toEqual(['Grade 5', '2026–2027']);
    expect(panelTitles(h)).toEqual(['Actions', 'Students', 'Class details', 'Report to IIS']);
    expect(h.queryAll<HTMLButtonElement>('.tools button').map((b) => b.textContent?.trim())).toEqual(['Edit class', 'Add student', 'FHIR', 'JSON']);
    expect(h.text('app-school-class-students')).toContain('Ada Lovelace');
    expect(h.text('app-school-class-info')).toContain('Lincoln Elementary');
    expect(groupService.getSchoolClassMessage).toHaveBeenCalledWith(1, 2, 31, 11);
  });

  it('edits the class and adds students from its actions', async () => {
    const h = await render(11);
    const button = (label: string) => h.queryAll<HTMLButtonElement>('.tools button').find((b) => b.textContent?.trim() === label)!;

    button('Edit class').click();
    h.detectChanges();
    expect(h.component.formOpen()).toBeTrue();
    expect(h.component.editingGroup()).toBe(fifthGrade);
    expect(document.body.querySelector('app-school-class-form')).not.toBeNull();

    h.component.formOpen.set(false);
    button('Add student').click();
    h.detectChanges();
    expect(h.component.pickerOpen()).toBeTrue();
  });

  it('goes back to the school classes dashboard with the class picked', async () => {
    const h = await render(11);
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigate').and.resolveTo(true);

    h.queryAll<HTMLButtonElement>('.header-actions button').find((b) => b.textContent?.includes('All school classes'))!.click();

    expect(navigate).toHaveBeenCalledWith(['/t', 1, 'f', 2, 'school-classes', 11]);
  });

  it('does not show an ordinary group as a class', async () => {
    const h = await render(13);

    expect(h.component.group()).toBeUndefined();
    expect(h.text('.placeholder')).toBe('This class is not in this facility.');
    expect(h.query('app-dashboard-panel')).toBeNull();
  });
});
