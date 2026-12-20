# Implementation Plan

## Status

- **Implemented:** all 7 milestones and all 12 sidebar modules (backend + frontend + seed + docs).
- **Automated tests:** 81/81 server tests passing (27 scheduler unit + 54 API integration against a real MongoDB test database); 4/4 client date-helper tests passing.
- **Build:** `npm run build` succeeds; `npm start` serves the SPA and API from one origin (verified locally).
- **Visually verified:** built-in Chromium browser walkthrough as manager and pod lead at 800×600 CSS px, plus a 1440px desktop layout capture via a same-origin iframe. Phone widths (<720px) and non-Chromium browsers were not visually tested; no checked-in E2E browser suite exists.
- **Deployment:** deployment-ready (env templates, production serving mode, Helmet/CORS/Secure-cookie config, `docs/DEPLOYMENT.md`) but **not actually deployed**; no CI/CD, Dockerfile or hosting was set up.
- **Fixes made during verification:** simulator create payload normalised to `_id` in the client; pod-lead dashboard coverage scoped to pod-allocated processes (with new API test assertions); missing `.stacked-bar` CSS added; unused RosterPage imports/vars removed.

## Existing repository
Empty workspace (no prior code). Greenfield build inside `Default Project/`.

## Architecture
- `server/` Express REST API, layered: routes -> controllers -> services -> Mongoose models.
- `client/` React 18 + Vite SPA, React Router, custom dark design system, SVG charts.
- MongoDB (local dev / Atlas prod) through `MONGODB_URI`.
- Auth: JWT in httpOnly cookie (Bearer fallback), bcrypt hashes, roles `manager` / `pod_lead`.
  Pod-lead scope enforced by middleware and per-query filters.

## Core features
1. Overview dashboard (live aggregates + workload/coverage charts).
2. Roster workspace: month grid, 5 views (Calendar, By employee, By process, By day, Issues & suggestions), filters,
   manual edits with instant validation, draft -> validated -> published lifecycle, CSV export.
3. Employees, Pods, Brands, Processes CRUD with relationship management.
4. Resource Allocation workspace (employee <-> brand <-> process, multi assignments).
5. Leave management + comp-off ledger + public holidays + approval impact analysis.
6. Scheduling engine (deterministic, MRV priority, fairness, hard/soft constraints).
7. Coverage Intelligence: coverage heatmap, conflict list with explanations/suggestions.
8. Scenario Simulator with change-impact analysis (never mutates base roster).
9. Reports: roster exports, coverage report, audit/change history.
10. Settings: operating rules, user accounts (manager only), account summary; holidays and comp-offs live under Leave Management.

## Data relationships
Pod 1-n Employee; Pod.lead -> Employee; Employee n-n Process via ResourceAllocation
(also carries brand + workload units). Brand 1-n Process. Process 1-n coverage requirement/day.
Roster 1-n RosterEntry (date, employee, status, optional process). Roster 1-n ConflictRecord.
LeaveRequest n-1 Employee. ScenarioSimulation n-1 Roster. AuditLog records all mutations.

## Milestones
1. Foundation: config, DB, auth, roles, layout, design system.  [done]
2. Org management: employees, pods, brands, processes, allocations.  [done]
3. Rules: calendars, availability, weekly offs, holidays, leave, capacity.  [done]
4. Scheduling engine + coverage + validation + lifecycle.  [done]
5. Coverage heatmap, conflicts, simulator, impact analysis.  [done]
6. Reports, manual edits, audit, exports, responsive UI, tests.  [done]
7. Docs, env examples, deployment notes, verification.  [done]

## Assumptions
- Day-level scheduling (no shift times in assessment); capacity measured in workload units
  (default 8 units/day, a process assignment consumes its configured units, usually 4).
- Effective process operating day = brand operating day AND process operating day, minus
  public holidays when either calendar is holiday-closed.
- Weekly offs: each employee targets 1 off day per ISO week (configurable via operating rules),
  placed on the preferred weekday when coverage allows, otherwise the least damaging day.
- One draft roster per month; publishing snapshots entries and freezes the version.
- Seed data is fictional; credentials come from environment variables.
