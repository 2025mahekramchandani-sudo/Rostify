# Scheduling, Validation, Coverage and Simulation

All logic in this document lives under `server/src/services/**`. Controllers and
React components never perform scheduling math.

## 1. Context (`context.service.js`)

Before any roster operation, `loadContext(month)` reads the month's live
configuration once and builds lookup maps:

- `rules` (OperatingRule singleton), `dates` (all days of the month),
- active/inactive employees, pods, brands, processes, active allocations,
- approved leave requests overlapping the month (`isOnLeave`),
- `EmployeeAvailability` overrides (`availabilityOverride`, `isEmployeeAvailable`),
- public holidays (global, brand-scoped, process-scoped),
- active comp-offs and the month's leave requests.

`allocationOn(ctx, employeeId, processId, date)` checks the allocation is active
and its `effectiveFrom/effectiveTo` window contains the date.

## 2. Operating calendar (`calendar.service.js`)

- A brand operates on `brand.operatingDays` (weekday numbers 0=Sun…6=Sat).
- A process operates on `process.operatingDays`.
- `isProcessOperating(process, brand, date, holidays)` requires **both** calendars
  to be open and no applicable holiday. A holiday applies when
  `holiday.scope === 'global'`, or `brand` matches the process's brand, or
  `process` matches the process. Brand/process `closedOnPublicHolidays` (default
  true) governs whether that holiday closes the entity.
- `requiredStaff(process, date)` is `process.minStaffingByDay[weekday]` when set,
  else `process.minStaffing` (default 1).

Effective rule: **process operates ⇔ brand open ∧ process open ∧ not closed by an
applicable holiday.**

## 3. Generation (`scheduler.service.js` → `runScheduler(ctx, options)`)

`runScheduler` is a pure function over the context plus optional
`{ dates, priorEntries }`. For a full draft both options are omitted.

1. **Requirements** (`buildRequirements`) — for every active process of an active
   brand and operating day, emit `{processId, brandId, date, required, units}`,
   sorted by `date` then `process.code`. `units = process.workloadUnits || workdayUnits || 4`.
2. **Eligibility** (`buildEligibility`) — per requirement, the candidates are
   active employees with an allocation to that process valid on that date,
   available that day (not on approved leave, no `available: false` override),
   and — when `rules.requireSkillMatch` is on and the process lists skills —
   holding **every** required skill (case-insensitive).
3. **Weekly offs first** (`planWeeklyOffs`) — hard rest rules are planned before
   any assignment:
   - Applies to active employees with at least one allocation, target
     `rules.minWeeklyOffs` offs per ISO week.
   - Only **full weeks (7 days) fully contained in the month** are planned;
     partial edge weeks belong to the neighbouring month's roster (validation
     uses the same rule).
   - Existing offs outside a simulation rebuild window count toward the target.
   - A preferred weekly-off day on which the employee has no requirement at all
     (e.g. a Sunday for a Mon–Sat brand) is a rest day *by construction* with
     zero demand.
   - Remaining needed offs are placed only on a "safe" day: for every
     requirement the employee is eligible for that day, coverage must still hold
     after this off plus the offs already planned for other eligible people
     (`eligibleCount − plannedOffs − 1 ≥ required`). Preferred weekdays are
     taken first; otherwise the day with the least demand exposure, closest to
     the preferred weekday, then earliest date (deterministic tie-breaks).
   - If no safe day exists, the off is skipped and an engine note explains why;
     validation raises a `weekly_off_gap` warning.
4. **Assignment** (`assignRequirements`) — **Minimum Remaining Values** ordering:
   requirements are sorted by fewest currently feasible candidates, then by date
   and process code. For each slot up to `required`:
   - Candidate filter (`blockReason`): available (not on leave/unavailable), not
     on a planned weekly off, not already covering the same process that day,
     `usedUnits + req.units ≤ employee.maxDailyWorkload || defaultMaxDailyWorkload`,
     multiple processes allowed only when `rules.allowMultipleProcessesPerDay`,
     no overlapping shift times (`shiftStart < other.shiftEnd && other.shiftStart < shiftEnd`),
     and allocation valid on that date.
   - Score (lower wins): `monthlyUnits + 0.5 × todayUnits + 1.5 × sameProcessCount − 6 (preferred process)`.
     This balances total load, avoids stacking a day, rotates people across
     processes, and honours preferences.
   - Tie-break: `score`, then `employee.empId` lexicographic — fully
     deterministic for the same inputs.
   - If a slot cannot be filled, the requirement is recorded as `unsatisfied`
     with the blocker reason for every unassigned eligible employee.
5. **Limited reassignment** — after the greedy pass, each unmet slot may move a
   candidate off a *surplus* process on the same day (covering count strictly
   above that process's requirement and capacity permits the new units). One
   correction pass only, never at the cost of another hard constraint.
6. **Status rows** (`buildStatusEntries`) — every active employee gets a row for
   every date without a working assignment, in priority order: `leave` (approved
   leave or unavailable override), `weekly_off` (planned off or preferred weekday
   even with no demand), `holiday` (applicable holiday and the employee has no
   operating process that day), otherwise `unassigned`. Working employees may
   have multiple `working` rows on the same day (multi-process) plus at most one
   non-working row when they do no work that day.
7. **Result** — `{ entries, requirements, unsatisfied, offs, notes, dates }`.
   `roster.service.js` persists entries and runs validation to produce
   `ConflictRecord`s and the roster summary.

Entries carry `source: 'engine' | 'manual'`; manual edits set the same fields
through `POST /rosters/:id/entries`.

## 4. Validation (`validation.service.js`)

`validate(ctx, entries)` returns conflicts with a stable `key`
(`hashId(type|date|employee|process|brand)`), `severity` (`critical`, `warning`,
`info`), human message, explanation, suggestion, and metadata. Persisted
conflicts are deduped by `key` on every revalidation, so acknowledged conflicts
survive revalidation while resolved ones disappear.

Hard (critical) rules:

| Type | Rule |
| --- | --- |
| `inactive_employee` | An assignment references an inactive/missing employee. |
| `leave_conflict` | Working assignment on a date of approved leave. |
| `unavailable_conflict` | Working assignment on an `available: false` override. |
| `calendar_conflict` | Working assignment on a non-operating brand/process day or closed holiday. |
| `missing_allocation` | Working assignment without an active, date-valid allocation. |
| `duplicate_assignment` | Same employee on the same process more than once in a day. |
| `capacity_exceeded` | Sum of a day's workload units exceeds the employee's capacity. |
| `invalid_allocation` | Allocation overrides capacity for the whole period, or references a missing/inactive resource. |

Soft (warning/info) rules:

| Type | Severity | Rule |
| --- | --- | --- |
| `skill_mismatch` | warning | Required skills not all held (when skill matching is enabled). |
| `weekly_off_gap` | warning | No weekly off in a full contained week for an allocated employee. |
| `consecutive_days` | warning | Working streak above `rules.maxConsecutiveWorkingDays`. |
| `load_imbalance` | info | Load spread across eligible peers exceeds `rules.fairnessTolerancePct`. |
| `calendar_conflict` (info) | info | Allocation exists for a process that is closed on a day it could otherwise operate. |

`summary(conflicts)` counts critical/warning/info and unsatisfied slots.
`backupCandidates(ctx, processId, date, entries)` computes eligible peers with
free capacity to suggest as replacements.

## 5. Coverage (`coverage.service.js`)

Coverage is derived only from **actual, eligible assignments**:

- `countsForCoverage(ctx, employeeId, process, date)` requires: active employee,
  allocation valid on that date, not on leave, no unavailable override, and
  required skills held when `requireSkillMatch` is on.
- A `working` entry counts towards at most one assignment per employee per
  process per date (a `Set` of employee IDs per process/date).
- For each active process of an active brand and each date: closed days are
  `closed`; otherwise `required = requiredStaff`, `assigned = |eligible
  assigned|`, status `none` (0 assigned), `understaffed` (< required) or
  `adequate`. `filled = min(assigned, required)`, gaps `= max(0, required − assigned)`.
- Output: process rows (with per-day statuses), brand rollups, daily totals,
  and `summary { processes, brands, requiredShifts, filledShifts, gaps,
  understaffedDays, noCoverageDays, openDays, pct }`.
- Pod-lead requests scope coverage to processes the pod is allocated to; the
  dashboard applies the same scope (`dashboard.service.js`).

## 6. Roster lifecycle (`roster.service.js`)

- `generateRoster(month, user, { force })`: allocates the next version number
  **before** replacing any existing draft for that month; a published roster is
  never deleted or edited — generating again creates a new draft (v+1). The
  engine output is persisted with entries, then validated. Previous draft(s) for
  the month are removed.
- `validateRoster(id)`: reloads live context, re-runs validation and coverage,
  syncs `ConflictRecord`s (preserving acknowledged status by key) and updates
  `roster.summary` / `status` (draft → validated unless critical conflicts keep
  it draft; see `roster.service.js` for exact transition).
- `publishRoster(id)`: blocked (409) when `summary.critical > 0` and
  `rules.blockPublishOnCritical`. On success the roster becomes `published`
  (immutable), `publishedAt/publishedBy` are recorded, earlier published
  versions of the month are archived, and the audit log records the transition.
- Entry edits: `POST /rosters/:id/entries` upserts a working entry (or replaces
  the day's non-working row with the requested status), checks published state
  (409), validates capacity/overlap/allocation immediately, re-runs validation &
  coverage and returns `{ entry, critical, warnings, conflicts, coverage }`.
  `DELETE /rosters/:id/entries/:entryId` removes one row and revalidates.
- Suggestions: planners can raise `POST /rosters/:id/suggestions`; managers
  accept or reject via `PATCH /suggestions/:id`.

## 7. Scenario simulator (`simulation.service.js`)

Supported change types (manager only):

| Type | Params | Effect in the simulated context |
| --- | --- | --- |
| `leave_request` | `employeeId, startDate, endDate, leaveType?` | Adds simulated approved leave on the range. |
| `employee_unavailable` | `employeeId, startDate, endDate, reason?` | Marks the employee unavailable on each date. |
| `weekly_off_change` | `employeeId, weekday` (0-6) | Overrides the employee's preferred weekly-off day. |
| `transfer` | `employeeId, podId` | Moves the employee to another pod for the scenario. |
| `allocation_change` | `action: add\|remove`, `employeeId, processId, brandId?` or `allocationId` | Adds/removes an allocation for the rebuilt range. |
| `brand_calendar_change` | `brandId`, `operatingDays` and/or `closedOnPublicHolidays` | Changes the brand calendar. |
| `min_coverage_change` | `processId`, `date` or `startDate/endDate`, `minStaffing` | Overrides staffing requirement. |
| `capacity_change` | `employeeId, maxDailyWorkload` | Overrides daily capacity. |

`createSimulation`:
1. Loads the base roster (any non-archived roster; defaults to the latest
   published/validated for the month) and its entries.
2. Builds an overlaid context (no database writes to live collections).
3. Determines `affectedDates` from the change type, then calls
   `runScheduler(ctx, { dates: affectedDates, priorEntries: baseEntries })`:
   - entries outside the rebuilt dates are kept unchanged,
   - fairness counters are carried forward from kept entries,
   - prior working entries inside the rebuilt dates are **pinned** when still
     valid, so only what the change forces actually moves,
   - weekly offs are replanned only inside the rebuilt dates.
4. Validates simulated entries and computes simulated coverage.
5. Produces a diff against base entries: added/removed working assignments,
   status changes, coverage deltas, new conflicts, resolved conflicts, unmet
   requirements, plus recommendations (`backup_candidate`, `shift_suggestion`,
   `coverage_alert`) with eligible replacement employees, affected
   employees/brands/processes and an impact summary (`assignmentsRemoved`,
   `assignmentsAdded`, coverage before/after, gaps before/after, newCritical,
   newWarnings, resolved, affected counts).
6. Stores the `ScenarioSimulation` document (with the full result) and writes an
   audit entry. **No roster or live collection is modified.**

`POST /simulations/:id/apply`: creates a **new draft roster version** for the
month from the simulated entries (never overwrites the published roster or the
base), validates it, marks the scenario `applied` and audits the action.
`POST /simulations/:id/discard`: marks the scenario `discarded`; the base roster
is untouched.

## 8. Leave approval impact (`leave.service.js`)

- `GET /leaves/:id/impact` previews which roster entries would be affected for
  the request's date range: assignments to remove, gaps created, process/date
  breakdown and backup candidates. If a published roster is affected it warns
  that a new draft version will be required.
- On approval, the service revalidates every roster overlapping the leave window
  and returns the open critical conflicts created or still present across those
  rosters, so the manager sees the consequences immediately. Approving a
  `Comp Off` leave consumes an available `CompOff` credit when present.

## 9. Determinism and immutability guarantees

- No randomness, no `Date.now()` inside scheduling decisions; ordering is
  always by explicit keys (date, process code, score, `empId`).
- Published rosters reject edits (409); regenerating allocates a new version.
- Simulations never mutate rosters; applying creates a new validated draft.
- All calendar comparisons are lexicographic on `YYYY-MM-DD` strings.
