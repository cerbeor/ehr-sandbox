import {Routes} from '@angular/router';

export const SH_LINKS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./sh-links-page.component').then((m) => m.ShLinksPageComponent),
  },
];
