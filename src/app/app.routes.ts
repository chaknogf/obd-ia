import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
  },
  {
    path: 'conexion',
    loadComponent: () =>
      import('./features/connection/connection.page').then((m) => m.ConnectionPage),
  },
  { path: '**', redirectTo: '' },
];
