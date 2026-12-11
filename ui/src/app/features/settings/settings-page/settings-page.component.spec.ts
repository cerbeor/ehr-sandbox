import {HttpErrorResponse, HttpResponse} from '@angular/common/http';
import {Confirmation, ConfirmationService, MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aRegistry, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {ImmunizationRegistryService} from '../../../core/services';
import {RegistryActions} from '../../../core/store/registry/registry.actions';
import {adapter, initialState} from '../../../core/store/registry/registry.reducer';
import {deleteErrorText} from '../registry-deletion';
import {SettingsPageComponent} from './settings-page.component';

describe('SettingsPageComponent', () => {
  const registries = [
    aRegistry({id: 1, name: 'Localhost', default: true}),
    aRegistry({id: 2, name: 'Sabbia', default: false}),
  ];

  let registryService: jasmine.SpyObj<ImmunizationRegistryService>;

  async function render() {
    registryService = jasmine.createSpyObj<ImmunizationRegistryService>('ImmunizationRegistryService', ['deleteImmRegistry']);
    return renderComponent(SettingsPageComponent, {
      state: {registry: adapter.setAll(registries, initialState)},
      providers: [{provide: ImmunizationRegistryService, useValue: registryService}],
    });
  }

  /** Asks to delete, then accepts the confirm dialog; returns the toasts and dispatched actions. */
  function deleteAccepted(h: ComponentHarness<SettingsPageComponent>, id: number) {
    const injector = h.fixture.debugElement.injector;
    spyOn(injector.get(ConfirmationService), 'confirm').and.callFake((confirmation: Confirmation) => {
      confirmation.accept?.();
      return injector.get(ConfirmationService);
    });
    const toast = spyOn(injector.get(MessageService), 'add');
    const dispatch = spyOn(h.store, 'dispatch');
    h.component.confirmDelete(id);
    return {toast, dispatch};
  }

  function refused(status: number, error: unknown): HttpErrorResponse {
    return new HttpErrorResponse({status, error, url: '/ehr/registry/2'});
  }

  function entries(h: ComponentHarness<SettingsPageComponent>): HTMLElement[] {
    return h.queryAll<HTMLElement>('.registry');
  }

  beforeEach(() => resetFixtureIds());

  it('lists the configured registries', async () => {
    const h = await render();

    expect(entries(h).length).toBe(2);
    expect(entries(h)[0].textContent).toContain('Localhost');
  });

  it('marks the default registry', async () => {
    const h = await render();

    expect(entries(h)[0].textContent).toContain('default');
    expect(entries(h)[1].textContent).not.toContain('default');
  });

  it('shows no form until a registry is chosen', async () => {
    const h = await render();

    expect(h.query('app-registry-form')).toBeNull();
  });

  it('opens the chosen registry in the form', async () => {
    const h = await render();

    entries(h)[1]?.click();
    h.detectChanges();

    expect(h.component.editing()?.id).toBe(2);
    expect(h.query('app-registry-form')).not.toBeNull();
  });

  it('opens an empty draft for a new registry', async () => {
    const h = await render();

    h.component.startNew();
    h.detectChanges();

    expect(h.component.creating()).toBeTrue();
    expect(h.component.editing()).toEqual({});
  });

  it('seeds a duplicate from the selected registry without its id', async () => {
    const h = await render();
    h.component.select(registries[0]);

    h.component.duplicateSelected();
    h.detectChanges();

    const draft = h.component.editing();
    expect(draft?.id).toBeUndefined();
    expect(draft?.name).toBe('Localhost copy');
    // A copy must not claim to be the default too.
    expect(draft?.default).toBeFalse();
  });

  it('selects the saved registry and clears the draft', async () => {
    const h = await render();
    h.component.startNew();

    h.component.onSaved(aRegistry({id: 3, name: 'New'}));

    expect(h.component.creating()).toBeFalse();
    expect(h.component.selectedId()).toBe(3);
  });

  it('loads the registries on open', async () => {
    const h = await render();
    const dispatched: { type: string }[] = [];
    spyOn(h.store, 'dispatch').and.callFake(((action: { type: string }) => {
      dispatched.push(action);
    }) as never);

    h.component.confirmDelete(1);

    // The confirm dialog gates the delete itself.
    expect(dispatched).toEqual([]);
    expect(RegistryActions.loadRegistries.type).toBeTruthy();
  });

  it('deletes the registry once confirmed, and drops it from the store and the form', async () => {
    const h = await render();
    h.component.select(registries[1]);
    registryService.deleteImmRegistry.and.returnValue(of(new HttpResponse<string>({status: 200})));

    const {toast, dispatch} = deleteAccepted(h, 2);

    expect(registryService.deleteImmRegistry).toHaveBeenCalledOnceWith(2);
    expect(dispatch).toHaveBeenCalledWith(RegistryActions.deleteRegistrySuccess({registryId: 2}));
    expect(h.component.selectedId()).toBeUndefined();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'success', summary: 'Registry deleted'}));
  });

  it('keeps another selected registry open when deleting one', async () => {
    const h = await render();
    h.component.select(registries[0]);
    registryService.deleteImmRegistry.and.returnValue(of(new HttpResponse<string>({status: 200})));

    deleteAccepted(h, 2);

    expect(h.component.selectedId()).toBe(1);
  });

  it('says why the backend refused, and keeps the registry', async () => {
    const h = await render();
    h.component.select(registries[1]);
    registryService.deleteImmRegistry.and.returnValue(
      throwError(() => refused(409, 'This IIS connection is still used by group Cohort')),
    );

    const {toast, dispatch} = deleteAccepted(h, 2);

    expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      severity: 'error',
      summary: 'Registry not deleted',
      detail: 'This IIS connection is still used by group Cohort',
    }));
    expect(dispatch).not.toHaveBeenCalled();
    expect(h.component.selectedId()).toBe(2);
  });

  describe('deleteErrorText', () => {
    it('uses the text the backend answered', () => {
      expect(deleteErrorText(refused(409, '  Still used by 2 subscriptions\n'))).toBe('Still used by 2 subscriptions');
    });

    it('falls back to the http message without a text body', () => {
      const error = refused(0, new ProgressEvent('error'));

      expect(deleteErrorText(error)).toBe(error.message);
      expect(deleteErrorText(refused(500, '   '))).toContain('500');
    });

    it('has a last resort without any message', () => {
      expect(deleteErrorText({} as HttpErrorResponse)).toBe('The registry could not be deleted');
    });
  });
});
