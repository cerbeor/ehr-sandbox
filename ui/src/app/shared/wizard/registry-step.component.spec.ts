import {HttpErrorResponse, HttpResponse} from '@angular/common/http';
import {Confirmation, ConfirmationService, MessageService} from 'primeng/api';
import {of, throwError} from 'rxjs';
import {aRegistry, ComponentHarness, recordDispatches, renderComponent} from '../../../testing';
import {ImmunizationRegistryService} from '../../core/services';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {RegistryStepComponent} from './registry-step.component';

describe('RegistryStepComponent', () => {
  const registries = [aRegistry({id: 1, name: 'Default IIS', default: true}), aRegistry({id: 2, name: 'Other IIS'})];

  function active(h: {query: (s: string) => HTMLElement | null}) {
    return h.query('.registry--active .registry-name')?.textContent?.trim();
  }

  it('highlights the current registry on entry', async () => {
    const h = await renderComponent(RegistryStepComponent, {inputs: {registries, currentRegistryId: 1}});

    expect(active(h)).toBe('Default IIS');
  });

  it('highlights nothing when there is no current registry', async () => {
    const h = await renderComponent(RegistryStepComponent, {inputs: {registries}});

    expect(h.query('.registry--active')).toBeNull();
  });

  it('reports the picked registry so the host can make it current', async () => {
    const h = await renderComponent(RegistryStepComponent, {inputs: {registries, currentRegistryId: 1}});
    const picked: number[] = [];
    h.component.registrySelected.subscribe((r) => picked.push(r.id!));

    h.queryAll<HTMLButtonElement>('.registry')[1].click();
    h.detectChanges();

    expect(picked).toEqual([2]);
    expect(active(h)).toBe('Other IIS');
  });

  it('reports a newly saved registry too', async () => {
    const h = await renderComponent(RegistryStepComponent, {inputs: {registries}});
    const picked: number[] = [];
    h.component.registrySelected.subscribe((r) => picked.push(r.id!));

    h.component.startNewRegistry();
    h.component.onRegistrySaved(aRegistry({id: 9, name: 'New IIS'}));

    expect(picked).toEqual([9]);
    expect(h.component.selectedRegistryId()).toBe(9);
  });

  describe('Delete', () => {
    let registryService: jasmine.SpyObj<ImmunizationRegistryService>;

    async function render(): Promise<ComponentHarness<RegistryStepComponent>> {
      registryService = jasmine.createSpyObj<ImmunizationRegistryService>('ImmunizationRegistryService', ['deleteImmRegistry']);
      return renderComponent(RegistryStepComponent, {
        inputs: {registries, currentRegistryId: 2},
        providers: [{provide: ImmunizationRegistryService, useValue: registryService}],
      });
    }

    /** Clicks the form's Delete and accepts the confirm dialog. */
    function deleteAccepted(h: ComponentHarness<RegistryStepComponent>) {
      const injector = h.fixture.debugElement.injector;
      const confirm = spyOn(injector.get(ConfirmationService), 'confirm').and.callFake((confirmation: Confirmation) => {
        confirmation.accept?.();
        return injector.get(ConfirmationService);
      });
      const toast = spyOn(injector.get(MessageService), 'add');
      const dispatched = recordDispatches(h.store);
      h.queryAll<HTMLButtonElement>('app-registry-form button').find((b) => b.textContent?.trim() === 'Delete')!.click();
      h.detectChanges();
      return {confirm, toast, dispatched};
    }

    it('deletes the registry once confirmed, as the settings page does, and clears the selection', async () => {
      const h = await render();
      registryService.deleteImmRegistry.and.returnValue(of(new HttpResponse<string>({status: 200})));

      const {confirm, toast, dispatched} = deleteAccepted(h);

      expect(confirm).toHaveBeenCalledWith(jasmine.objectContaining({header: 'Delete registry'}));
      expect(registryService.deleteImmRegistry).toHaveBeenCalledOnceWith(2);
      expect(dispatched.actions).toContain(RegistryActions.deleteRegistrySuccess({registryId: 2}));
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({severity: 'success', summary: 'Registry deleted'}));
      expect(h.component.selectedRegistryId()).toBeUndefined();
    });

    it('says why the backend refused, and keeps the registry selected', async () => {
      const h = await render();
      registryService.deleteImmRegistry.and.returnValue(
        throwError(() => new HttpErrorResponse({status: 409, error: 'This IIS connection is still used by group Cohort'})),
      );

      const {toast, dispatched} = deleteAccepted(h);

      expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        severity: 'error',
        summary: 'Registry not deleted',
        detail: 'This IIS connection is still used by group Cohort',
      }));
      expect(dispatched.actions).toEqual([]);
      expect(h.component.selectedRegistryId()).toBe(2);
    });
  });
});
