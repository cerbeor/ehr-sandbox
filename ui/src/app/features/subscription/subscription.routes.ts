import {Routes} from '@angular/router';

export const SUBSCRIPTION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./subscription-page.component').then((m) => m.SubscriptionPageComponent),
  },
];
