import {aRegistry} from '../../../../testing';
import {RegistryActions} from './registry.actions';
import {initialState, reducer, RegistryState} from './registry.reducer';

function loaded(state: RegistryState, ...ids: {id: number; default?: boolean}[]): RegistryState {
  return reducer(state, RegistryActions.loadRegistriesSuccess({registries: ids.map((r) => aRegistry(r))}));
}

describe('registry reducer: the current registry on load', () => {
  it('picks the registry flagged as default', () => {
    expect(loaded(initialState, {id: 1}, {id: 2, default: true}).selectedId).toBe(2);
  });

  it('picks the first registry when none is flagged as default', () => {
    expect(loaded(initialState, {id: 3, default: false}, {id: 4}).selectedId).toBe(3);
  });

  it('keeps the pick across reloads', () => {
    const picked = reducer(loaded(initialState, {id: 1, default: true}, {id: 2}), RegistryActions.selectRegistry({registryId: 2}));
    expect(loaded(picked, {id: 1, default: true}, {id: 2}).selectedId).toBe(2);
  });

  it('drops a pick that no longer exists', () => {
    const picked = reducer(initialState, RegistryActions.selectRegistry({registryId: 9}));
    expect(loaded(picked, {id: 5}).selectedId).toBe(5);
  });

  it('has none when there are no registries', () => {
    expect(loaded(initialState).selectedId).toBeNull();
  });
});
