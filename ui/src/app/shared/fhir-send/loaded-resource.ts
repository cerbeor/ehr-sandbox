import {WritableSignal} from '@angular/core';
import {Observable, Subscription} from 'rxjs';

/** Text the backend builds for an editor (a FHIR resource, a bundle), with its loading state. */
export interface LoadedResource {
  text: string;
  loading: boolean;
  error: string | null;
}

export const NOT_LOADED: LoadedResource = {text: '', loading: false, error: null};

/** Loads `source` into `target`; a failure keeps the editor empty and says why. */
export function loadInto(target: WritableSignal<LoadedResource>, source: Observable<string>): Subscription {
  target.set({...NOT_LOADED, loading: true});
  return source.subscribe({
    next: (text) => target.set({text, loading: false, error: null}),
    error: (error: unknown) =>
      target.set({text: '', loading: false, error: `The backend could not build it: ${describe(error)}`}),
  });
}

function describe(error: unknown): string {
  const e = error as {error?: unknown; message?: string};
  if (typeof e?.error === 'string' && e.error) {
    return e.error;
  }
  return e?.message ?? String(error);
}
