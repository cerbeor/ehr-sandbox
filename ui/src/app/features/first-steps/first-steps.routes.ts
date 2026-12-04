import {Routes} from '@angular/router';

export const FIRST_STEPS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./first-steps.component').then(m => m.FirstStepsComponent),
    // The tutorial picks the tenant and facility in its own steps: the top bar's selectors stand aside.
    data: {tutorial: true},
  },
];
