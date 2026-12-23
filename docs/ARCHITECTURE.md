# Architecture

RostIfy is a single-repository, two-package application:

```
client/                 React 18 + Vite SPA (JavaScript, hand-written CSS)
  src/
    api/                fetch wrapper + CSV download helper
    components/         ui primitives, hand-built SVG charts, app shell
    context/            AuthContext (session), UiContext (month + toast + theme)
    hooks/              useFetch
    pages/              one component per screen (Login + 10 app screens)
    styles/             single hand-written design system (light + dark themes)
    utils/              UTC-free date helpers, labels, colours
server/                 Express 4 REST API (CommonJS)
  src/
    config/             env loading, Mongo connection
    models/             Mongoose schemas (16 collections)
    middleware/         auth (JWT + roles), error handler, rate limit
    routes/             /api router + role guards
    controllers/        HTTP parsing / response shaping only
    services/           all business, scheduling and validation logic
    seed/               idempotent demo dataset
    utils/              date math, errors, scope helpers
  tests/                Vitest + Supertest (real MongoDB test database)
docs/                   this folder + PLAN.md
```

In production the Express server also serves the built SPA from `client/dist`
(`app.js` static middleware + SPA fallback for non-`/api` GET requests), so the
whole product runs as one origin. In development Vite runs on `:5173` and proxies
`/api` to `:4000`.

## Layering

`routes → controllers → services → models`

- **Routes** (`server/src/routes/index.js`) only declare paths, the login rate
  limiter and `requireAuth` / `requireManager` / `requireStaff` guards.
- **Controllers** parse request input, resolve the caller's scope and call one
  service function. They contain no scheduling or validation math.
- **Services** are the only place where rules live:
  - `context.service.js` — loads a month's context (active rules, employees,
    pods, brands, service lines, allocations, approved leave, availability
    overrides, holidays) into maps once per request/roster operation.
  - `calendar.service.js` — operating-day and required-staff resolution.
  - `scheduler.service.js` — deterministic roster generation.
  - `validation.service.js` — hard/soft conflict detection + summaries.
  - `coverage.service.js` — eligibility-aware coverage from actual assignments.
  - `roster.service.js` — draft/validated/published lifecycle, versions,
    entry edits, conflict persistence, suggestions.
  - `leave.service.js`, `allocation.service.js`, `audit.service.js`,
    `dashboard.service.js`.
  - `bootstrap.service.js` — startup safety net: seeds an empty database and
    ensures the documented demo accounts exist/are repaired once (tracked in
    `AuditLog`) so hosted demo logins work without shell access.
- **Models** are Mongoose schemas with `timestamps: true`. No business logic in
  controllers or React components.

## Authentication and authorization

- Login (`POST /api/auth/login`) verifies a bcrypt hash (`bcryptjs`) and signs a
  JWT (`jsonwebtoken`, default 12h) stored in the httpOnly cookie `rostify_session`
  (`SameSite=Lax`, `Secure` when `NODE_ENV=production`). The token is also
  returned once in the JSON body for non-browser clients; `requireAuth` accepts
  `Authorization: Bearer <token>` as a fallback.
- Every authenticated request re-loads the user from MongoDB (so disabling an
  account takes effect immediately) and attaches `req.user`
  `{ id, name, email, role, pod, employee, active, podName }`.
- Roles: `manager` (organisation-wide), `pod_lead` (own pod only) and
  `employee` (own monthly roster only).
  - `requireManager` middleware guards every mutating endpoint except
    suggestions and leave requests, plus audit log and user admin.
  - `requireStaff` blocks employee accounts from staff screens/endpoints.
  - Pod-lead scoping is also applied inside services/controllers: employee,
    pod, allocation, leave, report and dashboard queries filter by `req.user.pod`;
    roster reads return only that pod's employees; roster generate/validate/publish
    and conflict acknowledgement return 403 for pod leads. A pod lead requesting
    another pod's filter gets 403, not silent data leakage.
  - Leaving a UI route or button hidden is cosmetic; the API rejects the call.
- Security middleware: `helmet` (CSP enabled in production, disabled in dev for
  Vite HMR), `cors` restricted to `CLIENT_URL` with credentials, `express.json`
  limited to 1 MB, login rate limit 30 attempts / 15 minutes (disabled in test).

## Data model

| Collection | Purpose / key relationships |
| --- | --- |
| `Pod` | Delivery pod: `code`, `name`, `lead → Employee`, `status`. |
| `Employee` | `empId`, `name`, `email`, `pod → Pod`, `designation`, `skills[]`, `weeklyOffDays[]` (0=Sun…6=Sat), `maxDailyWorkload`, `status` (`active`/`inactive`), `isPodLead`, `preferences`, `joinedOn`. |
| `Brand` | Client: `code`, `name`, `resourceModel` (`single`/`multi`), `operatingDays[]` (weekdays 0-6), `closedOnPublicHolidays`, `priority`. |
| `Process` | Service line under a client: `code`, `name`, `minStaffing`, `minStaffingByDay{}` overrides, `workloadUnits` (default 4), `operatingDays[]`, `closedOnPublicHolidays`, `shiftStart/shiftEnd`, `skillsRequired[]`. |
| `ResourceAllocation` | Employee ↔ Client ↔ Service line allocation with `workloadUnits`, `effectiveFrom/effectiveTo`, `isPrimary`, `status`. |
| `EmployeeAvailability` | Per-employee/date `available: false` overrides with reason. |
| `LeaveRequest` | `employee`, `leaveType`, `startDate`, `endDate`, `days`, `status` (`pending`/`approved`/`rejected`/`cancelled`), approval metadata. |
| `CompOff` | Comp-off credits (`available`/`used`/`expired`), tied to an employee. |
| `PublicHoliday` | `date`, `name`, `scope` (`global`/`brand`/`process`), optional `brand`/`process`. |
| `OperatingRule` | Singleton rules document (organisation name, timezone, capacity, weekly offs, fairness, policy switches). |
| `Roster` | `month` (`YYYY-MM`), `version`, `status` (`draft`/`validated`/`published`/`archived`), `summary`, `engineNotes[]`, publish metadata. |
| `RosterEntry` | One row per employee/day/assignment: `{roster, date, employee, status, brand, process, workloadUnits, source, note}`. |
| `ConflictRecord` | Persisted validation findings per roster (`type`, `severity`, `date`, `key` dedupe hash, `status` open/acknowledged, message, explanation, suggestion). |
| `RosterSuggestion` | Planner-raised suggestions (swap, extra resource, leave conflict…), open/accepted/rejected. |
| `AuditLog` | `actor`, `actorName`, `actorRole`, `action`, `entityType`, `entityId`, `entityLabel`, `before`, `after`, `meta`, `roster`. |
| `User` | Login account: `name`, `email`, `passwordHash` (bcrypt), `role`, `pod`, `employee`, `active`, `lastLoginAt`. |

All mutations of operational data go through `services/audit.service.js`
(`recordAudit`) inside the same service call, so an actor and before/after
snapshot are captured for roster, employee, pod, brand, service-line,
allocation, leave, comp-off, holiday, rule, user and conflict operations.

## Roster lifecycle

```
(no roster) ──generate──▶ draft ──validate──▶ validated ──publish──▶ published (immutable)
                             ▲                    │
                             └──regenerate/edit───┘
published ──regenerate──▶ new draft v(n+1); previous published archived on next publish
```

- Entries, conflicts and summary are stored per roster document. Editing a
  draft entry (`POST/DELETE /rosters/:id/entries`) immediately re-runs
  validation and updates summary/conflicts/coverage. Published rosters reject
  edits with HTTP 409.
- Publishing checks `blockPublishOnCritical` and open critical conflicts; if
  allowed it snapshots the roster as `published` (subsequent mutations return
  409) and archives older published versions of the same month when the new
  version is published.
- New version numbers are allocated *before* the old draft is deleted, so
  regenerating increments v1→v2→v3 and never collides with unique indexes.
- The Roster Board always opens the latest version for the selected month.
  Version numbers remain internal lifecycle/API data; the board does not show a
  version picker or version summary card.

## Dates

Every calendar value is a `YYYY-MM-DD` string; months are `YYYY-MM`. All helpers
in `server/src/utils/dates.js` and `client/src/utils/format.js` parse strings by
splitting on `-`, use `Date.UTC` only for day-of-week/arithmetic and never use
local-time parsing. This avoids timezone drift between server and browser.

## API surface

All endpoints are under `/api` and require a session except `/health`,
`/auth/login`, and `/auth/session` (a public bootstrap probe). `M` = manager only;
`S` = staff only (manager or pod lead); otherwise any authenticated user (pod
leads are scoped to their pod, employees to their own roster).

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/session` (public bootstrap), `GET /auth/me` |
| Dashboard | `GET /dashboard?month=&date=` S |
| Employees | `GET /employees`, `GET /employees/:id` S, `POST/PATCH/DELETE /employees(/:id)` M, `GET/PUT /employees/:id/availability` (PUT M) |
| Pods | `GET /pods`, `GET /pods/:id` S, `POST/PATCH/DELETE /pods(/:id)` M |
| Brands | `GET /brands`, `GET /brands/:id` S, `POST/PATCH/DELETE /brands(/:id)` M |
| Service lines | `GET /processes`, `GET /processes/:id` S, `POST/PATCH/DELETE /processes(/:id)` M |
| Allocations | `GET /allocations` S, `POST/PATCH/DELETE /allocations(/:id)` M |
| Leave / comp-off | `GET /leaves`, `POST /leaves` S, `GET /leaves/comp-offs` S, `POST /leaves/comp-offs` M, `GET /leaves/:id/impact` S, `POST /leaves/:id/approve\|reject\|cancel` M |
| Holidays | `GET /holidays` S, `POST /holidays` M, `DELETE /holidays/:id` M |
| Rosters | `GET /rosters` (own roster for employees), `GET /rosters/latest` (own for employees), `POST /rosters/generate` M, `GET /rosters/:id`, `POST /rosters/:id/validate` M, `POST /rosters/:id/publish` M, `POST /rosters/:id/entries` M, `DELETE /rosters/:id/entries/:entryId` M, `POST /rosters/:id/suggestions` S, `PATCH /suggestions/:id` M |
| Coverage | `GET /coverage?month=\|rosterId=` S, `PATCH /conflicts/:id` M (acknowledge / reopen) |
| Reports | `GET /reports/summary` S, `GET /reports/audit` M, `GET /reports/export?type=roster\|coverage\|leaves\|employees` S (CSV) |
| Settings | `GET /settings/rules` S, `PUT /settings/rules` M, `GET /settings/users` M, `POST /settings/users` M, `PATCH /settings/users/:id` M |

Errors use a consistent JSON shape `{ error: { message, details? } }` with 400
validation, 401 unauthenticated, 403 forbidden (role or pod scope), 404 missing,
409 state conflict (published roster edit, pod still staffed, duplicate code).

## Frontend

- `AuthContext` restores the session from `GET /auth/session` (public probe that returns `200` with `{ authenticated: false, user: null }` for anonymous visitors, or the user when a valid session exists), exposes `login`, `logout`,
  `isManager`. Bootstrap is abort-safe (timeout) and never reuses stale memoized auth state. A 401 from any protected request broadcasts `rostify:unauthorized`, clearing the session and returning to `/login`.
- `UiContext` owns the selected month (persisted in `localStorage` under
  `rostify.selectedMonth`), the toast queue, and the light/dark theme
  (`rostify.theme`, applied to `<html data-theme="…">`). The theme toggle is in
  the topbar; an early inline script in `client/index.html` applies the stored
  theme before first paint.
- `useFetch(fetcher, deps)` wraps loading/error/reload for page data.
- Sidebar modules: Dashboard, Roster Board, Coverage Radar, People,
  Assignments, Leave, Teams, Clients, Insights, Settings. Service-line setup
  remains in the domain model and API, but there is no standalone Processes
  page; `/processes` redirects to `/brands`. There is no What-If Lab or
  simulator module, route, API, model or service.
- Charts (`DonutChart`, `ColumnChart`, `CoverageChart`, `StackedBar`, `Legend`)
  are hand-built SVG/CSS; no chart or UI framework is used. Chart and heatmap
  colours use CSS custom properties so they follow the active theme.
- Tables, forms, modals, drawers, toasts and both themes live in
  `styles/index.css` with responsive breakpoints from 1280px down to 420px.
  Below 1024px the sidebar becomes an off-canvas drawer opened from the topbar.
- Every list, stat card and chart is derived from API responses; no placeholder
  or fake data is rendered.

## Seed dataset

`npm run seed` (from the repo root) runs `server/src/seed/seed.js`. It is
idempotent and date-relative: it seeds the current and next calendar month
around the run date, forcing `SEED_FORCE=true` to wipe and rebuild.

- 4 pods (Alpha, Bravo, Charlie, Delta) and 4 pod leads.
- 32 active + 1 inactive fictional employees (EMP-001 … EMP-033).
- 18 active brands (15 single-resource, 3 multi-resource), 36 service lines.
- 45 allocations, 37 user accounts (1 manager + 4 pod leads + 32 employee logins),
  5 public holidays, 2 comp-off credits, 5 leave requests (approved and pending).
- Rosters: current month generated, validated and published at v1 (991
  assignments, 100% coverage, 0 conflicts); next month generated as a validated
  draft v1 (931 assignments, 100% coverage, one info-level load imbalance note).
- Credentials come from `SEED_MANAGER_EMAIL`, `SEED_MANAGER_PASSWORD`,
  `SEED_LEAD_PASSWORD` (see `server/.env.example`).
