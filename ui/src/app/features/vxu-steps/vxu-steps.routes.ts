import {Routes} from '@angular/router';
export const VXU_STEPS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./vxu-steps.component').then(m => m.VxuStepsComponent),
    // The tutorial picks the tenant and facility in its own steps: the top bar's selectors stand aside.
    data: {tutorial: true},
  },
];
