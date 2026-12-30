import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'view/:id', loadComponent: () => import('./features/dashboards/viewer').then(m => m.Viewer) },
  { path: '', loadComponent: () => import('./app').then(m => m.App) },
];
