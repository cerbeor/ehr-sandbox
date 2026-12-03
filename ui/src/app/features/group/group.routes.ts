import {Routes} from '@angular/router';

export const GROUP_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./group-dashboard/group-dashboard.component').then((m) => m.GroupDashboardComponent),
    // The selected group is part of the url, so the dashboard stays mounted
    // while :groupId changes (as the facility dashboard does for patients).
    children: [{path: ':groupId', children: []}],
  },
];
