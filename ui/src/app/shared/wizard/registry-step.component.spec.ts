import {aRegistry, renderComponent} from '../../../testing';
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
});
