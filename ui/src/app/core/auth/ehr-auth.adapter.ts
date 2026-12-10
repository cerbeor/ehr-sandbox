import {HttpRequest} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {AuthAdapter} from '@cerbeor/sandbox-ui/core';
import {Store} from '@ngrx/store';
import {filter, map, Observable, take, tap} from 'rxjs';
import {TokenStorageService} from '../services';
import {AuthActions} from '../store/auth/auth.actions';
import {selectSessionStatus, selectUsername} from '../store/auth/auth.selectors';

/**
 * Endpoints that proxy a *remote* IIS. A 401 from these means the registry
 * rejected its configured credentials — not that this app's session ended —
 * so it must not sign the user out. Connection checks on the settings page
 * are expected to fail this way.
 */
export const REMOTE_REGISTRY_PATTERNS = [
  /\/registry\/\d+\/\$auth$/,
  /\/registry\/\d+\/\$connectivity$/,
  /\/registry\/\d+\/metadata$/,
  /\/fhir-client(\/|$|\?)/,
];

/**
 * Failures the caller reports itself, so a global toast would be noise:
 * connection checks against a remote registry (the settings page reports the
 * outcome inline), and adding a patient to a group (the add dialog shows why,
 * and offers to send a patient the IIS does not know), and reading a SMART
 * Health Link or a QR code, or fetching a remote history (the page or
 * dialog shows why). Deleting a registry is matched on its method too, in
 * `isSilentError`: the settings page says why the backend refused.
 */
export const SILENT_ERROR_PATTERNS = [
  /\/registry\/\d+\/\$auth$/,
  /\/registry\/\d+\/\$connectivity$/,
  /\/registry\/\d+\/metadata$/,
  /\/groups\/\d+\/\$add$/,
  /\/\$(read|import)-sh-link$/,
  /\/\$fetchAndLoad$/,
  /\/\$qrCodeRead$/,
];

function path(req: HttpRequest<unknown>): string {
  return req.url.split('?')[0];
}

/** True when the error interceptor should leave reporting to the caller. */
export function isSilentError(req: HttpRequest<unknown>): boolean {
  if (req.method === 'DELETE' && /\/registry\/\d+$/.test(path(req))) {
    return true;
  }
  return SILENT_ERROR_PATTERNS.some((pattern) => pattern.test(path(req)));
}

/** EHR's auth for the shared library: a JWT bearer token, session state in NgRx. */
@Injectable()
export class EhrAuthAdapter implements AuthAdapter {
  private readonly store = inject(Store);
  private readonly tokens = inject(TokenStorageService);

  readonly username = this.store.selectSignal(selectUsername);

  /**
   * On a reload the store starts empty while the session probe is in flight,
   * so this waits for the probe to settle rather than reading `authenticated`
   * immediately — otherwise a signed-in user is redirected to the login page.
   *
   * The probe is only started when the session is still unknown. Re-probing an
   * already-established session would undo a fresh login on backends whose
   * `/auth/user` does not confirm it.
   */
  ensureSession(): Observable<boolean> {
    return this.store.select(selectSessionStatus).pipe(
      tap((status) => {
        if (status.unknown) {
          this.store.dispatch(AuthActions.restoreSession());
        }
      }),
      filter((status) => status.resolved),
      take(1),
      map((status) => status.authenticated),
    );
  }

  decorateRequest(req: HttpRequest<unknown>): HttpRequest<unknown> {
    const token = this.tokens.getToken();
    return token ? req.clone({headers: req.headers.set('Authorization', `Bearer ${token}`)}) : req;
  }

  logout(): void {
    this.store.dispatch(AuthActions.logout());
  }

  sessionExpired(): void {
    this.store.dispatch(AuthActions.sessionExpired());
  }

  /**
   * The session probe must not trigger a redirect loop, and a remote
   * registry's rejection is not this app's session expiring.
   */
  isForeignAuthFailure(req: HttpRequest<unknown>): boolean {
    return req.url.endsWith('/auth/user') || REMOTE_REGISTRY_PATTERNS.some((pattern) => pattern.test(path(req)));
  }
}
