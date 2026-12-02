import {Routes} from '@angular/router';

export const FHIR_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./fhir-server.component').then((m) => m.FhirServerComponent),
  },
];
