import { type Routes } from '@angular/router';

import { environment } from '../environments/environment';
import { guestGuard, roleGuard } from './core/role.guard';

// Account and security screens are identical in both role workspaces.
const accountRoutes: Routes = [
  { path: 'account', loadComponent: () => import("./features/account/account/account.page").then((module) => module.AccountPage) },
  { path: 'account/profile', loadComponent: () => import("./features/account/edit-profile/edit-profile.page").then((module) => module.EditProfilePage) },
  { path: 'account/password', loadComponent: () => import("./features/account/change-password/change-password.page").then((module) => module.ChangePasswordPage) },
  { path: 'account/email', loadComponent: () => import("./features/account/change-email/change-email.page").then((module) => module.ChangeEmailPage) },
];

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'auth/sign-in' },
  {
    path: 'auth/sign-in',
    canActivate: [guestGuard],
    loadComponent: () => import("./features/auth/sign-in/sign-in.page").then((module) => module.SignInPage),
  },
  {
    path: 'auth/register',
    canActivate: [guestGuard],
    loadComponent: () => import("./features/auth/register/register.page").then((module) => module.RegisterPage),
  },
  {
    path: 'auth/verify-email',
    loadComponent: () => import("./features/auth/verify-email/verify-email.page").then((module) => module.VerifyEmailPage),
  },
  {
    path: 'auth/forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import("./features/auth/forgot-password/forgot-password.page").then((module) => module.ForgotPasswordPage),
  },
  {
    path: 'auth/confirm-email-change',
    loadComponent: () => import("./features/auth/confirm-email-change/confirm-email-change.page").then((module) => module.ConfirmEmailChangePage),
  },
  {
    path: 'auth/reset-password',
    loadComponent: () => import("./features/auth/reset-password/reset-password.page").then((module) => module.ResetPasswordPage),
  },
  {
    path: 'role',
    loadComponent: () => import("./features/auth/role-chooser/role-chooser.page").then((module) => module.RoleChooserPage),
  },
  {
    path: 'driver',
    canActivate: [roleGuard('DRIVER')],
    loadComponent: () => import("./features/driver/driver-shell/driver-shell.component").then((module) => module.DriverShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'home', loadComponent: () => import("./features/driver/driver-home/driver-home.page").then((module) => module.DriverHomePage) },
      { path: 'map', loadComponent: () => import("./features/driver/driver-route-map/driver-route-map.page").then((module) => module.DriverRouteMapPage) },
      { path: 'group', loadComponent: () => import("./features/driver/driver-group/driver-group.page").then((module) => module.DriverGroupPage) },
      { path: 'events', loadComponent: () => import("./features/driver/driver-events/driver-events.page").then((module) => module.DriverEventsPage) },
      ...accountRoutes,
    ],
  },
  {
    path: 'operator',
    canActivate: [roleGuard('OPERATOR')],
    loadComponent: () => import("./features/operator/operator-shell/operator-shell.component").then((module) => module.OperatorShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import("./features/operator/operator-dashboard/operator-dashboard.page").then((module) => module.OperatorDashboardPage) },
      { path: 'fleet', loadComponent: () => import("./features/operator/fleet-hub/fleet-hub.page").then((module) => module.FleetHubPage) },
      { path: 'fleet/live', loadComponent: () => import("./features/operator/operator-group-live/operator-group-live.page").then((module) => module.OperatorGroupLivePage) },
      { path: 'fleet/compliance', loadComponent: () => import("./features/operator/operator-compliance/operator-compliance.page").then((module) => module.OperatorCompliancePage) },
      { path: 'fleet/jeepneys', loadComponent: () => import("./features/operator/jeepneys/jeepneys.page").then((module) => module.JeepneysPage) },
      { path: 'fleet/jeepneys/new', loadComponent: () => import("./features/operator/jeepney-form/jeepney-form.page").then((module) => module.JeepneyFormPage) },
      { path: 'fleet/jeepneys/:id', loadComponent: () => import("./features/operator/jeepney-detail/jeepney-detail.page").then((module) => module.JeepneyDetailPage) },
      { path: 'fleet/jeepneys/:id/edit', loadComponent: () => import("./features/operator/jeepney-form/jeepney-form.page").then((module) => module.JeepneyFormPage) },
      { path: 'fleet/drivers', loadComponent: () => import("./features/operator/drivers/drivers.page").then((module) => module.DriversPage) },
      { path: 'fleet/groups', loadComponent: () => import("./features/operator/groups/groups.page").then((module) => module.GroupsPage) },
      { path: 'fleet/groups/new', loadComponent: () => import("./features/operator/group-form/group-form.page").then((module) => module.GroupFormPage) },
      { path: 'fleet/groups/:id', loadComponent: () => import("./features/operator/group-detail/group-detail.page").then((module) => module.GroupDetailPage) },
      { path: 'fleet/groups/:id/edit', loadComponent: () => import("./features/operator/group-form/group-form.page").then((module) => module.GroupFormPage) },
      { path: 'transits', loadComponent: () => import("./features/operator/transits/transits.page").then((module) => module.TransitsPage) },
      { path: 'transits/summary', loadComponent: () => import("./features/operator/operator-transit-summary/operator-transit-summary.page").then((module) => module.OperatorTransitSummaryPage) },
      { path: 'transits/:routeId', loadComponent: () => import("./features/operator/transit-detail/transit-detail.page").then((module) => module.TransitDetailPage) },
      { path: 'requests', loadComponent: () => import("./features/operator/requests/requests.page").then((module) => module.RequestsPage) },
      ...accountRoutes,
    ],
  },
  ...(environment.enableFoundationPreview
    ? [
        {
          path: 'foundation/:view',
          loadComponent: () => import("./features/foundation/foundation-preview/foundation-preview.page").then((module) => module.FoundationPreviewPage),
        },
      ]
    : []),
  { path: '**', redirectTo: 'auth/sign-in' },
];
