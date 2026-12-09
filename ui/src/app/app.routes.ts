import {Routes} from '@angular/router';
import {authGuard} from '@cerbeor/sandbox-ui/core';
import {facilityGuard} from './core/guards/facility.guard';
import {tenantGuard} from './core/guards/tenant.guard';
import {MainLayoutComponent} from './shared/layout/main-layout/main-layout.component';

/**
 * Tenant and facility context live in the url:
 *   /t/:tenantId/f/:facilityId/dashboard/patients/:patientId
 *
 * Context-free pages (home, tenants) are mounted at the root, under
 * /t/:tenantId and under /t/:tenantId/f/:facilityId, so navigating to them
 * preserves whatever context is already selected — the IIS Sandbox approach,
 * extended one level for facilities.
 */
const CONTEXT_FREE_ROUTES: Routes = [
  {
    path: 'home',
    loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
  },
  {
    path: 'tenants',
    loadChildren: () => import('./features/tenant/tenant.routes').then((m) => m.TENANT_ROUTES),
  },
  {
    path: 'settings',
    loadChildren: () =>
      import('./features/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
  },
];

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'first-steps',
        loadChildren: () => import('./features/first-steps/first-steps.routes').then(m => m.FIRST_STEPS_ROUTES),
      },
      {
        path: 'vxu-steps',
        loadChildren: () => import('./features/vxu-steps/vxu-steps.routes').then(m => m.VXU_STEPS_ROUTES),
      },
      {
        path: 'group-steps',
        loadChildren: () => import('./features/group-steps/group-steps.routes').then(m => m.GROUP_STEPS_ROUTES),
      },
      ...CONTEXT_FREE_ROUTES,
      {
        path: 't/:tenantId',
        canActivate: [tenantGuard],
        children: [
          ...CONTEXT_FREE_ROUTES,
          {
            path: 'clinicians',
            loadChildren: () =>
              import('./features/clinician/clinician.routes').then((m) => m.CLINICIAN_ROUTES),
          },
          {
            path: 'facilities',
            loadChildren: () =>
              import('./features/facility/facility.routes').then((m) => m.FACILITY_ROUTES),
          },
          {
            path: 'f/:facilityId',
            canActivate: [facilityGuard],
            children: [
              ...CONTEXT_FREE_ROUTES,
              {
                path: 'dashboard',
                loadChildren: () =>
                  import('./features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
              },
              {
                path: 'facility',
                loadComponent: () =>
                  import(
                    './features/facility/facility-dashboard/facility-dashboard.component'
                    ).then((m) => m.FacilityDashboardComponent),
              },
              {
                path: 'patients',
                loadChildren: () =>
                  import('./features/patient/patient.routes').then((m) => m.PATIENT_ROUTES),
              },
              {
                path: 'groups',
                loadChildren: () => import('./features/group/group.routes').then(m => m.GROUP_ROUTES),
              },
              {
                path: 'school-classes',
                loadChildren: () =>
                  import('./features/school-class/school-class.routes').then((m) => m.SCHOOL_CLASS_ROUTES),
              },
              {
                path: 'school-students',
                loadComponent: () =>
                  import('./features/school-student/school-students.component').then((m) => m.SchoolStudentsComponent),
              },
              {
                path: 'messaging',
                loadChildren: () => import('./features/messaging/messaging.routes').then(m => m.MESSAGING_ROUTES),
              },
              {
                path: 'fhir',
                loadChildren: () => import('./features/fhir/fhir.routes').then(m => m.FHIR_ROUTES),
              },
              {
                path: 'subscription',
                loadChildren: () =>
                  import('./features/subscription/subscription.routes').then((m) => m.SUBSCRIPTION_ROUTES),
              },
              {
                path: 'sh-links',
                loadChildren: () => import('./features/sh-links/sh-links.routes').then((m) => m.SH_LINKS_ROUTES),
              },
              {
                path: 'feedback',
                loadComponent: () =>
                  import('./features/quality/feedback-page.component').then((m) => m.FeedbackPageComponent),
              },
              {
                path: 'ack',
                loadComponent: () =>
                  import('./features/quality/ack-page.component').then((m) => m.AckPageComponent),
              },
              {
                path: 'bulk',
                loadChildren: () => import('./features/bulk-data/bulk-data.routes').then(m => m.BULK_DATA_ROUTES),
              },
              {path: '', redirectTo: 'dashboard', pathMatch: 'full'},
            ],
          },
          {path: '', redirectTo: 'facilities', pathMatch: 'full'},
        ],
      },
      {path: '', redirectTo: 'home', pathMatch: 'full'},
    ],
  },
  {path: '**', redirectTo: ''},
];
