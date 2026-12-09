import {Routes} from '@angular/router';
export const GROUP_STEPS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./group-steps.component').then((m) => m.GroupStepsComponent),
    // The tutorial picks the tenant and facility in its own steps: the top bar's selectors stand aside.
    data: {tutorial: true},
  },
];
