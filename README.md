# RoStar — Smart Roster Management System

RoStar is a monthly roster planning app for operations teams that run client work
across multiple pods, brands and processes. It takes the messy part — who works
when, who's off, which process is short-staffed, and what happens when someone
calls in sick — and turns it into a deterministic, explainable workflow:
**generate → validate → publish → simulate changes safely.**

It's built as two packages: a React + Vite frontend and an Express + MongoDB REST
API. All the scheduling brain lives in the backend services, so the UI stays thin
and the rules are testable.

> **Honest status:** built, 85 automated tests passing, production build verified,
> walked through in Chromium at tablet and desktop widths, and deployed at
> **[rostar.onrender.com](https://rostar.onrender.com/)** (Render free web
> service + MongoDB Atlas M0). The free instance sleeps after ~15 minutes idle,
> so the first load afterwards can take 30–60 seconds. The demo video is not
> recorded yet — see [Verification & limitations](#verification--limitations).

**Live app:** [https://rostar.onrender.com/](https://rostar.onrender.com/)  
**Repository:** [github.com/Un-void/RoStar](https://github.com/Un-void/RoStar)

---

## Contents

- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts-from-seed-env-defaults)
- [What you get (the 12 modules)](#what-you-get-the-12-modules)
- [The sample data](#the-sample-data)
- [How the brief maps to RoStar](#how-the-brief-maps-to-rostar)
- [A short tour to try](#a-short-tour-to-try)
- [Approach note](#approach-note)
- [How it works under the hood](#how-it-works-under-the-hood)
- [Tell us how you think — the 8 questions](#tell-us-how-you-think--the-8-questions)
- [Assumptions I made](#assumptions-i-made)
- [Optional extras: what I built, what I skipped](#optional-extras-what-i-built-what-i-skipped)
- [Verification & limitations](#verification--limitations)
- [Submitting](#submitting)
- [Docs](#docs)

---

## Quick start

You'll need **Node 20+**, npm and MongoDB (local or an Atlas URI).

```bash
npm run install:all          # root + server + client dependencies
cp server/.env.example server/.env
cp client/.env.example client/.env
npm run seed                 # idempotent demo dataset, dated relative to today
npm run dev                  # API :4000 + Vite :5173 (Vite proxies /api → :4000)
```

Open **http://localhost:5173**.

### Production build locally

```bash
npm run build                # builds client/dist
npm start                    # Express on :4000 serves the API and the SPA
# open http://localhost:4000
```

### Handy root scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | API (`node --watch`) + Vite dev server together |
| `npm run seed` | Idempotent seed (skips if data exists; `npm run seed -- --force` or `SEED_FORCE=true` resets) |
| `npm test` | Server test suite (81 tests) |
| `npm run test:client` | Client helper tests (4 tests) |
| `npm run build` | Vite production build → `client/dist` |
| `npm start` | Start the Express server (serves `client/dist` when present) |
| `npm run install:all` | Install root, server and client dependencies |

`.env` files are gitignored; the `.env.example` files in `server/` and `client/`
list every variable with local defaults.

### Demo accounts (from seed env defaults)

| Role | Email | Password | Scope |
| --- | --- | --- | --- |
| Manager | `manager@pvn.demo` | `Manager@123` | Whole organisation |
| Pod lead — Alpha | `lead.alpha@pvn.demo` | `PodLead@123` | Alpha pod only |
| Pod lead — Bravo | `lead.bravo@pvn.demo` | `PodLead@123` | Bravo pod only |
| Pod lead — Charlie | `lead.charlie@pvn.demo` | `PodLead@123` | Charlie pod only |
| Pod lead — Delta | `lead.delta@pvn.demo` | `PodLead@123` | Delta pod only |

The seeded emails and passwords come from `SEED_MANAGER_EMAIL`,
`SEED_MANAGER_PASSWORD` and `SEED_LEAD_PASSWORD`. The login page also has
one-click fill buttons for the three most useful demo accounts.

---

## What you get (the 12 modules)

| Module | What's in it |
| --- | --- |
| **Overview** | Live organisation/pod snapshot for the selected month and day: active employees, roster coverage & status, pending leave, open critical conflicts, comp-off balance; day-snapshot donut; workload by pod; leave by type; coverage trend; processes needing attention; staffing by brand; approved leave list; recent activity (manager). |
| **Roster** | Month workspace with version selector and five views: **Calendar** (employees grouped by pod × month grid, clickable day cells), **By employee**, **By process**, **By day**, and **Issues & suggestions**. Editing a cell opens a day editor (working/process, weekly off, unassigned, leave, holiday, note, remove entries) that immediately revalidates. Generate/regenerate draft, Validate, Publish, Export CSV, acknowledge/reopen conflicts, raise/accept/reject suggestions, engine notes. |
| **Coverage Intelligence** | Process × day coverage heatmap with clickable cells showing who is counted and any cell conflicts; brand coverage; open conflict list with severity/type filters, explanations and suggestions; manager acknowledge. |
| **Scenario Simulator** *(manager only)* | What-if simulation across 8 change types, saved scenarios list, impact cards (coverage before/after, unmet shifts, assignments moved, new critical/warnings, resolved, affected people), tabs for Assignments / Status changes / Coverage deltas / Conflicts / Unmet requirements, recommendations with backup candidates. **Apply as new draft** or **Discard** — never mutates an existing roster. |
| **Employees** | Directory filtered by search/pod/status/brand/process; create/edit (skills, weekly off days, capacity, preferences, pod-lead flag); drawer with overview, allocations, leave and date-specific availability overrides; deactivate (soft) with roster revalidation. |
| **Pods** | Pod cards with lead, member count, brands; detail drawer; create/edit; assign lead; deactivation blocked while active employees remain. |
| **Brands** | Brand cards/table; resource model (single/multi), priority, operating days, closed-on-public-holidays, coverage notes; detail drawer; deactivate with roster revalidation. |
| **Processes** | Process list with brand, shift window, default minimum staffing + day-specific overrides, workload units, required skills, calendar; detail drawer; create/edit/deactivate. |
| **Resource Allocation** | Employee ↔ brand ↔ process allocations with workload units, effective dates, primary flag; add/edit/remove (manager) with immediate roster revalidation. |
| **Leave Management** | Leave requests (create, **impact preview**, approve, reject, cancel), comp-off ledger (manager create/consume on approved Comp Off leave), public holidays (global/brand/process scope). |
| **Reports** | Monthly summary (roster snapshot, version history, process coverage, full employee utilisation, leave summary) scoped by pod for pod leads; CSV exports (roster, coverage, leaves, employees); **Audit trail** (manager) with filters and before/after JSON. |
| **Settings** | Operating rules (organisation name, timezone, capacity, workday units, weekly offs, max consecutive days, fairness tolerance, policy switches) with post-save revalidation report; **User accounts** (manager: create/edit, manager vs pod lead, pod scope, enable/disable, password reset); account card + sign out. |

Pod leads get the same app minus the manager-only bits: the simulator
disappears, and everything they see — dashboard, roster, coverage, employees,
allocations, leave, reports — is filtered to their pod on the server.

---

## The sample data

Everything in the seed is fictional (names, brands, emails, dates) and is
generated relative to the day you run it, so the demo always has a current month
and a next month.

- **33 employees** (32 active + 1 inactive, kept so old rosters still resolve),
  **4 pods** with their own pod leads (5 user accounts in total), **18 brands**,
  **36 processes**, **45 allocations**, **5 public holidays**, **5 leave
  requests** (a mix of approved, pending and comp off) and a training-day
  availability override.
- **~80/20 single vs multi-resource:** 15 of the 18 brands (83%) are
  single-resource — one person owns every process on the brand, e.g. Aditya
  Kulkarni handles CS + ACC for Saffron Thread, and Mohit Agarwal handles all
  three processes for Mehndi Mandi with a 12-unit daily capacity. The other
  three — **Nimbu & Co**, **UrbanKart** and **Poorvai Essentials** — are
  multi-resource, mixing "one specialist per process" with "several people
  sharing the same process" (UrbanKart CS has four people and needs two on
  Mon–Sat, one on Sunday; Nimbu & Co's ACC is shared by Rahul and Karan).
- **Different calendars, as the brief asks:** Mon–Sat brands, Tue–Sun brands
  (Rasoi Rituals, Tulsi Trails, Banyan Threads), a Mon–Fri brand (Indigo Ink),
  seven-day brands that stay open through public holidays (Nimbu & Co, Poorvai
  Essentials), and brands that close on holidays (most of the rest).
- **Two rosters on seed:** the current month as a **published v1** snapshot (991
  assignments, 991/991 shifts, 100% coverage, 0 critical, 0 warnings) and next
  month as a **validated v1 draft** (931 assignments, 931/931 shifts, 100%
  coverage, 0 critical, 0 warnings, plus one info-level `load_imbalance` note
  about the spread between busiest and lightest workloads).

You can see all of it in the app, and change any of it without touching code —
add a brand, a process, a person, an allocation or a rule from the UI and open
rosters get revalidated.

---

## How the brief maps to RoStar

| Brief section | What was asked | Where it lives in RoStar |
| --- | --- | --- |
| **A. Team, brand & process management** | 30+ employees, multiple brands/pods/processes, pod leads, multi-brand people, ~80/20 single vs multi-resource staffing, editable without code | **Employees, Pods, Brands, Processes, Resource Allocation** modules. Every entity is a Mongoose model exposed through REST; nothing is hardcoded per brand or person. |
| **B. Client-specific working rules** | 365-day ops, daily with public holidays off, Sundays + holidays off, different coverage per process in the same brand, minimum staffing on specific days, different weekly-off patterns, brand calendar ≠ employee schedule | **Brands** and **Processes** each carry `operatingDays`, `closedOnPublicHolidays`, `minStaffing`, `minStaffingByDay` and workload units. **Employees** carry weekly-off preferences and daily capacity. **Public holidays** can be global, brand-scoped or process-scoped. **Settings** holds the org-wide guardrails. |
| **C. Monthly roster generation** | Pick a month, generate for the whole team using calendars, allocations, availability, weekly offs, holidays, leave, comp-offs, minimum staffing, multi-brand people and preferences; show who works/off and whether coverage is met; never silently emit an invalid roster | **Roster planner** → Generate draft. The engine is in `server/src/services/scheduler.service.js`; unsatisfied slots become explained conflicts instead of bad assignments. |
| **D. Conflict detection & validation** | Coverage gaps, overlapping/incompatible duty, weekly offs or leave vs required coverage, understaffing, knock-on gaps across brands, rule/preference violations; hard constraints beat preferences; unresolved conflicts clearly flagged | `validation.service.js` produces critical / warning / info conflicts, each with message, explanation and suggestion. Surfaced in **Roster → Issues & suggestions** and **Coverage Intelligence**. |
| **E. Roster views & editing** | Company-wide, pod-wise, brand-wise, process-wise and employee-wise views; edit assignments with validation | **Roster** has five views (Calendar grouped by pod with pod/brand/process filters, By employee, By process, By day, Issues) plus **Employees** drawer for an individual's schedule. Pod leads get a pod-only view automatically. Edits go through the day editor and revalidate the whole roster. |
| **F. Handling changes** | Show at least one change after generation — e.g. a single-resource owner becomes unavailable, or one of three people on a brand is unavailable — flag the gap and help find a resolution | **Leave Management** impact preview, **Scenario Simulator**, **availability overrides** and the **day editor**. Approving leave or saving an override revalidates affected rosters and flags gaps; the simulator shows the exact knock-on and recommends backups before you apply anything. |

---

## A short tour to try

1. Sign in as **manager**.
2. **Overview** — skim the live stats, day snapshot and charts.
3. **Roster** — open the current month (published) and click a cell: it's
   read-only. Switch to next month's draft, click a working cell and
   change/remove an entry; critical/warning counts and coverage update at once.
   Try editing a published roster through the API — it refuses with 409.
   Validate, then Publish on a draft.
4. **Leave Management** — click **Impact** on a pending request to preview the
   assignments that would be lost and the suggested backups. Approve as manager
   to see any critical conflicts the decision opens up.
5. **Scenario Simulator** — pick the published roster → *Leave request* →
   EMP-005 Pooja Bhatt on 21 Dec → **Run simulation**. Coverage dips, unmet
   shifts appear, backups are recommended, and the base roster is untouched.
   Try **Apply as new draft** or **Discard**.
6. **Coverage Intelligence** — click heatmap cells, inspect a conflict, and
   acknowledge one as manager.
7. **Employees / Pods / Brands / Processes / Resource Allocation** — add a
   person or tweak a calendar; open rosters revalidate.
8. **Reports** — view the monthly summary, download a CSV, expand an audit row.
9. **Settings** — change a guardrail or create a pod-lead account.
10. Sign out and sign in as `lead.alpha@pvn.demo`: the simulator is gone, the
    whole app is scoped to Alpha, and manager-only calls return 403 even when
    called directly.

A tighter, word-for-word demo script (4 minutes, plus a 60-second version) is in
[`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md).

---

## Approach note

RoStar is a two-package app — React + Vite on the front, Express + MongoDB on
the back — with one deliberate rule: **all scheduling, validation, coverage and
simulation logic lives in `server/src/services/**`**. Controllers just parse
requests and call services; React components only render what the API returns.

The engine is a deterministic, constraint-first scheduler. It expands client
calendars into required shifts, plans coverage-safe weekly offs before assigning
work, then fills shifts in most-constrained-first order using a transparent
score (monthly load, today's load, repeated processes, preferences) with
`empId` as the final tie-break. There is no randomness and no wall-clock input,
so the same inputs always produce the same roster. If a shift can't be filled
without breaking a hard constraint, it isn't forced — it becomes an explained
conflict with backup suggestions.

A few decisions I'd defend in a review:

- **Dates are `YYYY-MM-DD` strings, never local-time `Date` objects.** Calendar
  comparisons become plain string comparisons and there's no timezone drift
  between server, browser and database.
- **Published rosters are immutable snapshots.** Re-planning creates a new
  version; nothing edits history.
- **Simulation is read-only until you apply it.** A what-if rebuilds only the
  affected dates, keeps the rest, and produces a new validated draft on apply.
- **Roles are enforced on the server.** Hiding the simulator for pod leads is
  cosmetic; the API rejects manager-only calls with 403.
- **Every operational mutation is audit-logged** with before/after snapshots.

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and
[`docs/SCHEDULING.md`](docs/SCHEDULING.md).

---

## How it works under the hood

### Stack

- **Frontend:** React 18 + Vite (plain JavaScript), React Router, Lucide icons,
  hand-written dark CSS design system, hand-built SVG/CSS charts. No UI kit,
  chart library, state manager or CSS framework.
- **Backend:** Node 20+ / Express REST API, layered
  `routes → controllers → services → models`, MongoDB via Mongoose, JWT auth in
  an httpOnly cookie (+ Bearer fallback), bcrypt password hashes, server-side
  role and pod-scope enforcement.
- **Tests:** Vitest + Supertest against a real MongoDB test database.

### Project layout

```
client/  React + Vite SPA (auth context, month/toast context, useFetch, UI primitives, SVG charts)
server/  Express API: routes → controllers → services → Mongoose models
docs/    ARCHITECTURE, SCHEDULING, TESTING, DEPLOYMENT, PLAN, WALKTHROUGH
```

- **All scheduling, validation, coverage and simulation logic lives in
  `server/src/services/**`.** Controllers are thin; React components contain no
  scheduling math.
- **Audit:** every operational mutation writes an `AuditLog` entry via
  `services/audit.service.js`.
- **Dates:** all roster dates are `YYYY-MM-DD` (months `YYYY-MM`) calendar
  strings with UTC-free day math.
- **Sessions:** JWT (`12h` default) in the httpOnly `rostar_session` cookie
  (`SameSite=Lax`, `Secure` in production), `Authorization: Bearer` fallback,
  bcrypt hashes, login rate limit 30 attempts/15 min, user reloaded from DB on
  every request so disabling an account takes effect immediately.
- **Pod-lead scope:** enforced in backend middleware/services (403 for
  manager-only endpoints, query filters for every scoped resource, 403 when a
  pod lead asks for another pod's data). Frontend hiding is cosmetic only.

### Scheduling engine in eight steps

1. **Operate rule:** a process operates on a date when the **brand calendar**
   and **process calendar** are both open and no applicable public holiday
   (global, brand-scoped or process-scoped, subject to
   `closedOnPublicHolidays`) closes it. Required headcount is `minStaffing` or
   the weekday override.
2. **Hard constraints first:** weekly offs are planned *before* assignment
   (one per ISO week inside full weeks contained in the month, placed only on
   days that keep coverage safe, preferred weekday first), then assignments are
   built. A valid roster guarantees capacity, no overlapping shifts, no leave,
   availability or allocation violations, no duplicate process/day, and respects
   the policy switches (`requireSkillMatch`, `allowMultipleProcessesPerDay`).
3. **Deterministic assignment:** MRV order (fewest feasible candidates first),
   score `monthlyUnits + 0.5·todayUnits + 1.5·sameProcessCount − 6·preferred`,
   tie-break by `empId`. No randomness; identical inputs → identical roster.
4. **Limited reassignment:** unmet slots may pull an eligible employee off a
   surplus process on the same day, never breaking another hard constraint.
5. **Validation:** critical conflicts: inactive/unavailable/leave/calendar
   violations, missing or invalid allocation, duplicate assignment, capacity
   exceeded, and coverage gaps (`no_coverage`, `coverage_gap`). Warnings: skill
   mismatch, weekly-off gap, consecutive-day streak. Info: load imbalance.
   Conflicts are deduped by stable key so acknowledged ones survive
   revalidation.
6. **Coverage** counts only genuinely eligible, assigned employees per process
   per day.
7. **Lifecycle:** published rosters are immutable snapshots; generating after
   publication allocates a new version (v+1) draft; publishing archives older
   published versions; publishing is blocked when configured and critical
   conflicts exist.
8. **Simulation:** rebuilds only the dates affected by the change, keeps all
   other dates, carries fairness counters forward from kept entries, and pins
   still-valid assignments inside the rebuild window so only forced changes
   move. Applying creates a **new validated draft roster**; discarding changes
   nothing.

### Simulator change types

`leave_request` · `employee_unavailable` · `weekly_off_change` · `transfer` ·
`allocation_change` (add/remove) · `brand_calendar_change` ·
`min_coverage_change` · `capacity_change`.

### API overview

Base path `/api` (JSON). Auth: `POST /auth/login`, `POST /auth/logout`,
`GET /auth/me`; `GET /health`. Protected resources: `/dashboard`, `/employees`,
`/pods`, `/brands`, `/processes`, `/allocations`, `/leaves` (+ `/comp-offs`,
`/:id/impact`, `/:id/approve|reject|cancel`), `/holidays`, `/rosters` (list,
latest, generate, detail, validate, publish, entries, suggestions),
`/coverage`, `/conflicts/:id`, `/simulations` (manager), `/reports/summary`,
`/reports/audit` (manager), `/reports/export`, `/settings/rules`,
`/settings/users` (manager). Errors are `{ error: { message, details? } }` with
400/401/403/404/409 semantics.

---

## Tell us how you think — the 8 questions

### 1. How did you model employees, brands, processes, pods, and their relationships?

Short version: separate MongoDB collections linked by references, with a join
collection where the relationship needs extra data of its own.

- **Pod** — `code`, `name`, `lead` (ref to an Employee) and status. Members
  aren't stored on the pod; they're the employees whose `pod` field points at
  it. The lead is also flagged `isPodLead` on the employee record.
- **Employee** — `empId` (EMP-001…), name, contact, `pod`, designation, skills,
  `weeklyOffDays` (weekday numbers), `maxDailyWorkload` (default 8),
  preferences (preferred processes, preferred shift) and active/inactive
  status. Nothing is hard-deleted — exiting people are marked inactive so old
  rosters still resolve.
- **Brand** — `code`, `name`, `resourceModel` (`single` / `multi`),
  `operatingDays`, `closedOnPublicHolidays`, priority and coverage notes.
- **Process** — belongs to exactly one **Brand**; has its own `code` (CS, ACC,
  RET, NDR…), its own `operatingDays` / `closedOnPublicHolidays`,
  `minStaffing` plus `minStaffingByDay` overrides, `skillsRequired`,
  `workloadUnits` (default 4) and optional shift start/end.
- **ResourceAllocation** — the join that really matters. It links `employee` +
  `brand` + `process` with `workloadUnits`, `effectiveFrom`/`effectiveTo`,
  `isPrimary` and status. Because it's its own collection, one employee can be
  allocated to several processes (even across brands) and one process can have
  several allocated employees. The effective-date window means someone can
  change teams later without rewriting history.
- **Supporting collections** — `User` (login, role manager/pod_lead, linked to
  a pod and optionally an employee), `LeaveRequest`, `CompOff`,
  `EmployeeAvailability` (date-specific overrides), `PublicHoliday` (scope
  global/brand/process), `OperatingRule` (single config document), and the
  roster side: `Roster` (month, version, status, summary), `RosterEntry` (one
  employee-day row), `ConflictRecord`, `RosterSuggestion`, `ScenarioSimulation`
  and `AuditLog`.

In one line: Pod 1—* Employee; Brand 1—* Process; Employee *—* Process through
ResourceAllocation; Roster 1—* RosterEntry; Employee 1—* RosterEntry. Brands,
processes, calendars, allocations and rules are all data editable in the UI,
not code.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

The manager picks a month and hits **Generate draft** (`POST /api/rosters/generate`).
Behind that call, `roster.service` drives the engine:

1. **Load the context** — active employees, allocations valid on each date,
   brand and process calendars, public holidays, approved leave, availability
   overrides and the operating rules.
2. **Expand requirements** — for every date and every active process, if the
   brand calendar is open, the process calendar is open and no holiday applies,
   the process needs `minStaffing` (or the `minStaffingByDay` override) people.
3. **Plan weekly offs first** — one off per full ISO week inside the month, on
   the employee's preferred weekday if that's safe, otherwise a fallback day
   that doesn't drop any requirement they can cover below headcount. If no safe
   day exists, the off is skipped, an engine note is recorded and validation
   raises `weekly_off_gap`.
4. **Fill the open shifts** — most-constrained requirement first (fewest
   eligible candidates), then by date and process code. For each shift, only
   employees who pass *every* hard check are considered; the best score wins
   (`monthlyUnits + 0.5 × todayUnits + 1.5 × sameProcessCount − 6 ×
   preferredProcess`), with `empId` as the tie-break.
5. **Try a limited reassignment** — if a shift is still empty, the engine may
   pull an eligible employee off another process where they're surplus that
   day, as long as nothing else breaks.
6. **Write entries** — one `RosterEntry` per employee per day: `working` (with
   brand, process, units), `weekly_off`, `leave`, `holiday` or `unassigned`.
7. **Validate and measure coverage** — `validation.service` scans the saved
   entries and context for critical, warning and info conflicts;
   `coverage.service` counts required vs filled shifts per process/day. The
   summary (`coveragePct`, `requiredShifts`, `filledShifts`, `critical`,
   `warnings`, `unsatisfied`) is stored on the `Roster`.

A roster counts as satisfying the constraints when every required shift is
covered by eligible people, no critical conflicts remain, and warnings have
been reviewed. If shifts remain unfilled, they show up as unsatisfied slots and
critical conflicts rather than disappearing. Publishing refuses while critical
conflicts exist when `blockPublishOnCritical` is on. The seeded months both
come out at 100% (991/991 and 931/931) with zero critical conflicts.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?

There isn't a separate "single-resource scheduler" — it falls out of how
allocations are set up. `Brand.resourceModel` is mostly a label for the UI and
reporting; the engine just looks at who is allocated.

- **Single-resource brand:** one active allocation covers every process on the
  brand, so that person is naturally the only candidate for each shift. On a
  working day the engine can give them several entries — one per process — as
  long as their combined workload units fit their daily capacity. Saffron
  Thread's owner handles CS + ACC (4 + 4 units against a default capacity of
  8); Mehndi Mandi's owner handles CS + ACC + RET with a 12-unit capacity. If
  that person is off or on leave, there's no one else to fall back on, so the
  gap is reported as a critical conflict and the backup list is checked.
- **Multi-employee brand:** several allocations exist. Two patterns show up in
  the seed: separate specialists per process (Nimbu & Co has two CS people, two
  ACC people and one RET person) and several people sharing one process
  (UrbanKart CS has four people; `minStaffing` is 2 on Mon–Sat and 1 on Sunday
  via `minStaffingByDay`). Coverage counts each eligible assigned employee, so
  a shared process only passes when enough of them are actually working that
  day. Nimbu & Co's ACC is also a nice overlap example — two people on the same
  process who can cover for each other's weekly offs.

The manager controls the pattern entirely in **Resource Allocation** — adding,
removing or moving an allocation revalidates open rosters immediately.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

Say Saffron Thread's only owner asks for leave on a working day, or the manager
records an availability override for them:

- **Leave request** — before anyone approves it, **Impact** shows what would
  happen: assignments removed, gaps created, affected dates/processes and
  suggested backups. When it's approved, comp-off is consumed if it's a Comp Off
  leave, affected month rosters are revalidated on the spot, and the approval
  returns any open critical conflicts touching that window.
- **Availability override** — saving an unavailable date revalidates the rosters
  for that month right away.
- **What the manager sees** — a critical `coverage_gap` (or `no_coverage` if
  it drops to zero) on the affected process/day, with the requirement, who is
  counted, a plain-English explanation and a suggestion listing eligible
  backups with free capacity. Because the person is also on leave, validation
  flags `leave_conflict` for any day they were still assigned. The roster was
  not silently rewritten — the old assignment is now a visible problem.
- **How it gets fixed** — the manager picks the fix, and the app helps with each:
  1. **Simulator** — run the same leave/unavailability as a what-if on the base
     roster. It rebuilds only the affected dates, shows the coverage delta, new
     conflicts and recommendations ("Add a backup resource for CS" + named
     candidates), and **Apply as new draft** creates a fresh validated draft
     version while leaving the original roster untouched.
  2. **Manual edit** — in a draft, open the day cell, remove the old entry and
     assign an eligible backup, save, and the whole roster revalidates.
  3. **Change the setup** — add an allocation for a cross-skilled peer (which
     revalidates open rosters), or adjust minimum staffing if the requirement
     itself was wrong.
  4. **Can't be fixed?** — the gap stays critical and publishing is blocked
     under the default policy, so it can't be quietly ignored.

For a brand with three employees where one becomes unavailable, the same
revalidation runs; the engine's limited reassignment and the manager's edit
options check whether the remaining two have the skills, capacity and
allocations to absorb the work. If they can, coverage stays green; if not, it's
flagged the same way. One deliberate limitation: the engine never quietly pulls
in someone who isn't allocated to the process, because changing who works on a
client account is a manager's call — it recommends them instead.

### 5. How does your system handle conflicting requirements or insufficient staffing?

By splitting hard constraints from soft preferences, and never letting the soft
side override the hard side.

- **Hard constraints** — active employee, not on leave, available that day,
  valid active allocation for that process on that date, has every required
  skill when `requireSkillMatch` is on, daily workload capacity not exceeded, no
  overlapping shift or duplicate process/day, not on a planned weekly off.
  These are checked before a candidate is even scored.
- **Soft preferences** — even monthly workload, not stacking too much on one
  day, preferred processes, familiar processes. These only affect the candidate
  score, so they break ties among valid choices and never create an invalid one.
- **If nothing feasible exists** — the shift is left unsatisfied and recorded as
  a critical conflict (`no_coverage` or `coverage_gap`) with the requirement,
  the assigned vs required count, a human explanation and a backup suggestion.
  The engine never invents an invalid assignment to make the number look good.
- **Other conflicts validation catches** — `leave_conflict`,
  `unavailable_conflict`, `calendar_conflict`, `missing_allocation`,
  `invalid_allocation`, `duplicate_assignment`, `capacity_exceeded` and
  `inactive_employee` as critical; `skill_mismatch`, `weekly_off_gap` and
  `consecutive_days` as warnings; `load_imbalance` as info.
- **Severity decides what happens next** — critical conflicts block publishing
  (when the policy switch is on), warnings need a human look, info is advisory.
  Every conflict carries a stable key so acknowledging one as manager survives
  later revalidations; acknowledging doesn't hide the coverage numbers, it just
  records that a human has seen it.
- **Tools to resolve** — the simulator lets you test a what-if before
  committing, backup recommendations name eligible peers with free capacity,
  the leave impact preview shows the damage before approval, and manual day
  edits in a draft revalidate immediately.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

**Automated (the math and the bookkeeping):**

- Expanding brand/process calendars and holidays into required shifts.
- Planning coverage-safe weekly offs and filling shifts deterministically with
  a fairness score.
- Detecting and deduplicating conflicts, computing coverage and summary stats.
- Revalidating affected rosters whenever leave, availability, allocations,
  calendars, rules or a manual edit changes something.
- Leave impact preview, what-if rebuilds with recommendations, and creating a
  new validated draft when a simulation is applied.
- CSV exports and audit logging of every mutation.

**Left to a human (decisions with consequences for people and clients):**

- Approving, rejecting or cancelling leave.
- Editing a day by hand and choosing which backup takes over.
- Deciding who is allocated to which brand/process, and the operating rules and
  guardrails.
- Publishing a roster, acknowledging conflicts, and applying or discarding a
  simulation.
- Creating/editing users, pods, brands, processes and holidays.

Why that line? The mechanical parts — coverage arithmetic, fairness, spotting
every gap consistently — are where humans make mistakes and where a computer is
both faster and more honest. The judgement calls — approving someone's leave,
telling a client who will cover their account, publishing a schedule people
will rely on — need context the data doesn't have and a person accountable for
the call. I also chose a deterministic, explainable scheduler over an opaque AI
one for the same reason: when a manager asks "why is this shift uncovered?", the
app can point at the exact hard constraint that blocked each candidate.

### 7. If the company doubled its team and brand count, what would you change about your solution?

At 64 people and 36 brands, nothing structural needs to change — org setup is
all data and the seeded 32-person month generates in a single request without
breaking a sweat. If it kept growing (hundreds of people, hundreds of brands),
this is what I'd change, in order:

- **Move generation and simulation off the request cycle.** They're synchronous
  today. Past a certain month size, a generate/simulate call should be a
  background job with progress, so the UI doesn't hold an HTTP request open.
- **Cache or partition the month context.** `loadContext` reads the whole
  month's employees, allocations, leave, holidays and calendars into memory for
  every generate/validate/simulate. I'd cache it per month and invalidate on
  writes, and/or schedule per pod while still checking employees shared across
  pods.
- **Keep list endpoints paginated and watch the heavy reads.** Employee, audit
  and roster-entry lists should page properly; dashboards would read from
  aggregated per-day coverage rather than scanning entries in app code.
- **Make coverage/conflict storage wider or chunked if months get huge.**
  One document per employee-day is around 1,000 rows for 32 people; at 10×
  that's still fine for MongoDB, but I'd add aggregation pipelines and index
  reviews driven by real query logs rather than guess.
- **Add real load tests and browser E2E to CI** so scaling changes are backed
  by numbers.
- **Only then consider a stronger optimiser** (local search or a constraint
  solver) for fairness — keeping the deterministic greedy pass as the baseline
  and final validator.

The pod-scoping model already scales organisationally: each pod lead only ever
queries their own pod, and manager views stay organisation-wide.

### 8. If you had one additional week to work on this, what would you improve first?

1. **End-to-end browser tests + CI.** There are 81 server tests and 4 client
   helper tests, but the browser walkthrough was manual. A checked-in
   Playwright suite and a GitHub Actions workflow (tests + build on every push)
   would protect the important flows first.
2. **Deploy it and record the 3–5 minute demo video.** The brief asks for a
   public URL and a video; the app builds and serves from a single Express
   process, so a small host + MongoDB Atlas is the missing piece, not code.
3. **Month-boundary weekly offs.** Weekly-off entitlement is currently planned
   inside full 7-day weeks contained in the month, so the first/last partial
   weeks are left to the neighbouring month's roster. I'd add carry-over so
   edge weeks are handled explicitly.
4. **One-click fixes from suggestions.** Backup candidates are listed, but the
   manager still applies them via the simulator or a manual edit. A "assign
   this backup" action on the suggestion itself would save clicks.
5. **Pod-lead approval flow and publish notifications**, plus native Excel
   export, if the team wanted them.

---

## Assumptions I made

- Scheduling is day-level, not shift-slot-level. Capacity is measured in
  workload units per day — default 8 units per person per day and 4 units per
  process assignment, both editable in Settings for part-time or heavier roles.
- Weekly-off entitlement is `minWeeklyOffs` (default 1) per full ISO week
  inside the month; partial weeks at month edges belong to the neighbouring
  month's roster, and validation uses the same rule.
- One published roster per month is current. Regenerating after publication
  creates a new version rather than editing history, and publishing a newer
  version archives the older published one.
- Leave is whole-day and inclusive (`YYYY-MM-DD` → `YYYY-MM-DD`). There's no
  half-day leave; approving a Comp Off leave consumes one available comp-off
  credit.
- A brand's operating calendar and an employee's working schedule are separate
  things: a brand being open doesn't mean a specific person works that day (and
  vice versa — a person can be available on a day their brand is closed).
- The engine only assigns people who have an active allocation for that
  process on that date; backup suggestions come from the same eligible pool
  (allocated, skilled, active, free capacity).
- Organisation-wide default policies (skill match required, block publish on
  critical, allow multiple processes per day) are on in the seed but exposed as
  switches in Settings.
- All names, brands, emails and credentials in the seed are fictional demo
  data; real deployments override the credentials via environment variables.
- Single-origin deployment is the default target (Express serves the built SPA
  and API together), with split-origin supported through `VITE_API_URL` and
  `CLIENT_URL`.

---

## Optional extras: what I built, what I skipped

| Optional idea from the brief | Status |
| --- | --- |
| Fair distribution of weekly offs | **Built** — offs are planned per ISO week with preferred-day priority and coverage-safe fallback; workload fairness feeds the assignment score and shows up as `load_imbalance` info when it drifts. |
| Preference-based scheduling | **Built** — preferred processes earn a score boost and preferred weekly-off weekdays are tried first. |
| Automatic roster regeneration after approved leave or availability changes | **Not automatic regeneration** — changes automatically revalidate affected rosters and flag conflicts; the manager sees an impact preview and can run/apply the simulator. I kept regeneration a deliberate action so published history isn't rewritten behind anyone's back. |
| Backup resource recommendations | **Built** — `backupCandidates` lists eligible, skilled peers with free capacity per gap, shown in coverage, leave impact and simulator recommendations. |
| Comparison of alternative roster plans | **Partial** — roster versions + the simulator's before/after impact cards let you compare a what-if against the base before applying; there's no side-by-side plan comparison screen. |
| Roster approval workflows for pod leads and managers | **Not built** — manager validates and publishes; pod leads can raise suggestions on a roster for the manager to accept or reject, but there's no multi-step sign-off chain. |
| Notifications when a published roster changes | **Not built** — changes are captured in the activity feed, audit trail and in-app toasts; no email/push notifications. |
| Exporting rosters to CSV / Excel / Google Sheets | **CSV export built** — roster, coverage, leaves and employees (opens in Excel/Sheets); no native `.xlsx` or Sheets API integration. |
| AI-assisted explanations of scheduling conflicts | **Not built with an LLM** — every conflict instead carries a deterministic plain-English explanation and suggested action generated from the rule that fired. |
| Dynamically adding brands, pods, processes | **Built** — all creatable and editable in the UI, with soft-deactivation and roster revalidation. |

---

## Verification & limitations

| Area | Status |
| --- | --- |
| Backend test suite | **81 / 81 passing** (`npm test`) — 27 scheduler/validation unit tests + 54 API integration tests against a real MongoDB test DB, covering the 7 scheduling scenarios, hard vs soft constraints, immutability, simulation isolation, audit logging and role/pod scope. |
| Client helper tests | **4 / 4 passing** (`npm run test:client`). |
| Production build | `npm run build` succeeds (Vite, ~1600 modules, ≈49 kB CSS + ≈486 kB JS). |
| Serving | Verified locally: `npm start` serves `/`, SPA deep links (e.g. `/roster`) and `/api/health` from port 4000; hashed JS/CSS assets load with the right sizes. |
| Browser walkthrough | Verified in the built-in Chromium browser (800×600 CSS px viewport): login, all 12 modules as manager, pod-lead walkthrough, roster day editor on draft vs read-only published, coverage heatmap cell detail, simulator create/result/discard, leave impact modal, reports CSV download, audit row expansion, settings rules + user modal, off-canvas navigation drawer. Desktop 1440px layout checked via a same-origin iframe capture. |
| Defects found & fixed during verification | (1) Simulator create returned `scenario.id` where the client expected `_id`, breaking discard → fixed. (2) Pod-lead dashboard computed coverage over all organisation processes while counting only pod entries (36.7% instead of 100%) → coverage context is now pod-scoped, locked with new test assertions. |
| Not verified visually | Physical mobile widths below 720px (e.g. 375px), other browsers (Firefox/Safari), and CSV file contents opened in a spreadsheet app. There is no checked-in E2E browser suite. |
| Live deployment | **Deployed on Render** (free web service, single origin) with **MongoDB Atlas M0** at [https://rostar.onrender.com/](https://rostar.onrender.com/). Verified live on 20 Dec 2026: `/api/health` 200, `/` and deep link `/roster` return the SPA (200), Helmet CSP active, login with the manager demo account works (`HttpOnly; Secure; SameSite=Lax` cookie), dashboard shows 32 active employees and the Dec 2026 published v1 roster at 991/991 shifts (100% coverage). Free tier spins down after ~15 min idle, so first load can take 30–60 s. |
| Deployment config | Single-origin hosting is set up with `render.yaml` (Render Blueprint) and `railway.json` (Railway); `NODE_ENV=production` was also verified locally. Step-by-step guide in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). No CI/CD or Dockerfile included. Seed data is date-relative: if the month rolls over, re-seed Atlas from your machine (`npm run seed -- --force` with `MONGODB_URI` set to Atlas). |

---

## Submitting

What the brief asks for, and where this repo stands:

| Submission item | Status |
| --- | --- |
| GitHub repository (source, README, setup, `.env.example`) | [github.com/Un-void/RoStar](https://github.com/Un-void/RoStar) |
| Working application URL | **[https://rostar.onrender.com/](https://rostar.onrender.com/)** — Render free web service + MongoDB Atlas M0. Sign in as `manager@pvn.demo / Manager@123` or `lead.alpha@pvn.demo / PodLead@123`. First load after idle can take 30–60 s while the free instance wakes up. |
| Demo video (3–5 min: roster generation, different brand schedules, conflict detection, handling a change) | Script ready in [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md); **not recorded yet**. |
| Approach note | [Approach note](#approach-note) above (plus the 8 answers). |
| LinkedIn profile | Add your profile link in the submission email. |

---

## Docs

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — packages, layering, data model, auth, API table, frontend, seed.
- [`docs/SCHEDULING.md`](docs/SCHEDULING.md) — context, calendars, scheduler, validation, coverage, lifecycle, simulation, leave impact.
- [`docs/TESTING.md`](docs/TESTING.md) — test suites, scenario coverage, manual browser verification log, limitations.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — environment variables, local setup, MongoDB Atlas, single/split-origin deployment, checklist.
- [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md) — 4-minute demo script (plus a 60-second version).
- [`docs/PLAN.md`](docs/PLAN.md) — build plan and milestone status.
- [`AGENTS.md`](AGENTS.md) — repository rules for contributors.
