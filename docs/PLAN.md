# Implementation Plan

## Status

- **Implemented:** all 7 milestones and all 10 sidebar modules (backend + frontend + seed + docs).
- **Automated tests:** 77/77 server tests passing (27 scheduler unit + 50 API integration against a real MongoDB test database); 4/4 client date-helper tests passing.
- **Build:** `npm run build` succeeds; `npm start` serves the SPA and API from one origin (verified locally).
- **Visually verified:** built-in Chromium browser walkthrough as manager and pod lead at 1440px and 390px widths, including the light/dark header theme toggle and persistence across reload. Non-Chromium browsers were not visually tested; no checked-in E2E browser suite exists.
- **Deployment:** deployment-ready (env templates, production serving mode, Helmet/CORS/Secure-cookie config, `docs/DEPLOYMENT.md`); live demo at `https://rostify.onrender.com/`. No CI/CD, Dockerfile or hosting pipeline was set up in the repository.
- **Fixes made during verification:** pod-lead dashboard coverage scoped to pod-allocated processes (with API assertions); missing `.stacked-bar` CSS added; unused RosterPage imports/vars removed; dark-theme select styling and chart/heatmap theme tokens fixed; mojibake in UI strings cleaned up.

## Existing repository
Empty workspace (no prior code). Greenfield build as the RostIfy app.

## Architecture
- `server/` Express REST API, layered: routes -> controllers -> services -> Mongoose models.
- `client/` React 18 + Vite SPA, React Router, hand-written CSS design system with light and dark themes, SVG charts.
- MongoDB (local dev / Atlas prod) through `MONGODB_URI`.
- Auth: JWT in httpOnly cookie (Bearer fallback), bcrypt hashes, roles `manager` / `pod_lead` / `employee`.
  Pod-lead scope enforced by middleware and per-query filters; employee scope is limited to the user's own roster.

## Core features
1. Dashboard: minimal monthly overview with greeting/status hero, three KPIs, coverage watchlist and action queue.
2. Roster Board: month grid, 5 views (Calendar, By employee, By service line, By day, Issues & suggestions), filters,
   manual edits with instant validation, draft -> validated -> published lifecycle, CSV export.
3. Coverage Radar: daily coverage chart, brand ranking, service-line/day heatmap and conflict review.
4. People: employee directory, skills, weekly-off preferences and date-specific availability overrides.
5. Assignments: employee <-> client <-> service-line allocations with effective dates and capacity units.
6. Leave: leave requests, approval impact preview, comp-off credits and public holidays.
7. Teams, Clients and Settings: pods, brands, service-line setup, operating rules and user account management.
8. Insights: roster exports, coverage report and manager audit/change history.
9. Scheduling engine (deterministic, MRV priority, fairness, hard/soft constraints).
10. Header light/dark theme toggle persisted in `localStorage`.

## Data relationships
Pod 1-n Employee; Pod.lead -> Employee; Employee n-n Process via ResourceAllocation
(also carries brand + workload units). Brand 1-n Process. Process 1-n coverage requirement/day.
Roster 1-n RosterEntry (date, employee, status, optional process). Roster 1-n ConflictRecord.
LeaveRequest n-1 Employee. AuditLog records all mutations.

## Milestones
1. Foundation: config, DB, auth, roles, layout, design system.  [done]
2. Org management: employees, pods, brands, service lines, allocations.  [done]
3. Rules: calendars, availability, weekly offs, holidays, leave, capacity.  [done]
4. Scheduling engine + coverage + validation + lifecycle.  [done]
5. Coverage heatmap, conflicts and impact preview.  [done]
6. Reports, manual edits, audit, exports, responsive UI, light/dark theme, tests.  [done]
7. Docs, env examples, deployment notes, verification.  [done]

## Assumptions
- Day-level scheduling (no shift times in assessment); capacity measured in workload units
  (default 8 units/day, a process assignment consumes its configured units, usually 4).
- Effective process operating day = brand operating day AND process operating day, minus
  public holidays when either calendar is holiday-closed.
- Weekly offs: each employee targets 1 off day per ISO week (configurable via operating rules),
  placed on the preferred weekday when coverage allows, otherwise the least damaging day.
- One draft roster per month; publishing snapshots entries and freezes the version. Older
  published versions are archived and the board always shows the latest.
- Seed data is fictional; credentials come from environment variables.
