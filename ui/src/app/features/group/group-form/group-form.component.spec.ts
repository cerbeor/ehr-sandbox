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

  function footerOrder(h: ComponentHarness<GroupFormComponent>): string[] {
    return [...h.fixture.nativeElement.querySelectorAll('app-form-footer p-button, app-form-footer p-select')].map(
      (e: HTMLElement) => (e.tagName === 'P-SELECT' ? 'IIS select' : (e.textContent?.trim() ?? '')),
    );
  }

  it('picks the remote IIS between Cancel and the save button, not in the form cards', async () => {
    const h = await render();
    expect(footerOrder(h)).toEqual(['Cancel', 'IIS select', 'Create group']);
    expect(h.queryAll<HTMLElement>('app-form-card h3').map((e) => e.textContent?.trim())).toEqual([
      'Group definition',
      'Identifiers',
      'Characteristics',
    ]);
    expect(h.component.registryOptions()).toEqual([
      {id: 2, name: 'IIS A'},
      {id: 4, name: 'IIS B'},
    ]);
    expect(h.component.isCreating()).toBeTrue();
  });

  it('shows the edited group, with its own IIS picked', async () => {
    const h = await render(aGroup({id: 3, name: 'Flu cohort', immunizationRegistry: registries[1]}));
    expect(h.component.form().get('name')?.value).toBe('Flu cohort');
    expect(h.component.registryId()).toBe(4);
    expect(h.component.isCreating()).toBeFalse();
  });

  it('starts a new group with no IIS, even with a current one', async () => {
    const h = await render(undefined, 4);
    expect(h.component.registryId()).toBeNull();
  });

  it('creates a group and answers its new id', async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(of(new HttpResponse({body: '13'})));
    let saved: EhrGroup | number | undefined;
    h.component.saved.subscribe((value) => (saved = value));
    h.component.form().patchValue({name: 'New cohort'});
    h.component.registryId.set(2);

    h.component.submit();

    const [, , posted] = groupService.postGroup.calls.mostRecent().args;
    expect(posted.name).toBe('New cohort');
    // The whole registry: the backend sends the group to its url with its credentials.
    expect(posted.immunizationRegistry).toEqual(registries[0]);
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

  it('sends only the id of an IIS the store does not know', async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(of(new HttpResponse({body: '13'})));
    h.component.applyJson({name: 'Unknown IIS', immunizationRegistry: {id: 9}});
    expect(h.component.registryId()).toBe(9);

    h.component.submit();

    expect(groupService.postGroup.calls.mostRecent().args[2].immunizationRegistry).toEqual({id: 9} as ImmunizationRegistry);
  });

  it("shows the backend's plain-text reason, such as an unreachable IIS", async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(
      throwError(() => ({error: 'HAPI-1361: Connect to localhost:8080 refused', message: 'Http failure response: 500'})),
    );
    h.component.submit();
    expect(h.component.saveError()).toBe('HAPI-1361: Connect to localhost:8080 refused');
  });

  it('falls back to the HTTP message without a backend reason', async () => {
    const h = await render();
    groupService.postGroup.and.returnValue(throwError(() => ({error: '', message: 'Http failure response: 500'})));
    h.component.submit();
    expect(h.component.saveError()).toBe('Http failure response: 500');
  });

  it('fills a random group, keeping the IIS picked', async () => {
    const h = await render();
    h.component.registryId.set(4);
    groupService.getRandom.and.returnValue(of(aGroup({id: undefined, name: 'Random cohort'})));

    h.component.fillRandom();

    expect(groupService.getRandom).toHaveBeenCalledWith(1, 2);
    expect(h.component.form().get('name')?.value).toBe('Random cohort');
    expect(h.component.registryId()).toBe(4);
  });

  it("shows an edited group's IIS instead of a selector, and keeps it", async () => {
    const group = aGroup({id: 3, name: 'Flu cohort', immunizationRegistry: registries[1]});
    const h = await render(group);
    groupService.putGroup.and.returnValue(of(group));

    expect(footerOrder(h)).toEqual(['Cancel', 'Save changes']);
    expect(h.text('.registry-fixed')).toBe('IIS B');

    h.component.applyJson({name: 'Renamed', immunizationRegistry: {id: 2}});
    h.component.submit();

    const put = groupService.putGroup.calls.mostRecent().args[2];
    expect([put.name, put.immunizationRegistry]).toEqual(['Renamed', registries[1]]);
  });

  it('says an edited group has no remote IIS, and sends none', async () => {
    const group = aGroup({id: 3, name: 'Local only'});
    const h = await render(group);
    groupService.putGroup.and.returnValue(of(group));

    expect(h.text('.registry-fixed')).toBe('No remote IIS');
    h.component.submit();

    expect(groupService.putGroup.calls.mostRecent().args[2].immunizationRegistry).toBeUndefined();
  });

  it("keeps an edited group's IIS the store does not know", async () => {
    const elsewhere = aRegistry({id: 9, name: 'Other user IIS'});
    const group = aGroup({id: 3, immunizationRegistry: elsewhere});
    const h = await render(group);
    groupService.putGroup.and.returnValue(of(group));

    expect(h.text('.registry-fixed')).toBe('Other user IIS');
    h.component.submit();

    expect(groupService.putGroup.calls.mostRecent().args[2].immunizationRegistry).toEqual(elsewhere);
  });

  it('applies edited JSON to the form', async () => {
    const h = await render();
    h.component.registryId.set(2);
    h.component.applyJson({name: 'From JSON'});
    expect(h.component.form().get('name')?.value).toBe('From JSON');
    // JSON without an IIS leaves the pick alone.
    expect(h.component.registryId()).toBe(2);
  });

  it('loads the IIS connections', async () => {
    const h = await render();
    const dispatch = spyOn(h.store, 'dispatch');
    // The rendered form dispatched before the spy: a second one shows it.
    TestBed.createComponent(GroupFormComponent);
    expect(dispatch).toHaveBeenCalledWith(RegistryActions.loadRegistries());
  });
});
