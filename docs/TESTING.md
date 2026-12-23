# Testing and Verification

## Automated tests

### Server — `npm test` (root) / `npx vitest run` (in `server/`)

- **Runner:** Vitest 2.1 (`globals: true`, `server/vitest.config.js`) with
  **Supertest** against the Express app and a **real MongoDB test database**
  (`MONGODB_URI_TEST` or `roster_intelligence_test`). `beforeAll` drops and
  force-seeds the test database with `NODE_ENV=test`; `afterAll` drops it and
  disconnects.
- **Result:** **77 / 77 tests passing** across 2 files (27 scheduler + 50 API).
  On Windows, run the files individually with `--pool=forks` to avoid a local
  tinypool worker-exit flake:
  - `npx vitest run tests/scheduler.test.js --pool=forks` — 27/27 passed
  - `npx vitest run tests/api.test.js --pool=forks` — 50/50 passed

`server/tests/scheduler.test.js` — 27 pure engine/validation tests (no HTTP):

| Group | Scenarios covered |
| --- | --- |
| Scenario 1 — single-resource brand | Mon–Sat requirements, single owner covers all operating days, Sundays off, determinism (identical inputs → identical output), owner on leave → unsatisfied + critical, backup used/suggested. |
| Scenario 2 — multi-resource shared process | Exactly `required` people per day, no double counting, one weekly off per employee per week without losing coverage, balanced load, scaling when staffing exceeds the pool. |
| Scenario 3 — one employee, several processes | No duplicate process/day, daily capacity respected, capacity blocks reported, single-process-per-day rule, overlapping shift windows ignored. |
| Scenario 4 — Sundays and holidays | 7-day brand coverage, offs on preferred day, coverage protected over offs for a lone worker, closed-on-holiday brands unstaffed and marked `holiday`, open-on-holiday brands staffed, day-specific `minStaffingByDay` overrides. |
| Scenario 5 — cross-brand work | Combined units against one daily capacity (8 vs 4 unit limits), per-date capacity/availability changes isolated to those dates. |
| Scenario 6 — validation of tampered rosters | Clean roster passes; flags leave conflict, duplicate, capacity exceeded, missing allocation, skill mismatch, calendar conflict and inactive employee; catches approved leave/unavailable overrides on manual rows. |
| Scenario 7 — partial rebuild of affected dates | Re-scheduling only affected dates keeps other dates intact; mid-month rebuild balances weekly offs already taken earlier in the month. |

`server/tests/api.test.js` — 50 integration tests over the HTTP API:

- **Auth & session security (10):** health endpoint, public anonymous session
  probe (`GET /auth/session` returns 200 for anonymous/invalid-token and the
  authenticated payload for a valid session), 401 on every protected area,
  generic invalid-credential error + failed-login audit, input requirements,
  cookie login with env-seeded credentials, Bearer fallback, logout clears the
  session, employee login restricted to own roster, employee blocked from staff
  endpoints with 403.
- **Role restrictions & pod-lead scoping (10):** pod-lead identity; 403 on every
  manager-only endpoint; read rules but cannot change them; employees, pods and
  allocations filtered to own pod; roster detail scoped and cross-pod filter
  rejected; coverage limited to pod-allocated processes; reports/leaves/comp-offs
  scoped; pod lead leave forced to pending; pod lead suggestions only for own pod.
- **Org CRUD (8):** employee create/validate/update/soft-deactivate, duplicate
  e-mail, invalid ids; pod create/duplicate/refuse closing staffed pod; brand +
  process validation; allocation validation/duplicates/capacity; allocation
  create/list/remove with capacity sync + audit; brand calendar update triggers
  revalidation of open rosters; deactivation.
- **Roster lifecycle (6):** generate validated 100%-coverage roster; reject
  invalid manual assignments; revalidate after manual edit and restore clean;
  delete entry falls back to unassigned + flags gap; publish archives older
  published version and becomes immutable (409); refuses publish with critical
  conflicts and regenerates a replacement draft.
- **Leave & comp-off (7):** impact preview for a single-resource owner;
  overlapping request and duplicate approval blocked; approve applies impact and
  returns critical conflicts; reject/cancel audited; date/employee validation;
  comp-off balance enforcement; cancelling approved Comp Off returns credit.
- **Coverage, reports, settings & supporting modules (9):** dashboard stats;
  coverage report + conflict acknowledgement; report summary; CSV exports
  (roster/coverage/leaves/employees); audit trail with filters; operating rule
  read/validation and revalidation of open rosters; user account management
  (manager/pod-lead, password hashing, cannot deactivate self); public holiday
  scope validation; availability overrides.

### Client — `npm run test:client` / `npx vitest run` (in `client/`)

- **Result:** 4 / 4 tests passing (`client/src/utils/format.test.js`) covering
  UTC-free date parsing/formatting, month shifting, `monthDatesList`, and
  `daysInMonth`/`isDate`/`isMonth` helpers used by every calendar view.
- `npm run build` (Vite production build) completes cleanly: 1601 modules,
  `dist/index.html` + one CSS bundle (~128 kB) + one JS bundle (~436 kB, ~118 kB
  gzip).

## Browser verification performed

Verified in headless Chromium against the running app (seed data):

- **Manager login** via `POST /api/auth/login`; session restored and routed to
  `/`.
- **Dashboard** (`/`): greeting/status hero, exactly 3 KPI cards, 7-row
  coverage watchlist and 3-row action queue; header theme toggle present.
- **Theme toggle:** clicking the header toggle switches `<html data-theme>`
  from `light` to `dark`, sets `localStorage['rostify.theme'] = 'dark'` and
  `color-scheme: dark`, swaps body/sidebar/card/hero text colours, and survives
  a full page reload (restored before first paint by the inline script in
  `client/index.html`). Toggling back restores light and updates storage.
- **Dark-theme routes:** `/roster`, `/coverage`, `/employees`, `/allocations`,
  `/leave`, `/pods`, `/brands`, `/reports`, `/settings` all render with dark
  surfaces, readable text and themed charts/heatmap; no mojibake or banned
  copy ("What-If", "Time off", "Simulator") in rendered text.
- **Roster Board (December 2026, published):** read-only view with 992
  employee-day cells, 2 actions (Generate new draft / Export CSV), no version
  block or version wording in the page; selects render a single non-repeating
  arrow in both themes.
- **Coverage Radar:** 1,116 heatmap cells, legend swatches (Covered /
  Understaffed / No coverage / Closed) and chart use theme variables.
- **Routing:** `/processes` redirects to `/brands`; `/simulator` renders the
  NotFound card inside the shell (no simulator route or nav item exists).
- **Mobile:** at 390×844 the header theme toggle is visible and inside the
  viewport, the sidebar is not rendered open, and horizontal overflow is 0.
- **Console/network:** no runtime exceptions, console errors or HTTP ≥ 400
  responses during the smoke run.

## Known limitations of verification

- No E2E browser-automation suite is checked in; browser verification was
  performed manually with ad-hoc CDP scripts, not as repeatable CI tests.
- Visual verification covered desktop 1440px and phone 390px widths in
  Chromium only; Firefox/Safari and physical devices were not tested.
- The CSV export download was confirmed by the client success toast and the API
  tests validate CSV responses; saved file contents were not re-opened in a
  spreadsheet.
- No deployment was performed from this workspace during verification, so no
  live-environment smoke test was run.
