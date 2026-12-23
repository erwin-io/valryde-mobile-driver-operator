# Valryde Operator (`valryde-mobile-driver-operator`)

Valryde Operator is the shared Ionic/Angular/Capacitor mobile application planned for VALRYDE Driver and Operator users. It uses role-adaptive navigation in one codebase and consumes server-authorized VALRYDE API and tracking contracts.

## Repository

- Local workspace: `C:\Development\valryde\valryde-mobile-driver-operator`
- GitHub: `https://github.com/erwin-io/valryde-mobile-driver-operator`
- Expected remote: `https://github.com/erwin-io/valryde-mobile-driver-operator.git`
- Default branch: `main`

Do not initialize a replacement repository, clone over this workspace, or commit directly to protected `main`.

## Current state

The frontend foundation and D1–D7 are merged, including the Driver authorized-vehicle route/direction detail, static official MapLibre geometry and Android Capacitor platform. D8–D10 Driver directory, assignment, partial group membership and Driver counts are in PR #7 against Agent A's approved G1 contract; live integration remains gated until API PR #12 merges. D11 remains gated until fixture PR #15 merges.

## Ownership

- Agent: D — Driver/Operator Mobile
- Stable MVP checklist IDs: 38–55
- Roles: `DRIVER`, `OPERATOR`
- Canonical status: `docs/agent-status/AGENT_D_STATUS.md`
- Shared reporting policy: `docs/00_SHARED_AGENT_STATUS_REPORTING_POLICY.md`
- Agent handoff: `handoffs/AGENT_D_DRIVER_OPERATOR_HANDOFF.md`

## Planned stack

- Ionic Framework
- Angular
- Capacitor
- TypeScript
- MapLibre for approved map views

Versions are pinned exactly in `package.json` and locked by `package-lock.json`.

## Application source structure

`src/app/` follows the project’s standalone Angular/Ionic component convention:

- `core/`: session, authorization, API, token and realtime services/types.
- `features/auth/`, `features/account/`: authentication and shared account workflows.
- `features/driver/`, `features/operator/`: role-specific screens, shells and supporting code.
- `features/foundation/`: development-only foundation preview.
- `shared/`: reusable UI components, presentation helpers and shared styles.

Each production page/component has its own directory with a TypeScript controller and matching external HTML template. Styles specific to one component live beside it as SCSS; identical authentication form and role-tab styles are shared in `shared/styles/` and retain Angular component scoping. Components that require no independent styles do not need empty SCSS files. The root app component keeps its template and stylesheet at the app root. Component tests stay colocated; multi-page feature tests remain at the feature level.

Run `npm run test:structure` to validate these conventions. The same check is included in `npm run check` and CI.

## Architecture boundaries

- One application, with strict role-adaptive navigation and backend-authoritative RBAC.
- Installed GPS hardware, not phone GPS, is the authoritative vehicle-location source.
- Traccar remains private behind backend/Tracking Bridge contracts.
- Realtime requires an approved scoped Vercel-hosted native WebSocket contract and authorized REST reconciliation.
- Admin owns canonical route geometry; Operator workflows may assign approved directions or request changes.
- No booking, dispatch, fare, revenue, or driver-scoring features are approved for MVP.

## Documentation

- `docs/architecture/ROLE_MATRIX.md`
- `docs/architecture/FLEET_MANAGEMENT_MODULES.md`
- `docs/ui-ux/ROLE_BASED_NAVIGATION.md`
- `docs/ui-ux/SCREEN_INVENTORY.md`
- `docs/ui-ux/USER_FLOWS.md`
- `docs/ui-ux/DESIGN_SYSTEM.md`
- `docs/ui-ux/IONIC_COMPONENT_CATALOG.md`
- `docs/integration/API_CONTRACT_MATRIX.md`
- `docs/integration/VEHICLE_DRIVER_ASSOCIATION_WORKFLOW.md`
- `docs/integration/GPS_APPLICATION_WORKFLOW.md`
- `docs/integration/TRACKING_INTEGRATION_GATES.md`
- `docs/testing/SCREEN_AND_USER_FLOW_ACCEPTANCE_CRITERIA.md`
- `docs/ui-ux/SURFACE_CLASSIFICATION.md`
- `docs/architecture/BUNDLE_BUDGET.md`
- `docs/testing/ACCOUNT_SESSION_INTEGRATION.md`
- `docs/testing/DRIVER_GROUP_MANAGEMENT.md`
- `docs/evidence/frontend-foundation/` (screenshot evidence)

## Directive deliverable mapping

The Agent D development directive (§11) lists documents by alternate names. On Tech Lead decision (2026-10-21), the accepted UX contract files keep their names and are not duplicated.

| Directive deliverable | Canonical document |
|---|---|
| `docs/ui-ux/DESIGN_SYSTEM.md` | `docs/ui-ux/DESIGN_SYSTEM.md` |
| `docs/ui-ux/ROLE_NAVIGATION.md` | `docs/ui-ux/ROLE_BASED_NAVIGATION.md` |
| `docs/ui-ux/SCREEN_INVENTORY.md` | `docs/ui-ux/SCREEN_INVENTORY.md`; scope per surface in `docs/ui-ux/SURFACE_CLASSIFICATION.md` |
| `docs/ui-ux/OPERATOR_FLOWS.md` | `docs/ui-ux/USER_FLOWS.md`: "Operator …" sections, plus "Session and role resolution" and "Offline, resume and session failure" |
| `docs/ui-ux/DRIVER_FLOWS.md` | `docs/ui-ux/USER_FLOWS.md`: "Driver …" sections, plus the same shared sections |
| `docs/ui-ux/COMPONENT_CATALOG.md` | `docs/ui-ux/IONIC_COMPONENT_CATALOG.md` |
| `docs/ui-ux/VISUAL_ACCEPTANCE.md` | `docs/ui-ux/DESIGN_SYSTEM.md` (principles, semantic states, accessibility), `docs/testing/SCREEN_AND_USER_FLOW_ACCEPTANCE_CRITERIA.md` ("Accessibility and device behavior"), and screenshot evidence in `docs/evidence/` |
| `docs/integration/API_CONTRACT_MATRIX.md` | `docs/integration/API_CONTRACT_MATRIX.md` |
| `docs/integration/TRACKING_INTEGRATION_GATES.md` | `docs/integration/TRACKING_INTEGRATION_GATES.md` |
| `docs/testing/ACCEPTANCE_MATRIX.md` | `docs/testing/SCREEN_AND_USER_FLOW_ACCEPTANCE_CRITERIA.md` |

## Setup status

Requires Node `24.15.0` (see `.nvmrc`; Angular CLI 22 needs `^22.22.3` or `>=24.15.0`).

```bash
npm ci
npm run check   # lint, unit tests, production build
npm start       # dev server; /foundation/driver and /foundation/operator preview role homes (development only)
npm run cap:sync
```

### Development and production environments

- **Local Ionic/web development:** `src/environments/environment.ts` uses `/api`; `npm start` (or `ionic serve` / `npx ng serve --configuration development`) proxies to the hosted VALRYDE API at `https://valryde-api.vercel.app` by default, through `proxy.conf.mjs` with TLS verification. No local API is required. For explicit local full-stack debugging in PowerShell, run `$env:VALRYDE_API_URL = "http://127.0.0.1:3000"` before `npm start`; remove the override with `Remove-Item Env:VALRYDE_API_URL` to restore the hosted default. The external WebSocket is disabled in development and the foundation preview is enabled.
- **Production mobile build:** Angular replaces that file with `src/environments/environment.prod.ts`. It uses `https://valryde-api.vercel.app/api` and `wss://valryde-services-valryde-websocket.vercel.app/api/ws` with the exact trusted gateway origin. The foundation preview is disabled. Endpoint selection is made at build time, not by detecting Capacitor or the running browser.

```bash
npm run build -- --configuration production
npx cap sync android
npx cap open android
```

The Angular workspace project is named `app` so bare `ionic serve` and `ionic build` resolve the standard Ionic CLI targets without a project flag. The build output is explicitly preserved at `dist/valryde-operator/browser` for Capacitor. Production is the default Angular build configuration; development is the default serve configuration. Use the development server for a local browser. The production artifact is for native mobile distribution, not public web hosting; existing API/gateway origin restrictions are unchanged.

Sessions: access tokens stay in memory. On native builds only the refresh token is persisted, in OS-backed secure storage (iOS Keychain `whenUnlockedThisDeviceOnly`, never iCloud-synced; Android KeyStore AES-GCM) via `@aparajita/capacitor-secure-storage`. Browsers persist nothing, so a reload signs out. The production build already selects the device-reachable hosted API; see `docs/testing/ACCOUNT_SESSION_INTEGRATION.md`. Before future work, read `AGENTS.md`, the handoff, reporting policy, status file and applicable documentation.

For an Android debug build, use JDK 21 and the installed Android SDK, run `npm run build`, `npm run cap:sync`, then run `.\gradlew.bat assembleDebug` from the `android` directory. The repository does not commit machine-local SDK paths. A successful APK build is not device/API integration evidence.

### Native production connectivity

Optimized Capacitor builds use the hosted VALRYDE API and the separate trusted
WebSocket gateway. Development builds and local Ionic serve keep the existing
relative /api configuration. The API CORS and gateway WebSocket Origin
allowlists must include the actual native WebView origins: https://localhost
(Android with the HTTPS scheme) and capacitor://localhost (default iOS).
The only trusted cross-origin socket is the configured Vercel gateway; scoped
REST remains authoritative and polling remains available if the socket fails.
