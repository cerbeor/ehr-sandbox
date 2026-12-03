import {HttpResponse} from '@angular/common/http';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {aGroup, aRegistry, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {EhrGroup, ImmunizationRegistry} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {RegistryActions} from '../../../core/store/registry/registry.actions';
import {adapter as registryAdapter, initialState as registryInitial} from '../../../core/store/registry/registry.reducer';
import {GroupFormComponent} from './group-form.component';

describe('GroupFormComponent', () => {
  const registries = [aRegistry({id: 2, name: 'IIS A'}), aRegistry({id: 4, name: 'IIS B'})];
  let groupService: jasmine.SpyObj<GroupService>;

  async function render(group?: EhrGroup, currentRegistryId?: number): Promise<ComponentHarness<GroupFormComponent>> {
    resetFixtureIds();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['getRandom', 'postGroup', 'putGroup']);
    return renderComponent(GroupFormComponent, {
      providers: [{provide: GroupService, useValue: groupService}],
      state: {
        route: {tenantId: 1, facilityId: 2},
        registry: {...registryAdapter.setAll(registries, registryInitial), selectedId: currentRegistryId ?? null} as never,
      },
      inputs: group ? {group} : {},
    });
  }

  it('offers the IIS connections in its IIS select', async () => {
    const h = await render();
    const field = h.component.resolvedConfig().find((c) => c.title === 'Group definition')?.fields.find((f) => f.attributeName === 'immunizationRegistry');
    expect(field?.options).toEqual([
      {code: '2', display: 'IIS A'},
      {code: '4', display: 'IIS B'},
    ]);
    expect(h.component.isCreating()).toBeTrue();
  });

  it('shows the edited group, with its IIS picked by id', async () => {
    const h = await render(aGroup({id: 3, name: 'Flu cohort', immunizationRegistry: registries[1]}));
    expect(h.component.form().get('name')?.value).toBe('Flu cohort');
    expect(h.component.form().get('immunizationRegistry')?.value).toBe('4');
    expect(h.component.isCreating()).toBeFalse();
  });

  it('creates a group and answers its new id', async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(of(new HttpResponse({body: '13'})));
    let saved: EhrGroup | number | undefined;
    h.component.saved.subscribe((value) => (saved = value));
    h.component.form().patchValue({name: 'New cohort', immunizationRegistry: '2'});

    h.component.submit();

    const [, , posted] = groupService.postGroup.calls.mostRecent().args;
    expect(posted.name).toBe('New cohort');
    expect(posted.immunizationRegistry).toEqual({id: 2} as ImmunizationRegistry);
    expect(saved).toBe(13);
    expect(h.component.saving()).toBeFalse();
  });

  it('saves an edited group under its id', async () => {
    const group = aGroup({id: 3, name: 'Flu cohort'});
    const h = await render(group);
    groupService.putGroup.and.returnValue(of(group));
    let saved: EhrGroup | number | undefined;
    h.component.saved.subscribe((value) => (saved = value));

    h.component.submit();

    const [tenantId, facilityId, put] = groupService.putGroup.calls.mostRecent().args;
    expect([tenantId, facilityId, put.id, put.immunizationRegistry]).toEqual([1, 2, 3, undefined]);
    expect(saved).toEqual(group);
  });

  it("shows the backend's message when saving fails", async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(throwError(() => ({error: {message: 'Name taken'}})));
    h.component.submit();
    h.detectChanges();
    expect(h.component.saveError()).toBe('Name taken');
    expect(h.component.saving()).toBeFalse();
    expect(h.text('p-message')).toContain('Name taken');
  });

  it('fills a random group, keeping the current IIS', async () => {
    const h = await render(undefined, 4);
    groupService.getRandom.and.returnValue(of(aGroup({id: undefined, name: 'Random cohort'})));

    h.component.fillRandom();

    expect(groupService.getRandom).toHaveBeenCalledWith(1, 2);
    expect(h.component.form().get('name')?.value).toBe('Random cohort');
    expect(h.component.form().get('immunizationRegistry')?.value).toBe('4');
  });

  it('applies edited JSON to the form', async () => {
    const h = await render();
    h.component.applyJson({name: 'From JSON'});
    expect(h.component.form().get('name')?.value).toBe('From JSON');
  });

  it('loads the IIS connections', async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch');
    // The rendered form dispatched before the spy: a second one shows it.
    TestBed.createComponent(GroupFormComponent);
    expect(dispatch).toHaveBeenCalledWith(RegistryActions.loadRegistries());
  });
});
