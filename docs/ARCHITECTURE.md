# Architecture

RostIfy is a single-repository, two-package application:

```
Default Project/
â”œâ”€â”€ client/                 React 18 + Vite SPA (JavaScript, hand-written CSS)
â”‚   â””â”€â”€ src/
â”‚       â”œâ”€â”€ api/            fetch wrapper + CSV download helper
â”‚       â”œâ”€â”€ components/     ui primitives, hand-built SVG charts, app shell
â”‚       â”œâ”€â”€ context/        AuthContext (session), UiContext (month + toasts)
â”‚       â”œâ”€â”€ hooks/          useFetch
â”‚       â”œâ”€â”€ pages/          one component per sidebar module (12)
â”‚       â”œâ”€â”€ styles/         dark design system (tokens + components)
â”‚       â””â”€â”€ utils/          UTC-free date helpers, labels, colours
â”œâ”€â”€ server/                 Express 4 REST API (CommonJS)
â”‚   â”œâ”€â”€ src/
â”‚   â”‚   â”œâ”€â”€ config/         env loading, Mongo connection
â”‚   â”‚   â”œâ”€â”€ models/         Mongoose schemas (16 collections)
â”‚   â”‚   â”œâ”€â”€ middleware/     auth (JWT + roles), error handler, rate limit
â”‚   â”‚   â”œâ”€â”€ routes/         /api router + role guards
â”‚   â”‚   â”œâ”€â”€ controllers/    HTTP parsing / response shaping only
â”‚   â”‚   â”œâ”€â”€ services/       all business, scheduling and validation logic
â”‚   â”‚   â”œâ”€â”€ seed/           idempotent demo dataset
â”‚   â”‚   â””â”€â”€ utils/          date math, errors, scope helpers
â”‚   â””â”€â”€ tests/              Vitest + Supertest (real MongoDB test database)
â””â”€â”€ docs/                   this folder + PLAN.md
```

In production the Express server also serves the built SPA from `client/dist`
(`app.js` static middleware + SPA fallback for non-`/api` GET requests), so the
whole product runs as one origin. In development Vite runs on `:5173` and proxies
`/api` to `:4000`.

## Layering

`routes â†’ controllers â†’ services â†’ models`

- **Routes** (`server/src/routes/index.js`) only declare paths, the login rate
  limiter and `requireAuth` / `requireManager` guards.
- **Controllers** parse request input, resolve the caller's scope and call one
  service function. They contain no scheduling or validation math.
- **Services** are the only place where rules live:
  - `context.service.js` â€” loads a month's context (active rules, employees,
    pods, brands, processes, allocations, leaves, holidays, availability
    overrides) into maps once per request/roster operation.
  - `calendar.service.js` â€” operating-day and required-staff resolution.
  - `scheduler.service.js` â€” deterministic roster generation.
  - `validation.service.js` â€” hard/soft conflict detection + summaries.
  - `coverage.service.js` â€” eligibility-aware coverage from actual assignments.
  - `roster.service.js` â€” draft/validated/published lifecycle, versions,
    entry edits, conflict persistence, suggestions.
  - `simulation.service.js` â€” what-if change models, partial rebuild, diff,
    apply/discard.
  - `leave.service.js`, `allocation.service.js`, `audit.service.js`,
    `dashboard.service.js`.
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
- Roles: `manager` (organisation-wide) and `pod_lead` (own pod only).
  - `requireManager` middleware guards every mutating endpoint except
    suggestions and leave requests, plus simulations, audit log and user admin.
  - Pod-lead scoping is also applied inside services/controllers: employee,
    pod, allocation, leave, report and dashboard queries filter by `req.user.pod`;
    roster reads return only that pod's employees; roster generate/validate/publish
    and conflict acknowledgement return 403 for pod leads. A pod lead requesting
    another pod's filter gets 403, not silent data leakage.
  - Leaving the UI route or button hidden is cosmetic; the API rejects the call.
- Security middleware: `helmet` (CSP enabled in production, disabled in dev for
  Vite HMR), `cors` restricted to `CLIENT_URL` with credentials, `express.json`
  limited to 1 MB, login rate limit 30 attempts / 15 minutes (disabled in test).

## Data model

| Collection | Purpose / key relationships |
| --- | --- |
| `Pod` | Delivery pod: `code`, `name`, `lead â†’ Employee`, `status`. |
| `Employee` | `empId`, `name`, `email`, `pod â†’ Pod`, `designation`, `skills[]`, `weeklyOffDays[]` (0=Sunâ€¦6=Sat), `maxDailyWorkload`, `status` (`active`/`inactive`), `isPodLead`, `preferences`, `joinedOn`. |
| `Brand` | Client brand: `code`, `name`, `resourceModel` (`single`/`multi`), `operatingDays[]` (weekdays 0-6), `closedOnPublicHolidays`, `priority`. |
| `Process` | Delivery process under a brand: `code`, `name`, `minStaffing`, `minStaffingByDay{}` overrides, `workloadUnits` (default 4), `operatingDays[]`, `closedOnPublicHolidays`, `shiftStart/shiftEnd`, `skillsRequired[]`. |
| `ResourceAllocation` | Employee â†” Brand â†” Process training/allocation with `workloadUnits`, `effectiveFrom/effectiveTo`, `isPrimary`, `status`. |
| `EmployeeAvailability` | Per-employee/date `available: false` overrides with reason. |
| `LeaveRequest` | `employee`, `leaveType`, `startDate`, `endDate`, `days`, `status` (`pending`/`approved`/`rejected`/`cancelled`), approval metadata. |
| `CompOff` | Comp-off credits (`available`/`used`/`expired`), tied to an employee. |
| `PublicHoliday` | `date`, `name`, `scope` (`global`/`brand`/`process`), optional `brand`/`process`. |
| `OperatingRule` | Singleton rules document (organisation name, timezone, capacity, weekly offs, fairness, policy switches). |
| `Roster` | `month` (`YYYY-MM`), `version`, `status` (`draft`/`validated`/`published`/`archived`), `summary`, `engineNotes[]`, publish metadata. |
| `RosterEntry` | One row per employee/day/assignment: `{roster, date, employee, status, brand, process, workloadUnits, source, note}`. |
| `ConflictRecord` | Persisted validation findings per roster (`type`, `severity`, `date`, `key` dedupe hash, `status` open/acknowledged, message, explanation, suggestion). |
| `RosterSuggestion` | Planner-raised suggestions (swap, extra resource, leave conflictâ€¦), open/accepted/rejected. |
| `ScenarioSimulation` | Saved what-if scenario + frozen result snapshot; never mutates the base roster until explicitly applied. |
| `AuditLog` | `actor`, `actorName`, `actorRole`, `action`, `entityType`, `entityId`, `entityLabel`, `before`, `after`, `meta`, `roster`. |
| `User` | Login account: `name`, `email`, `passwordHash` (bcrypt), `role`, `pod`, `employee`, `active`, `lastLoginAt`. |

All mutations of operational data go through `services/audit.service.js`
(`recordAudit`) inside the same service call, so an actor and before/after
snapshot are captured for roster, employee, pod, brand, process, allocation,
leave, comp-off, holiday, rule, user, conflict and simulation operations.

## Roster lifecycle

```
(no roster) â”€â”€generateâ”€â”€â–¶ draft â”€â”€validateâ”€â”€â–¶ validated â”€â”€publishâ”€â”€â–¶ published (immutable)
                             â–²                    â”‚
                             â””â”€â”€regenerate/editâ”€â”€â”€â”˜
published â”€â”€regenerateâ”€â”€â–¶ new draft v(n+1); previous published archived on next publish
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
  regenerating increments v1â†’v2â†’v3 and never collides with unique indexes.

## Dates

Every calendar value is a `YYYY-MM-DD` string; months are `YYYY-MM`. All helpers
in `server/src/utils/dates.js` and `client/src/utils/format.js` parse strings by
splitting on `-`, use `Date.UTC` only for day-of-week/arithmetic and never use
local-time parsing. This avoids timezone drift between server and browser.

## API surface

All endpoints are under `/api` and require a session except `/health`,
`/auth/login`, and `/auth/session` (a public bootstrap probe). `M` = manager only; otherwise any authenticated user (pod leads
are scoped to their pod).

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/session` (public bootstrap), `GET /auth/me` |
| Dashboard | `GET /dashboard?month=&date=` |
| Employees | `GET /employees`, `GET /employees/:id`, `POST/PATCH/DELETE /employees(/:id)` M, `GET/PUT /employees/:id/availability` (PUT M) |
| Pods | `GET /pods`, `GET /pods/:id`, `POST/PATCH/DELETE /pods(/:id)` M |
| Brands | `GET /brands`, `GET /brands/:id`, `POST/PATCH/DELETE /brands(/:id)` M |
| Processes | `GET /processes`, `GET /processes/:id`, `POST/PATCH/DELETE /processes(/:id)` M |
| Allocations | `GET /allocations`, `POST/PATCH/DELETE /allocations(/:id)` M |
| Leave / comp-off | `GET /leaves`, `POST /leaves`, `GET /leaves/comp-offs`, `POST /leaves/comp-offs` M, `GET /leaves/:id/impact`, `POST /leaves/:id/approve\|reject\|cancel` M |
| Holidays | `GET /holidays`, `POST /holidays` M, `DELETE /holidays/:id` M |
| Rosters | `GET /rosters`, `GET /rosters/latest`, `POST /rosters/generate` M, `GET /rosters/:id`, `POST /rosters/:id/validate` M, `POST /rosters/:id/publish` M, `POST /rosters/:id/entries` M, `DELETE /rosters/:id/entries/:entryId` M, `POST /rosters/:id/suggestions`, `PATCH /suggestions/:id` M |
| Coverage | `GET /coverage?month=\|rosterId=`, `PATCH /conflicts/:id` M (acknowledge / reopen) |
| Simulator | `GET /simulations`, `POST /simulations`, `GET /simulations/:id`, `POST /simulations/:id/apply`, `POST /simulations/:id/discard` (all M) |
| Reports | `GET /reports/summary`, `GET /reports/audit` M, `GET /reports/export?type=roster\|coverage\|leaves\|employees` (CSV) |
| Settings | `GET /settings/rules`, `PUT /settings/rules` M, `GET /settings/users` M, `POST /settings/users` M, `PATCH /settings/users/:id` M |

Errors use a consistent JSON shape `{ error: { message, details? } }` with 400
validation, 401 unauthenticated, 403 forbidden (role or pod scope), 404 missing,
409 state conflict (published roster edit, pod still staffed, duplicate code).

## Frontend

- `AuthContext` restores the session from `GET /auth/session` (public probe that returns `200` with `{ authenticated: false, user: null }` for anonymous visitors, or the user when a valid session exists), exposes `login`, `logout`,
  `isManager`. Bootstrap is abort-safe (timeout) and never reuses stale memoized auth state. A 401 from any protected request broadcasts `rostify:unauthorized`, clearing the
  session and returning to `/login`.
- `UiContext` owns the selected month (persisted in `localStorage` under
  `rostify.selectedMonth`) and the toast queue.
- `useFetch(fetcher, deps)` wraps loading/error/reload for page data.
- Sidebar modules: Control Room, Roster Board, Coverage Radar, What-If Lab (manager only), People, Assignments, Time Off, Teams, Clients, Insights, Settings. Service-line/process setup remains in the domain model and APIs, but there is no standalone Processes page in the UI.
- Charts (`DonutChart`, `ColumnChart`, `CoverageChart`, `StackedBar`, `Legend`)
  are hand-built SVG/CSS; no chart or UI framework is used.
- Tables, forms, modals, drawers, toasts and the light colorful theme live in
  `styles/index.css` with responsive breakpoints from 1280px down to 420px.
  Below 1024px the sidebar becomes an off-canvas drawer opened from the topbar.
- Every list, stat card and chart is derived from API responses; no placeholder
  or fake data is rendered.

## Seed dataset

`npm run seed` (from the repo root) runs `server/src/seed/seed.js`. It is
idempotent and date-relative: it seeds the current and next calendar month
around the run date, forcing `SEED_FORCE=true` to wipe and rebuild.

- 4 pods (Alpha, Bravo, Charlie, Delta) and 4 pod leads.
- 32 active + 1 inactive fictional employees (EMP-001 â€¦ EMP-033).
- 18 active brands (15 single-resource, 3 multi-resource), 36 processes.
- 45 allocations, 5 user accounts (1 manager + 4 pod leads),
  5 public holidays, 2 comp-off credits, 5 leave requests (approved and pending).
- Rosters: current month generated, validated and published at v1 (991
  assignments, 100% coverage, 0 conflicts); next month generated as a validated
  draft v1 (931 assignments, 100% coverage, one info-level load imbalance note).
- Credentials come from `SEED_MANAGER_EMAIL`, `SEED_MANAGER_PASSWORD`,
  `SEED_LEAD_PASSWORD` (see `server/.env.example`).
