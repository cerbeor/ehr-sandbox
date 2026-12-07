import {Routes} from '@angular/router';

export const SCHOOL_CLASS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./school-class-dashboard/school-class-dashboard.component').then((m) => m.SchoolClassDashboardComponent),
    // The picked class is part of the url (`school-classes/:groupId`), as on the groups dashboard.
    children: [{path: ':groupId', children: []}],
  },
];
