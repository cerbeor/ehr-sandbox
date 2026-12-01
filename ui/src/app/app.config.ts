import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {ApplicationConfig, isDevMode, provideZoneChangeDetection} from '@angular/core';
import {provideAnimationsAsync} from '@angular/platform-browser/animations/async';
import {provideRouter, withComponentInputBinding, withRouterConfig} from '@angular/router';
import {provideEffects} from '@ngrx/effects';
import {provideRouterStore} from '@ngrx/router-store';
import {provideStore} from '@ngrx/store';
import {provideStoreDevtools} from '@ngrx/store-devtools';
import {MessageService} from 'primeng/api';
import {DialogService} from 'primeng/dynamicdialog';

import {routes} from './app.routes';
import {authInterceptor, errorInterceptor, provideSandboxCore} from '@cerbeor/sandbox-ui/core';
import {EhrAuthAdapter, isSilentError} from './core/auth';
import {metaReducers, reducers} from './core/store';
import {appEffects} from './core/store/effects';
import {provideSandboxTheme} from '@cerbeor/sandbox-ui/theme';
import {provideSandboxLayout} from '@cerbeor/sandbox-ui/layout';
import {EhrShellContext} from './shared/layout/ehr-shell-context';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({eventCoalescing: true}),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Nested :tenantId / :facilityId params must be visible to child routes.
      withRouterConfig({paramsInheritanceStrategy: 'always'}),
    ),
    provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
    provideSandboxCore({auth: EhrAuthAdapter, errorToast: {silent: isSilentError}}),
    provideSandboxLayout({context: EhrShellContext}),
    provideAnimationsAsync(),
    provideStore(reducers, {metaReducers}),
    provideEffects(appEffects),
    provideRouterStore(),
    provideStoreDevtools({maxAge: 25, logOnly: !isDevMode(), connectInZone: true}),
    MessageService,
    DialogService,
    // cssLayer: must match the @layer order declared in styles.scss.
    provideSandboxTheme({primary: 'indigo', storageKey: 'ehr-color-scheme', cssLayer: true}),
  ],
};
