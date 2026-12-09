import {Routes} from '@angular/router';

export const SCHOOL_CLASS_ROUTES: Routes = [
  {
    // One class's dashboard, as a group's page (groups/:groupId/details).
    path: ':groupId/details',
    loadComponent: () =>
      import('./school-class-details/school-class-details.component').then((m) => m.SchoolClassDetailsComponent),
  },
  {
    path: '',
    loadComponent: () =>
      import('./school-class-dashboard/school-class-dashboard.component').then((m) => m.SchoolClassDashboardComponent),
    // The picked class is part of the url (`school-classes/:groupId`), as on the groups dashboard.
    children: [{path: ':groupId', children: []}],
  },
];
