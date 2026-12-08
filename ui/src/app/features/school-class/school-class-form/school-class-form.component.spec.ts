import {HttpResponse} from '@angular/common/http';
import {of, throwError} from 'rxjs';
import {aGroup, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {EhrGroup, SCHOOL_CLASS_CODE} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {SCHOOL_CLASS_SYSTEM} from '../school-class.model';
import {SchoolClassFormComponent} from './school-class-form.component';

describe('SchoolClassFormComponent', () => {
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(schoolClass?: EhrGroup): Promise<ComponentHarness<SchoolClassFormComponent>> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['postGroup', 'putGroup']);
    return renderComponent(SchoolClassFormComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: schoolClass ? {schoolClass} : {},
    });
  }

  it('asks for the class, its school, its year and its identifiers, with no IIS to pick', async () => {
    const h = await render();

    expect(h.queryAll<HTMLElement>('app-form-card h3').map((e) => e.textContent?.trim())).toEqual([
      'Class',
      'School',
      'School year',
      'Class identifiers',
    ]);
    expect(h.queryAll('p-select').length).toBe(2);
    expect(h.text('app-form-footer')).toContain('Create class');
    expect(h.component.form().get('kind')?.value).toBe('homeroom');
  });

  it('creates the class as a group with the reserved code, and answers its new id', async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(of(new HttpResponse({body: '13'})));
    let saved: EhrGroup | number | undefined;
    h.component.saved.subscribe((value) => (saved = value));
    h.component.form().patchValue({name: 'Spanish 1', kind: 'course', subject: 'Spanish', grade: '07'});

    h.component.submit();

    const [tenantId, facilityId, posted] = groupService.postGroup.calls.mostRecent().args;
    expect([tenantId, facilityId, posted.name, posted.code, posted.immunizationRegistry]).toEqual([1, 2, 'Spanish 1', SCHOOL_CLASS_CODE, undefined]);
    expect(posted.ehrGroupCharacteristics?.map((c) => c.codeValue)).toEqual(['class-kind', 'subject', 'grade']);
    expect(saved).toBe(13);
    expect(h.component.saving()).toBeFalse();
  });

  it('shows the edited class and saves it under its id', async () => {
    const existing = aGroup({
      id: 3,
      name: '5th grade A',
      code: SCHOOL_CLASS_CODE,
      ehrGroupCharacteristics: [{codeSystem: SCHOOL_CLASS_SYSTEM, codeValue: 'teacher', value: 'Ms. Rivera'}],
    });
    const h = await render(existing);
    groupService.putGroup.and.returnValue(of(existing));
    expect(h.component.form().get('teacher')?.value).toBe('Ms. Rivera');
    expect(h.text('app-form-footer')).toContain('Save changes');

    h.component.submit();

    const put = groupService.putGroup.calls.mostRecent().args[2];
    expect([put.id, put.name, put.code]).toEqual([3, '5th grade A', SCHOOL_CLASS_CODE]);
  });

  it('offers Fill random when creating, filling a whole class', async () => {
    const h = await render();
    expect(h.query('.fill-random')).not.toBeNull();

    h.component.fillRandom();

    const value = h.component.form().getRawValue();
    expect([value.name, value.schoolName, value.grade, value.teacher].every(Boolean)).toBeTrue();
    expect(value.yearStart instanceof Date).toBeTrue();
  });

  it('does not offer Fill random on an edit', async () => {
    const h = await render(aGroup({id: 3, code: SCHOOL_CLASS_CODE}));
    expect(h.query('.fill-random')).toBeNull();
  });

  it('lays the Class card wide', async () => {
    const h = await render();
    expect(h.queryAll<HTMLElement>('app-form-card').map((card) => card.classList.contains('card--wide'))).toEqual([true, false, false, true]);
  });

  it('fills the form from edited JSON', async () => {
    const h = await render();
    h.component.applyJson({name: 'From JSON', teacher: 'Mr. Chen'});
    expect([h.component.form().get('name')?.value, h.component.form().get('teacher')?.value]).toEqual(['From JSON', 'Mr. Chen']);
  });

  it('needs a name, unless the required checks are lifted', async () => {
    const h = await render();
    h.component.submit();
    expect(groupService.postGroup).not.toHaveBeenCalled();
  });

  it("shows the backend's reason when saving fails", async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(throwError(() => ({error: 'Facility not found '})));
    h.component.form().patchValue({name: 'Class'});

    h.component.submit();
    h.detectChanges();

    expect(h.component.saveError()).toBe('Facility not found');
    expect(h.text('p-message')).toContain('Facility not found');
  });
});
